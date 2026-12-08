// Proof of per-user data isolation via RLS (role lifo_app). Needs .env.local → `pnpm test:db`.
import { eq, inArray, sql } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { db, withUser } from "@/db"
import { taskLists, tasks, users } from "@/db/schema"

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

  it("lifo_app cannot disable RLS", async () => {
    await expect(db.execute(sql`alter table tasks disable row level security`)).rejects.toThrow()
  })
})
