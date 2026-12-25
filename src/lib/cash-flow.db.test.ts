// FN-27/29: the rows behind safe to spend and the cash flow. `pnpm test:db`.
import { inArray } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { db, withUser } from "@/db"
import { categories, debts, goals, subscriptionCharges, subscriptions, transactions, users, wallets } from "@/db/schema"
import { cashFlow, safeToSpend } from "./cash-flow"
import { moneyAhead } from "./cash-flow-db"

const today = "2026-12-10"
let u = ""
let other = ""

/** A user with 1,000,000 in cash and a monthly bill of 100,000 due Dec 15, with unpaid charges in October and November. */
async function addUser(name: string) {
  const [{ id: userId }] = await db.insert(users).values({ name, email: `flow-${crypto.randomUUID()}@test.invalid` }).returning({ id: users.id })
  await withUser(userId, async (tx) => {
    const [cash, bank] = await tx
      .insert(wallets)
      .values([
        { userId, name: "Cash", type: "cash", openingBalance: 1_000_000 },
        { userId, name: "Bank", type: "bank", openingBalance: 0 },
      ])
      .returning()
    const [c] = await tx.insert(categories).values({ userId, name: "Home", kind: "expense" }).returning()
    const [s, paused] = await tx
      .insert(subscriptions)
      .values(
        (["active", "paused"] as const).map((status) => ({
          userId, name: `Rent ${status}`, amount: 100_000, cycleUnit: "month" as const, nextBillingDate: "2026-12-15", billingAnchorDay: 15, walletId: cash.id, categoryId: c.id, status,
        })),
      )
      .returning()
    await tx.insert(subscriptionCharges).values([
      { userId, subscriptionId: s.id, dueDate: "2026-09-15", amount: 70_000, status: "paid" },
      { userId, subscriptionId: s.id, dueDate: "2026-10-15", amount: 80_000 },
      { userId, subscriptionId: s.id, dueDate: "2026-11-15", amount: 90_000 },
      { userId, subscriptionId: s.id, dueDate: "2026-12-15", amount: 100_000 },
      { userId, subscriptionId: s.id, dueDate: "2027-01-15", amount: 100_000, status: "skipped" },
      { userId, subscriptionId: paused.id, dueDate: "2026-11-15", amount: 1 },
    ])
    const [d] = await tx.insert(debts).values({ userId, direction: "i_owe", person: "Budi", amount: 50_000, dueDate: "2026-12-20" }).returning()
    const [g] = await tx.insert(goals).values({ userId, name: "Laptop", targetAmount: 500_000, walletId: bank.id }).returning()
    await tx.insert(transactions).values([
      { userId, walletId: cash.id, type: "expense", amount: 20_000, categoryId: c.id, debtId: d.id, occurredOn: today },
      { userId, walletId: cash.id, toWalletId: bank.id, type: "transfer", amount: 300_000, goalId: g.id, occurredOn: today },
    ])
  })
  return userId
}

beforeAll(async () => {
  u = await addUser("Cash flow test")
  other = await addUser("Cash flow other")
})
afterAll(async () => {
  await db.delete(users).where(inArray(users.id, [u, other].filter(Boolean)))
})

describe("moneyAhead", () => {
  it("counts every unpaid charge of a bill, what is left of a debt and what a goal holds", async () => {
    const ahead = await withUser(u, (tx) => moneyAhead(tx))
    expect(ahead.charges.map((c) => [c.dueDate, c.status]).sort()).toEqual([
      ["2026-10-15", "pending"],
      ["2026-11-15", "pending"],
      ["2026-12-15", "pending"],
      ["2027-01-15", "skipped"],
    ])
    expect(safeToSpend(ahead, today)).toMatchObject({ money: 980_000, bills: 270_000, debts: 30_000, goals: 300_000, total: 380_000 })
    expect(cashFlow(ahead, today).lowest).toEqual({ date: "2026-12-20", balance: 680_000 })
  })

  it("never reads another user's rows", async () => {
    const [mine, theirs] = [await withUser(u, (tx) => moneyAhead(tx)), await withUser(other, (tx) => moneyAhead(tx))]
    const ids = (a: typeof mine) => [...a.wallets, ...a.items, ...a.debts].map((r) => r.id).concat(a.charges.map((c) => c.subscriptionId))
    expect(mine.items).toHaveLength(1)
    expect(ids(mine).filter((id) => ids(theirs).includes(id))).toEqual([])
    expect(mine.goals).toHaveLength(1)
  })
})
