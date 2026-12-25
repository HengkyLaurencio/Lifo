// FN-04 acceptance: balances = opening balance + transactions, after edits, deletes and transfers. `pnpm test:db`.
import { and, eq } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { db, withUser } from "@/db"
import { budgets, categories, debts, notifications, payees, subscriptions, transactionSplits, transactions, users, wallets } from "@/db/schema"
import { categoryInUse, correctBalance, importHints, importRows, inCategory, namedCategory, netWorthTrend, openDebts, spendingByCategory, spendingByMonth, spentInCategory, statementBalance, transactionRows, walletsWithBalance, withBudgetAlert, withRepaymentCheck } from "./finance-db"

let u = ""
let stranger = "" // another user, whose rows must stay out of reach
const theirs = { wallet: "", category: "", payee: "" }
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
  const [other] = await db
    .insert(users)
    .values({ name: "Finance stranger", email: `fin-other-${Date.now()}@test.invalid` })
    .returning({ id: users.id })
  stranger = other.id
  await withUser(stranger, async (tx) => {
    const [w] = await tx.insert(wallets).values({ userId: stranger, name: "Theirs", type: "cash" }).returning()
    const [c] = await tx.insert(categories).values({ userId: stranger, name: "Theirs", kind: "expense" }).returning()
    const [p] = await tx.insert(payees).values({ userId: stranger, name: "Theirs" }).returning()
    Object.assign(theirs, { wallet: w.id, category: c.id, payee: p.id })
  })
})

