// Jobs on a throwaway user: types turned off are never sent, quiet hours hold pushes, bills create
// pending charges, and purge removes a deleted account with all its data. `pnpm test:db`.
import { eq } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { db, withUser } from "@/db"
import { categories, notifications, subscriptionCharges, subscriptions, transactions, users, userSettings, wallets } from "@/db/schema"
import { purgeUser, runBills, runPurge, runSend } from "./jobs"

let u = ""
const noon = new Date("2026-12-08T05:00:00Z") // 12:00 in Asia/Jakarta
const night = new Date("2026-12-08T16:00:00Z") // 23:00 in Asia/Jakarta

const rows = () => withUser(u, (tx) => tx.select().from(notifications))

beforeAll(async () => {
  const [row] = await db.insert(users).values({ name: "Jobs test", email: `jobs-${Date.now()}@test.invalid` }).returning({ id: users.id })
  u = row.id
  await withUser(u, async (tx) => {
    await tx
      .insert(userSettings)
      .values({ userId: u, notifyPrefs: { task: true, event: true, subscription: false, budget: true, summary: true, credit_card: true, debt: true } })
    const [w] = await tx.insert(wallets).values({ userId: u, name: "Cash", type: "cash", openingBalance: 0 }).returning()
    const [c] = await tx.insert(categories).values({ userId: u, name: "Subscriptions", kind: "expense" }).returning()
    await tx.insert(transactions).values({ userId: u, walletId: w.id, categoryId: c.id, type: "expense", amount: 1000, occurredOn: "2026-12-01" })
    await tx.insert(subscriptions).values({
      userId: u,
      name: "Music",
      amount: 54_990,
      cycleUnit: "month",
      cycleCount: 1,
      nextBillingDate: "2026-12-09",
      billingAnchorDay: 9,
      walletId: w.id,
      categoryId: c.id,
      reminderDaysBefore: 1,
    })
  })
})

afterAll(async () => {
  if (u) await purgeUser(u).catch(() => {})
})

describe("send job", () => {
  it("drops turned-off types and holds pushes during quiet hours", async () => {
    await withUser(u, (tx) =>
      tx.insert(notifications).values([
        { userId: u, type: "subscription", title: "Music", body: "Music IDR 54,990 is billed tomorrow", scheduledFor: new Date(night.getTime() - 60_000) },
        { userId: u, type: "task", title: "Call mom", body: "Today, 10:59 PM", scheduledFor: new Date(night.getTime() - 60_000) },
      ]),
    )
    await runSend(night, [u])
    let r = await rows()
    expect(r.map((n) => n.type)).toEqual(["task"]) // subscription type is off → deleted
    expect(r[0].sentAt).toBeNull() // 23:00 is inside 22:00–06:00

    await runSend(new Date(night.getTime() + 8 * 3_600_000), [u]) // 07:00 next day
    r = await rows()
    expect(r[0].sentAt).not.toBeNull()
  })
})

describe("bills job", () => {
  it("creates one pending charge when the bill enters its reminder window", async () => {
    await runBills(noon, [u])
    await runBills(noon, [u]) // idempotent
    const c = await withUser(u, (tx) => tx.select().from(subscriptionCharges))
    expect(c.map((x) => [x.dueDate, x.status])).toEqual([["2026-12-09", "pending"]])
  })
})

describe("purge job", () => {
  it("permanently deletes an account 30 days after deletion", async () => {
    await db.update(users).set({ deletedAt: new Date(noon.getTime() - 31 * 86_400_000) }).where(eq(users.id, u))
    expect(await runPurge(noon, [u])).toEqual({ users: 1 })
    expect(await db.select().from(users).where(eq(users.id, u))).toEqual([])
    u = ""
  })
})
