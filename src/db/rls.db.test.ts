// Proof of per-user data isolation via RLS (role lifo_app). Needs .env.local → `pnpm test:db`.
import { eq, inArray, sql } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { db, withUser } from "@/db"
import { debts, goals, payees, taskLists, tasks, transactionSplits, transactionTemplates, users, aiActions, aiUsage, links, usageEvents, userAiKeys } from "@/db/schema"

let a = ""
let b = ""

beforeAll(async () => {
  const stamp = Date.now()
  const rows = await db
    .insert(users)
    .values([
      { name: "Test A", email: `rls-a-${stamp}@test.invalid` },
      { name: "Test B", email: `rls-b-${stamp}@test.invalid` },
    ])
    .returning({ id: users.id })
  ;[a, b] = rows.map((r) => r.id)
  await withUser(a, async (tx) => {
    const [list] = await tx.insert(taskLists).values({ userId: a, name: "Inbox", isInbox: true, position: 0 }).returning()
    await tx.insert(tasks).values({ userId: a, listId: list.id, title: "Secret A", position: 0 })
  })
})

afterAll(async () => {
  // FK cascade from users deletes the test data (FK actions are not subject to RLS)
  if (a && b) await db.delete(users).where(inArray(users.id, [a, b]))
})

describe("RLS", () => {
  it("the owner sees their data", async () => {
    const rows = await withUser(a, (tx) => tx.select().from(tasks))
    expect(rows.map((r) => r.title)).toEqual(["Secret A"])
  })

  it("another user sees nothing", async () => {
    expect(await withUser(b, (tx) => tx.select().from(tasks))).toEqual([])
    expect(await withUser(b, (tx) => tx.select().from(taskLists))).toEqual([])
  })

  it("without withUser = 0 rows, not a leak", async () => {
    expect(await db.select().from(tasks).where(eq(tasks.userId, a))).toEqual([])
  })

  it("cannot write rows on behalf of another user", async () => {
    await expect(
      withUser(b, (tx) => tx.insert(taskLists).values({ userId: a, name: "Intruder", position: 1 })),
    ).rejects.toThrow()
  })

  it("every table added for the Finance merge has row level security on", async () => {
    const r = await db.execute(
      sql`select relname from pg_class where relname in ('payees', 'transaction_splits', 'transaction_templates', 'goals', 'debts') and relrowsecurity`,
    )
    expect((r as unknown as { rows: { relname: string }[] }).rows.map((x) => x.relname).sort()).toEqual([
      "debts",
      "goals",
      "payees",
      "transaction_splits",
      "transaction_templates",
    ])
    await withUser(a, (tx) => tx.insert(debts).values({ userId: a, direction: "i_owe", person: "Budi", amount: 10_000 }))
    for (const t of [payees, transactionSplits, transactionTemplates, goals, debts]) expect(await withUser(b, (tx) => tx.select().from(t))).toEqual([])
    await expect(withUser(b, (tx) => tx.insert(payees).values({ userId: a, name: "Intruder" }))).rejects.toThrow()
  })

  it("Assistant and usage tables have row level security on", async () => {
    const r = await db.execute(sql`select relname from pg_class where relname in ('user_ai_keys', 'ai_actions', 'ai_usage', 'usage_events') and relrowsecurity`)
    expect((r as unknown as { rows: { relname: string }[] }).rows.map((x) => x.relname).sort()).toEqual(["ai_actions", "ai_usage", "usage_events", "user_ai_keys"])
    await withUser(a, (tx) => tx.insert(usageEvents).values({ userId: a, name: "app_opened" }))
    for (const t of [userAiKeys, aiActions, aiUsage, usageEvents]) expect(await withUser(b, (tx) => tx.select().from(t))).toEqual([])
    await expect(withUser(b, (tx) => tx.insert(usageEvents).values({ userId: a, name: "app_opened" }))).rejects.toThrow()
  })

  it("links (CX-09) have row level security on and stay with their owner", async () => {
    const r = await db.execute(sql`select relname from pg_class where relname = 'links' and relrowsecurity`)
    expect((r as unknown as { rows: unknown[] }).rows).toHaveLength(1)
    const pair = { aKind: "note" as const, aId: crypto.randomUUID(), bKind: "task" as const, bId: crypto.randomUUID() }
    await withUser(a, (tx) => tx.insert(links).values({ userId: a, ...pair }))
    expect(await withUser(b, (tx) => tx.select().from(links))).toEqual([])
    await expect(withUser(b, (tx) => tx.insert(links).values({ userId: a, ...pair, bId: crypto.randomUUID() }))).rejects.toThrow()
  })

  it("lifo_app cannot disable RLS", async () => {
    await expect(db.execute(sql`alter table tasks disable row level security`)).rejects.toThrow()
  })
})
