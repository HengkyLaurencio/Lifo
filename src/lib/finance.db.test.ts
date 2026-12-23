// FN-04 acceptance: balances = opening balance + transactions, after edits, deletes and transfers. `pnpm test:db`.
import { and, eq } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { db, withUser } from "@/db"
import { budgets, categories, debts, notifications, subscriptions, transactionSplits, transactions, users, wallets } from "@/db/schema"
import { categoryInUse, inCategory, netWorthTrend, openDebts, spendingByCategory, spendingByMonth, spentInCategory, statementBalance, transactionRows, walletsWithBalance, withBudgetAlert, withRepaymentCheck } from "./finance-db"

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
    // FIN-12: the category filter finds the split by a part that isn't its first
    const found = await withUser(u, (tx) => transactionRows(tx, inCategory(transport.id), 10))
    expect(found.map((t) => t.splits?.map((p) => p.name).sort())).toEqual([["Food", "Transport"]])
    expect(total).toBe(100_000)
  })
})

describe("FN-11 budget alert with splits", () => {
  // the same order as createTransaction: the split parts are saved inside `write`, before the "after" total
  const splitExpense = (amount: number, parts: { categoryId: string; amount: number }[]) =>
    withUser(u, (tx) => {
      const row = { userId: u, walletId: ids.cash, type: "expense" as const, amount, categoryId: parts[0].categoryId, occurredOn: "2027-01-15" }
      return withBudgetAlert(tx, u, [{ ...row, splits: parts }], async () => {
        const [t] = await tx.insert(transactions).values(row).returning({ id: transactions.id })
        await tx.insert(transactionSplits).values(parts.map((p) => ({ userId: u, transactionId: t.id, ...p })))
      })
    })
  const alerts = (budgetId: string) =>
    withUser(u, (tx) => tx.select({ body: notifications.body }).from(notifications).where(and(eq(notifications.type, "budget"), eq(notifications.sourceId, budgetId))))

  it("counts only the first category's part, not the whole amount", async () => {
    const [transport] = await withUser(u, (tx) => tx.insert(categories).values({ userId: u, name: "Taxi", kind: "expense" }).returning())
    const [b] = await withUser(u, (tx) => tx.insert(budgets).values({ userId: u, categoryId: ids.food, month: "2027-01-01", amount: 50_000 }).returning())
    // Food 10,000 of a 100,000 expense: 20 % of the Food budget, so no alert
    await splitExpense(100_000, [
      { categoryId: ids.food, amount: 10_000 },
      { categoryId: transport.id, amount: 90_000 },
    ])
    expect(await alerts(b.id)).toEqual([])
    // Food 35,000 more: 45,000 of 50,000 = 90 %, one 80 % alert
    await splitExpense(40_000, [
      { categoryId: ids.food, amount: 35_000 },
      { categoryId: transport.id, amount: 5_000 },
    ])
    const sent = await alerts(b.id)
    expect(sent).toHaveLength(1)
    expect(sent[0].body).toMatch(/80%/)
    // FIN-11: a part that isn't the first counts too: Food 5,000 more is 100 %
    await splitExpense(6_000, [
      { categoryId: transport.id, amount: 1_000 },
      { categoryId: ids.food, amount: 5_000 },
    ])
    expect(await alerts(b.id)).toHaveLength(2)
  })
})