afterAll(async () => {
  for (const id of [u, stranger]) if (id) await db.delete(users).where(eq(users.id, id))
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

/** An account of its own, so these tests don't move the balances above. */
const newWallet = async (name: string, type: "bank" | "credit", openingBalance = 0) =>
  (await withUser(u, (tx) => tx.insert(wallets).values({ userId: u, name, type, openingBalance }).returning({ id: wallets.id })))[0].id
const inWallet = (id: string) => withUser(u, (tx) => tx.select().from(transactions).where(eq(transactions.walletId, id)))

describe("FN-28 balance check", () => {
  const today = "2027-06-10"
  const correct = (walletId: string, realBalance: number, id: string = crypto.randomUUID()) => withUser(u, (tx) => correctBalance(tx, u, { id, walletId, realBalance, today }))
  const balance = async (name: string) => (await balances())[name]

  it("adjusts down, up and by zero with a transaction in Other", async () => {
    const w = await newWallet("Checked", "bank", 500_000)
    expect(await correct(w, 450_000)).toEqual({ difference: -50_000 })
    expect(await balance("Checked")).toBe(450_000)
    expect(await correct(w, 470_000)).toEqual({ difference: 20_000 })
    expect(await correct(w, 470_000)).toEqual({ difference: 0 })
    const rows = await withUser(u, (tx) => transactionRows(tx, eq(transactions.walletId, w), 10))
    expect(rows.map((r) => [r.type, r.amount, r.categoryName, r.note, r.occurredOn]).sort()).toEqual([
      ["expense", 50_000, "Other", "Balance adjustment", today],
      ["income", 20_000, "Other", "Balance adjustment", today],
    ])
  })

  it("works for a card: owing more is spending, and it can be overpaid", async () => {
    const card = await newWallet("Checked card", "credit", -100_000)
    expect(await correct(card, -150_000)).toEqual({ difference: -50_000 })
    expect(await correct(card, 25_000)).toEqual({ difference: 175_000 })
    expect(await balance("Checked card")).toBe(25_000)
  })

  it("saves once for a repeated id, also at the same time, and answers the same", async () => {
    const w = await newWallet("Tapped twice", "bank", 100_000)
    const id = crypto.randomUUID()
    expect(await Promise.all([correct(w, 80_000, id), correct(w, 80_000, id)])).toEqual([{ difference: -20_000 }, { difference: -20_000 }])
    // spending logged in between must not turn the repeat into a second correction
    await withUser(u, (tx) => tx.insert(transactions).values({ userId: u, walletId: w, type: "expense", amount: 5_000, categoryId: ids.food, occurredOn: today }))
    expect(await correct(w, 80_000, id)).toEqual({ difference: -20_000 })
    expect(await inWallet(w)).toHaveLength(2)
  })

  it("two checks at once end at the real balance", async () => {
    const w = await newWallet("Two devices", "bank", 100_000)
    await Promise.all([correct(w, 70_000), correct(w, 70_000)])
    expect(await balance("Two devices")).toBe(70_000)
    expect(await inWallet(w)).toHaveLength(1)
  })

  it("does not claim an undone adjustment is saved", async () => {
    const w = await newWallet("Undone", "bank", 10_000)
    const id = crypto.randomUUID()
    await correct(w, 5_000, id)
    await withUser(u, (tx) => tx.update(transactions).set({ deletedAt: new Date() }).where(eq(transactions.id, id)))
    expect(await correct(w, 5_000, id)).toHaveProperty("error")
  })

  it("refuses another user's account", async () => {
    expect(await correct(theirs.wallet, 1_000)).toEqual({ error: "Account not found" })
  })

  it("fires the budget alert, and uses an archived Other", async () => {
    const w = await newWallet("Budgeted", "bank", 100_000)
    const sent = await withUser(u, async (tx) => {
      const other = await namedCategory(tx, u, "Other", "expense")
      await tx.update(categories).set({ archivedAt: new Date() }).where(eq(categories.id, other))
      const [b] = await tx.insert(budgets).values({ userId: u, categoryId: other, month: "2027-07-01", amount: 50_000 }).returning()
      await correctBalance(tx, u, { id: crypto.randomUUID(), walletId: w, realBalance: 55_000, today: "2027-07-05" })
      await tx.update(categories).set({ archivedAt: null }).where(eq(categories.id, other))
      return tx.select({ body: notifications.body }).from(notifications).where(eq(notifications.sourceId, b.id))
    })
    expect(sent).toEqual([{ body: expect.stringMatching(/80%/) }])
  })
})

describe("FN-12 statement import", () => {
  const format = { date: "Tanggal", amount: "Jumlah", note: "Keterangan", type: null, dateFormat: "DD/MM/YYYY" as const, positiveIsSpending: false }
  const row = { occurredOn: "2027-08-01", type: "expense" as const, amount: 40_000, note: "Gojek 123" }
  const run = (walletId: string, rows: Parameters<typeof importRows>[2]["rows"]) =>
    withUser(u, (tx) => importRows(tx, u, { walletId, expenseCategoryId: ids.food, incomeCategoryId: ids.salary, rows, format }))
  const hintsOf = (walletId: string) => withUser(u, (tx) => importHints(tx, walletId))

  it("saves each row's category and payee and the format; the same file again adds nothing", async () => {
    const w = await newWallet("Import", "bank")
    const [rides, payee, budget] = await withUser(u, async (tx) => {
      const [c] = await tx.insert(categories).values({ userId: u, name: "Rides", kind: "expense" }).returning()
      const [p] = await tx.insert(payees).values({ userId: u, name: "Gojek", defaultCategoryId: c.id }).returning()
      const [b] = await tx.insert(budgets).values({ userId: u, categoryId: c.id, month: "2027-08-01", amount: 40_000 }).returning()
      return [c.id, p.id, b.id]
    })
    const rows = [
      { ...row, categoryId: rides, payeeId: payee },
      { ...row, note: "Lunch" },
      { ...row, type: "income" as const, note: "Pay" },
    ]
    expect(await run(w, rows)).toEqual({ added: 3, duplicates: 0 })
    expect(await run(w, rows.map((r) => ({ ...r, categoryId: undefined, payeeId: undefined })))).toEqual({ added: 0, duplicates: 3 })
    const saved = await inWallet(w)
    expect(Object.fromEntries(saved.map((t) => [t.note, [t.categoryId, t.payeeId]]))).toEqual({ "Gojek 123": [rides, payee], Lunch: [ids.food, null], Pay: [ids.salary, null] })
    // the alert counts the row's own category
    expect(await withUser(u, (tx) => tx.select({ id: notifications.id }).from(notifications).where(eq(notifications.sourceId, budget)))).toHaveLength(1)
    expect((await hintsOf(w))?.format).toEqual(format)
  })

  it("refuses another user's account, category and payee, and a category of the wrong kind, without saving anything", async () => {
    const w = await newWallet("Refused", "bank")
    expect(await run(theirs.wallet, [row])).toEqual({ error: "Account not found" })
    expect(await run(w, [row, { ...row, categoryId: theirs.category }])).toEqual({ error: "Category not found" })
    expect(await run(w, [{ ...row, type: "income", categoryId: ids.food }])).toEqual({ error: "Category not found" })
    expect(await run(w, [{ ...row, payeeId: theirs.payee }])).toEqual({ error: "Payee not found" })
    expect(await inWallet(w)).toEqual([])
    expect((await hintsOf(w))?.format).toBeNull()
  })

  it("hints hold the latest category per description, and only the user's own data", async () => {
    const w = await newWallet("Hints", "bank")
    const day = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10)
    await withUser(u, async (tx) => {
      const [old] = await tx.insert(categories).values({ userId: u, name: "Old", kind: "expense" }).returning()
      const base = { userId: u, walletId: w, type: "expense" as const, amount: 1_000 }
      await tx.insert(transactions).values([
        { ...base, note: "Hint shop 11", categoryId: old.id, occurredOn: day(20) },
        { ...base, note: "HINT  shop 12", categoryId: ids.food, occurredOn: day(10) },
        { ...base, note: "Hint long ago", categoryId: ids.food, occurredOn: day(400) },
      ])
    })
    const hints = await hintsOf(w)
    expect(hints?.history.filter((h) => h.text.startsWith("hint"))).toEqual([{ text: "hint shop", type: "expense", categoryId: ids.food }])
    expect(hints?.payees.some((p) => p.id === theirs.payee)).toBe(false)
    expect(await hintsOf(theirs.wallet)).toBeNull()
  })
})
