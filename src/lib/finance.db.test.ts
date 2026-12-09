// FN-04 acceptance: balances = opening balance + transactions, after edits, deletes and transfers. `pnpm test:db`.
import { eq } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { db, withUser } from "@/db"
import { categories, subscriptions, transactionSplits, transactions, users, wallets } from "@/db/schema"
import { netWorthTrend, spendingByCategory, spendingByMonth, spentInCategory, walletsWithBalance } from "./finance-db"

let u = ""
const ids = { cash: "", bank: "", food: "", salary: "" }
const balances = async () =>
  Object.fromEntries((await withUser(u, (tx) => walletsWithBalance(tx))).map((w) => [w.name, w.balance]))

beforeAll(async () => {
  const [row] = await db
    .insert(users)
    .values({ name: "Finance test", email: `fin-${Date.now()}@test.invalid` })
    .returning({ id: users.id })
  u = row.id
  await withUser(u, async (tx) => {
    const [cash, bank] = await tx
      .insert(wallets)
      .values([
        { userId: u, name: "Cash", type: "cash", openingBalance: 1_000_000 },
        { userId: u, name: "Bank", type: "bank", openingBalance: 0, position: 1 },
      ])
      .returning()
    const [food, salary] = await tx
      .insert(categories)
      .values([
        { userId: u, name: "Food", kind: "expense" },
        { userId: u, name: "Salary", kind: "income" },
      ])
      .returning()
    Object.assign(ids, { cash: cash.id, bank: bank.id, food: food.id, salary: salary.id })
  })
})

afterAll(async () => {
  if (u) await db.delete(users).where(eq(users.id, u))
})

describe("wallet balances", () => {
  it("adds income and subtracts expenses", async () => {
    await withUser(u, (tx) =>
      tx.insert(transactions).values([
        { userId: u, walletId: ids.cash, type: "expense", amount: 50_000, categoryId: ids.food, occurredOn: "2026-12-08" },
        { userId: u, walletId: ids.cash, type: "income", amount: 200_000, categoryId: ids.salary, occurredOn: "2026-12-08" },
      ]),
    )
    expect(await balances()).toEqual({ Cash: 1_150_000, Bank: 0 })
  })

  it("a transfer of IDR 100,000 moves money and keeps the total", async () => {
    await withUser(u, (tx) =>
      tx.insert(transactions).values({ userId: u, walletId: ids.cash, toWalletId: ids.bank, type: "transfer", amount: 100_000, occurredOn: "2026-12-08" }),
    )
    const b = await balances()
    expect(b).toEqual({ Cash: 1_050_000, Bank: 100_000 })
    expect(b.Cash + b.Bank).toBe(1_150_000)
  })

  it("follows edits and soft deletes", async () => {
    await withUser(u, async (tx) => {
      await tx.update(transactions).set({ amount: 70_000 }).where(eq(transactions.type, "expense"))
      await tx.update(transactions).set({ deletedAt: new Date() }).where(eq(transactions.type, "income"))
    })
    expect(await balances()).toEqual({ Cash: 830_000, Bank: 100_000 })
  })

  it("spending ignores transfers, income and deleted rows; months agree with categories", async () => {
    const [byCat, byMonth] = await withUser(u, async (tx) => [
      await spendingByCategory(tx, "2026-12-01"),
      await spendingByMonth(tx, "2026-12-01", 6),
    ])
    expect(byCat).toEqual([{ categoryId: ids.food, name: "Food", amount: 70_000 }])
    expect(byMonth.map((m) => m.amount)).toEqual([0, 0, 0, 0, 0, 70_000])
    expect(byMonth[0].month).toBe("2026-07-01")
  })
})

describe("FN-24 splits", () => {
  it("count in each part's category instead of the transaction's", async () => {
    const [transport] = await withUser(u, (tx) => tx.insert(categories).values({ userId: u, name: "Transport", kind: "expense" }).returning())
    await withUser(u, async (tx) => {
      const [t] = await tx
        .insert(transactions)
        .values({ userId: u, walletId: ids.cash, type: "expense", amount: 30_000, categoryId: ids.food, occurredOn: "2026-12-09" })
        .returning()
      await tx.insert(transactionSplits).values([
        { userId: u, transactionId: t.id, categoryId: ids.food, amount: 10_000 },
        { userId: u, transactionId: t.id, categoryId: transport.id, amount: 20_000 },
      ])
    })
    const [byCat, food, total] = await withUser(u, async (tx) => [
      await spendingByCategory(tx, "2026-12-01"),
      await spentInCategory(tx, ids.food, "2026-12-01"),
      (await spendingByMonth(tx, "2026-12-01", 1))[0].amount,
    ])
    expect(Object.fromEntries(byCat.map((c) => [c.name, c.amount]))).toEqual({ Food: 80_000, Transport: 20_000 })
    expect(food).toBe(80_000)
    expect(total).toBe(100_000)
  })
})

describe("FN-21 net worth", () => {
  it("is opening balances plus income minus spending at each month end", async () => {
    const trend = await withUser(u, (tx) => netWorthTrend(tx, "2026-12-01", 2))
    // 1,000,000 opening − 70,000 − 30,000 spent in December (income was deleted, transfers net out)
    expect(trend).toEqual([
      { month: "2026-11-01", amount: 1_000_000 },
      { month: "2026-12-01", amount: 900_000 },
    ])
  })
})

describe("SB-01 recurring kinds", () => {
  it("a recurring transfer needs two different accounts and no category", async () => {
    const base = { userId: u, name: "Savings", amount: 500_000, cycleUnit: "month" as const, billingAnchorDay: 25, nextBillingDate: "2026-12-25" }
    await withUser(u, (tx) => tx.insert(subscriptions).values({ ...base, kind: "transfer", walletId: ids.cash, toWalletId: ids.bank }))
    await expect(
      withUser(u, (tx) => tx.insert(subscriptions).values({ ...base, kind: "transfer", walletId: ids.cash, toWalletId: ids.cash })),
    ).rejects.toThrow()
    await expect(withUser(u, (tx) => tx.insert(subscriptions).values({ ...base, kind: "income", walletId: ids.cash }))).rejects.toThrow()
  })
})