describe("FN-21 net worth", () => {
  it("is opening balances plus income minus spending at each month end", async () => {
    const trend = await withUser(u, (tx) => netWorthTrend(tx, "2026-12-01", 2, "Asia/Jakarta"))
    // 1,000,000 opening − 70,000 − 30,000 spent in December (income was deleted, transfers net out)
    expect(trend).toEqual([
      { month: "2026-11-01", amount: 1_000_000 },
      { month: "2026-12-01", amount: 900_000 },
    ])
  })

  it("subtracts what is left of the debts you owe, from the month they were added (FIN-04)", async () => {
    const seen = await withUser(u, async (tx) => {
      const day = (d: string) => new Date(`${d}T05:00:00Z`)
      const debt = { userId: u, person: "Budi", amount: 100_000 }
      const rows = await tx
        .insert(debts)
        .values([
          { ...debt, direction: "i_owe", createdAt: day("2026-10-10") }, // 30,000 paid back in November
          { ...debt, direction: "i_owe", createdAt: day("2026-10-10"), settledAt: day("2026-11-20") }, // settled without payments
          { ...debt, direction: "i_owe", createdAt: new Date("2026-10-31T18:00:00Z") }, // already November in Jakarta
          { ...debt, direction: "owed_to_me", createdAt: day("2026-10-10"), amount: 40_000 },
        ])
        .returning({ id: debts.id })
      await tx.insert(transactions).values({ userId: u, walletId: ids.cash, type: "expense", amount: 30_000, categoryId: ids.food, occurredOn: "2026-11-15", debtId: rows[0].id })
      const seen = { trend: await netWorthTrend(tx, "2026-11-01", 3, "Asia/Jakarta"), open: await openDebts(tx) }
      await tx.delete(transactions).where(eq(transactions.debtId, rows[0].id))
      await tx.delete(debts)
      return seen
    })
    expect(seen.trend).toEqual([
      { month: "2026-09-01", amount: 1_000_000 },
      { month: "2026-10-01", amount: 800_000 },
      { month: "2026-11-01", amount: 800_000 }, // 970,000 in accounts, 70,000 + 100,000 still owed
    ])
    expect(seen.open).toEqual({ iOwe: 170_000, owedToMe: 40_000 })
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

describe("deleting a category (FIN-10)", () => {
  it("is refused while only a split part or a bill uses it", async () => {
    await withUser(u, async (tx) => {
      const [part, bill, unused] = await tx
        .insert(categories)
        .values(["Only in a split", "Only in a bill", "Unused"].map((name) => ({ userId: u, name, kind: "expense" as const })))
        .returning({ id: categories.id })
      const [t] = await tx
        .insert(transactions)
        .values({ userId: u, walletId: ids.cash, type: "expense", amount: 20_000, categoryId: ids.food, occurredOn: "2027-03-01" })
        .returning({ id: transactions.id })
      await tx.insert(transactionSplits).values([ids.food, part.id].map((categoryId) => ({ userId: u, transactionId: t.id, categoryId, amount: 10_000 })))
      await tx.insert(subscriptions).values({ userId: u, name: "Rent", amount: 1, cycleUnit: "month", billingAnchorDay: 1, nextBillingDate: "2027-03-01", walletId: ids.cash, categoryId: bill.id })
      expect(await categoryInUse(tx, part.id)).toBe(true)
      expect(await categoryInUse(tx, bill.id)).toBe(true)
      expect(await categoryInUse(tx, unused.id)).toBe(false)
    })
  })
})

describe("debt settlement (FIN-08)", () => {
  it("follows a repayment that is deleted and restored", async () => {
    await withUser(u, async (tx) => {
      const [d] = await tx.insert(debts).values({ userId: u, direction: "i_owe", person: "Budi", amount: 50_000, settledAt: new Date() }).returning({ id: debts.id })
      const [t] = await tx
        .insert(transactions)
        .values({ userId: u, walletId: ids.cash, type: "expense", amount: 50_000, categoryId: ids.food, occurredOn: "2027-04-01", debtId: d.id })
        .returning({ id: transactions.id })
      const settled = async () => (await tx.select({ at: debts.settledAt }).from(debts).where(eq(debts.id, d.id)))[0].at !== null
      const setDeleted = (deletedAt: Date | null) => withRepaymentCheck(tx, [t.id], () => tx.update(transactions).set({ deletedAt }).where(eq(transactions.id, t.id)))
      await setDeleted(new Date())
      expect(await settled()).toBe(false)
      await setDeleted(null)
      expect(await settled()).toBe(true)
    })
  })
})

describe("FN-18 statement balance (FIN-13)", () => {
  it("is spending minus payments inside the period", async () => {
    await withUser(u, async (tx) => {
      const [card] = await tx.insert(wallets).values({ userId: u, name: "Card", type: "credit", statementDay: 20, position: 2 }).returning({ id: wallets.id })
      const spend = { userId: u, walletId: card.id, type: "expense" as const, categoryId: ids.food }
      await tx.insert(transactions).values([
        { ...spend, amount: 300_000, occurredOn: "2027-05-10" },
        { ...spend, amount: 90_000, occurredOn: "2027-05-21" }, // the next statement
        { userId: u, walletId: ids.cash, toWalletId: card.id, type: "transfer", amount: 100_000, occurredOn: "2027-05-15" },
      ])
      expect(await statementBalance(tx, card.id, "2027-04-21", "2027-05-20")).toBe(200_000)
    })
  })
})
