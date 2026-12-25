import { and, asc, desc, eq, getTableColumns, gte, inArray, isNotNull, isNull, lte, or, sql, type SQL } from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"
import type { Tx } from "@/db"
import { budgets, categories, debts, notifications, payees, subscriptions, transactionSplits, transactionTemplates, transactions, wallets } from "@/db/schema"
import { todayIn } from "./dates"
import { addMonths, budgetLines, crossedThreshold, formatMonth, monthEnd, settlementChange, type SpendingLine } from "./finance"
import { cleanDescription, type StatementFormat, type StatementHints, type StatementRow, unseenRows } from "./statement"

// "wallets"."id" is written out: drizzle renders ${wallets.id} unqualified, which the subquery would bind to t.id
/** FN-04: opening balance + income − expenses − transfers out + transfers in (deleted transactions excluded). */
export const balanceOf = sql<number>`(${wallets.openingBalance} + coalesce((
  select sum(case when t.type = 'income' then t.amount when t.type = 'expense' or t.wallet_id = "wallets"."id" then -t.amount else t.amount end)
  from transactions t
  where t.deleted_at is null and (t.wallet_id = "wallets"."id" or t.to_wallet_id = "wallets"."id")
), 0))`.mapWith(Number)

export function walletsWithBalance(tx: Tx) {
  return tx
    .select({ ...getTableColumns(wallets), balance: balanceOf })
    .from(wallets)
    .orderBy(sql`${wallets.archivedAt} is not null`, asc(wallets.position), asc(wallets.createdAt))
}

/** FN-18: spending on a card minus payments to it between two dates; negative = paid more than spent. */
export async function statementBalance(tx: Tx, walletId: string, from: string, to: string) {
  const [r] = await rowsOf(
    tx,
    sql`select coalesce(sum(case when t.type = 'expense' or (t.type = 'transfer' and t.wallet_id = ${walletId}) then t.amount else -t.amount end), 0) as n
        from transactions t
        where t.deleted_at is null and (t.wallet_id = ${walletId} or t.to_wallet_id = ${walletId}) and t.occurred_on between ${from} and ${to}`,
  )
  return Number(r.n)
}

const spent = sql<number>`coalesce(sum(${transactions.amount}), 0)`.mapWith(Number)
const expenseIn = (from: string, to: string) =>
  and(eq(transactions.type, "expense"), isNull(transactions.deletedAt), gte(transactions.occurredOn, from), lte(transactions.occurredOn, to))

/**
 * FN-24: spending lines: an unsplit expense is one line in its category, a split expense one line per part.
 * Every per-category figure (charts, budgets, report) reads these, so a split counts in each of its categories.
 */
export const expenseLines = sql`(
  select t.category_id, t.amount, t.occurred_on, t.payee_id, t.wallet_id from transactions t
  where t.type = 'expense' and t.deleted_at is null
    and not exists (select 1 from transaction_splits s where s.transaction_id = t.id)
  union all
  select s.category_id, s.amount, t.occurred_on, t.payee_id, t.wallet_id from transaction_splits s
  join transactions t on t.id = s.transaction_id
  where t.type = 'expense' and t.deleted_at is null
)`

type Row = Record<string, unknown>
const rowsOf = async (tx: Tx, q: SQL) => ((await tx.execute(q)) as unknown as { rows: Row[] }).rows

/** FN-06/07/20: spending per expense category between two dates (inclusive). */
export async function spendingBetween(tx: Tx, from: string, to: string) {
  const rows = await rowsOf(
    tx,
    sql`select l.category_id, c.name, sum(l.amount) as amount from ${expenseLines} l
        join categories c on c.id = l.category_id
        where l.occurred_on between ${from} and ${to}
        group by l.category_id, c.name`,
  )
  return rows.map((r) => ({ categoryId: r.category_id as string, name: r.name as string, amount: Number(r.amount) }))
}

/** FN-06/07: spending per expense category in one month. */
export function spendingByCategory(tx: Tx, month: string) {
  return spendingBetween(tx, month, monthEnd(month))
}

/** FN-20: spending per payee and per account between two dates, largest first. */
export async function spendingBy(tx: Tx, by: "payee" | "account", from: string, to: string) {
  const q =
    by === "payee"
      ? sql`select p.name, sum(l.amount) as amount from ${expenseLines} l join payees p on p.id = l.payee_id
            where l.occurred_on between ${from} and ${to} group by p.name order by 2 desc limit 10`
      : sql`select w.name, sum(l.amount) as amount from ${expenseLines} l join wallets w on w.id = l.wallet_id
            where l.occurred_on between ${from} and ${to} group by w.name order by 2 desc limit 10`
  return (await rowsOf(tx, q)).map((r) => ({ name: r.name as string, amount: Number(r.amount) }))
}

/** FN-11: spent in one category in one month, split parts included. */
export async function spentInCategory(tx: Tx, categoryId: string, month: string) {
  const [r] = await rowsOf(
    tx,
    sql`select coalesce(sum(l.amount), 0) as n from ${expenseLines} l where l.category_id = ${categoryId} and l.occurred_on between ${month} and ${monthEnd(month)}`,
  )
  return Number(r.n)
}

/** FN-19: income and spending per day of one month. */
export async function dailyTotals(tx: Tx, month: string) {
  const rows = await tx
    .select({ day: transactions.occurredOn, type: transactions.type, amount: spent })
    .from(transactions)
    .where(and(isNull(transactions.deletedAt), gte(transactions.occurredOn, month), lte(transactions.occurredOn, monthEnd(month))))
    .groupBy(transactions.occurredOn, transactions.type)
  const days: Record<string, { income: number; spending: number }> = {}
  for (const r of rows) {
    if (r.type === "transfer") continue
    const d = (days[r.day] ??= { income: 0, spending: 0 })
    if (r.type === "income") d.income += r.amount
    else d.spending += r.amount
  }
  return days
}

/** FN-21: net worth (all accounts, archived included, minus the debts you owe) at the end of each of the `count` months ending with `month`. */
export async function netWorthTrend(tx: Tx, month: string, count: number, tz: string) {
  const first = addMonths(month, 1 - count)
  const ends = Array.from({ length: count }, (_, i) => monthEnd(addMonths(first, i)))
  const [o] = await tx.select({ n: sql<number>`coalesce(sum(${wallets.openingBalance}), 0)`.mapWith(Number) }).from(wallets)
  const flows = await tx
    .select({ day: transactions.occurredOn, type: transactions.type, amount: spent })
    .from(transactions)
    .where(and(isNull(transactions.deletedAt), lte(transactions.occurredOn, ends.at(-1)!), sql`${transactions.type} <> 'transfer'`))
    .groupBy(transactions.occurredOn, transactions.type)
  const owed = await tx
    .select({ id: debts.id, amount: debts.amount, createdAt: debts.createdAt, settledAt: debts.settledAt })
    .from(debts)
    .where(eq(debts.direction, "i_owe"))
  const paid = await tx
    .select({ debtId: transactions.debtId, day: transactions.occurredOn, amount: transactions.amount })
    .from(transactions)
    .innerJoin(debts, eq(debts.id, transactions.debtId))
    .where(and(isNull(transactions.deletedAt), eq(debts.direction, "i_owe")))
  const owedAt = (end: string) =>
    owed
      .filter((d) => todayIn(tz, d.createdAt) <= end && !(d.settledAt && todayIn(tz, d.settledAt) <= end))
      .reduce((n, d) => n + Math.max(0, paid.filter((p) => p.debtId === d.id && p.day <= end).reduce((left, p) => left - p.amount, d.amount)), 0)
  return ends.map((end, i) => ({
    month: addMonths(first, i),
    amount: flows.filter((f) => f.day <= end).reduce((n, f) => n + (f.type === "income" ? f.amount : -f.amount), o.n) - owedAt(end),
  }))
}

/** FN-07: spending per month for the `count` months ending with `month` (months without spending = 0). */
export async function spendingByMonth(tx: Tx, month: string, count: number) {
  const first = addMonths(month, 1 - count)
  const m = sql<string>`to_char(${transactions.occurredOn}, 'YYYY-MM-01')`
  const rows = await tx.select({ month: m, amount: spent }).from(transactions).where(expenseIn(first, monthEnd(month))).groupBy(m)
  return Array.from({ length: count }, (_, i) => {
    const key = addMonths(first, i)
    return { month: key, amount: rows.find((r) => r.month === key)?.amount ?? 0 }
  })
}

/** FN-10/20: income and spending between two dates (transfers are neither). */
export async function periodTotals(tx: Tx, from: string, to: string) {
  const rows = await tx
    .select({ type: transactions.type, amount: spent })
    .from(transactions)
    .where(and(isNull(transactions.deletedAt), gte(transactions.occurredOn, from), lte(transactions.occurredOn, to)))
    .groupBy(transactions.type)
  const of = (t: string) => rows.find((r) => r.type === t)?.amount ?? 0
  return { income: of("income"), spending: of("expense") }
}

export function monthTotals(tx: Tx, month: string) {
  return periodTotals(tx, month, monthEnd(month))
}

/** FN-05/24: transactions of a category, also those with only a split part in it. */
export const inCategory = (id: string) =>
  or(eq(transactions.categoryId, id), sql`exists (select 1 from transaction_splits s where s.transaction_id = "transactions"."id" and s.category_id = ${id})`)

const toWallet = alias(wallets, "to_wallet")

/** FN-05: transactions with their category and accounts, newest first. */
export function transactionRows(tx: Tx, where: SQL | undefined, limit: number) {
  return tx
    .select({
      id: transactions.id,
      type: transactions.type,
      amount: transactions.amount,
      occurredOn: transactions.occurredOn,
      note: transactions.note,
      payee: payees.name,
      splits: sql<{ categoryId: string; name: string; amount: number }[] | null>`(
        select json_agg(json_build_object('categoryId', s.category_id, 'name', c.name, 'amount', s.amount) order by s.created_at)
        from transaction_splits s join categories c on c.id = s.category_id where s.transaction_id = ${transactions.id})`,
      walletId: transactions.walletId,
      walletName: wallets.name,
      toWalletId: transactions.toWalletId,
      toWalletName: toWallet.name,
      categoryId: transactions.categoryId,
      categoryName: categories.name,
      icon: categories.icon,
      tone: categories.tone,
      hasReceipt: sql<boolean>`${transactions.receiptUrl} is not null`,
    })
    .from(transactions)
    .innerJoin(wallets, eq(wallets.id, transactions.walletId))
    .leftJoin(toWallet, eq(toWallet.id, transactions.toWalletId))
    .leftJoin(categories, eq(categories.id, transactions.categoryId))
    .leftJoin(payees, eq(payees.id, transactions.payeeId))
    .where(and(isNull(transactions.deletedAt), where))
    .orderBy(desc(transactions.occurredOn), desc(transactions.createdAt))
    .limit(limit)
}

/** Options for the transaction form: active accounts, and active categories with the most used first. */
export async function formOptions(tx: Tx) {
  const ws = await tx
    .select({ id: wallets.id, name: wallets.name })
    .from(wallets)
    .where(isNull(wallets.archivedAt))
    .orderBy(asc(wallets.position), asc(wallets.createdAt))
  const uses = sql<number>`(select count(*) from transactions t where t.category_id = "categories"."id" and t.deleted_at is null)`.mapWith(Number)
  const cs = await tx
    .select({ id: categories.id, name: categories.name, kind: categories.kind, icon: categories.icon, tone: categories.tone, uses })
    .from(categories)
    .where(isNull(categories.archivedAt))
    .orderBy(asc(categories.name))
  const ps = await tx.select({ id: payees.id, name: payees.name, categoryId: payees.defaultCategoryId }).from(payees).orderBy(asc(payees.name))
  const ts = await tx.select().from(transactionTemplates).orderBy(asc(transactionTemplates.position))
  const pn = new Map(ps.map((p) => [p.id, p.name]))
  const templates = ts.map((t) => ({
    id: t.id,
    name: t.name,
    type: t.type,
    amount: t.amount,
    walletId: t.walletId,
    toWalletId: t.toWalletId,
    categoryId: t.categoryId,
    payee: (t.payeeId && pn.get(t.payeeId)) || "",
    note: t.note ?? "",
  }))
  return { wallets: ws, categories: cs, payees: ps, templates }
}

// RLS hides other users' rows, but FK checks do not: check ownership with an RLS select first.
export async function ownWallet(tx: Tx, id: string) {
  const [w] = await tx.select({ id: wallets.id }).from(wallets).where(eq(wallets.id, id))
  return !!w
}
export async function ownCategory(tx: Tx, id: string) {
  const [c] = await tx.select({ kind: categories.kind }).from(categories).where(eq(categories.id, id))
  return c?.kind
}

const NAMED = { Debts: { icon: "banknote", tone: "peach" }, Other: { icon: "ellipsis", tone: "brand" } } as const

/** The "Debts" (FN-23) or "Other" (FN-28) category of a kind, also an archived one; created when it is missing. */
export async function namedCategory(tx: Tx, userId: string, name: keyof typeof NAMED, kind: "income" | "expense") {
  const find = () =>
    tx
      .select({ id: categories.id })
      .from(categories)
      .where(and(eq(categories.kind, kind), sql`lower(${categories.name}) = lower(${name})`))
  const [c] = await find()
  if (c) return c.id
  await tx.insert(categories).values({ userId, name, kind, ...NAMED[name] }).onConflictDoNothing()
  return (await find())[0].id
}

/** Anything the database refuses to delete a category under: transactions (also in Trash), split parts, budgets and bills. */
export async function categoryInUse(tx: Tx, id: string) {
  const [used] = await tx
    .select({ id: transactions.id })
    .from(transactions)
    .where(eq(transactions.categoryId, id))
    .union(tx.select({ id: transactionSplits.id }).from(transactionSplits).where(eq(transactionSplits.categoryId, id)))
    .union(tx.select({ id: budgets.id }).from(budgets).where(eq(budgets.categoryId, id)))
    .union(tx.select({ id: subscriptions.id }).from(subscriptions).where(eq(subscriptions.categoryId, id)))
    .limit(1)
  return !!used
}

/** FN-17: the payee with this name (any case), created if new; remembers the latest category. */
export async function upsertPayee(tx: Tx, userId: string, name: string, categoryId: string | null) {
  const [found] = await tx.select({ id: payees.id }).from(payees).where(sql`lower(${payees.name}) = lower(${name})`)
  if (found) {
    if (categoryId) await tx.update(payees).set({ defaultCategoryId: categoryId }).where(eq(payees.id, found.id))
    return found.id
  }
  const [p] = await tx.insert(payees).values({ userId, name, defaultCategoryId: categoryId }).returning({ id: payees.id })
  return p.id
}

/** FN-22: money moved into the goal's account minus money moved out, counting only transactions tagged with the goal. */
export const goalSaved = sql<number>`coalesce((
  select sum(case when t.to_wallet_id = "goals"."wallet_id" then t.amount when t.wallet_id = "goals"."wallet_id" then -t.amount else 0 end)
  from transactions t where t.goal_id = "goals"."id" and t.deleted_at is null
), 0)`.mapWith(Number)

/** FN-23: what has been paid back on a debt; the rest is what is still open. */
export const debtPaid = sql<number>`coalesce((select sum(t.amount) from transactions t where t.debt_id = "debts"."id" and t.deleted_at is null), 0)`.mapWith(Number)

/** FN-23: what is left of the open debts, in both directions. */
export async function openDebts(tx: Tx) {
  const rows = await tx
    .select({ direction: debts.direction, left: sql<number>`sum(greatest(${debts.amount} - ${debtPaid}, 0))`.mapWith(Number) })
    .from(debts)
    .where(isNull(debts.settledAt))
    .groupBy(debts.direction)
  const of = (d: "i_owe" | "owed_to_me") => rows.find((r) => r.direction === d)?.left ?? 0
  return { iOwe: of("i_owe"), owedToMe: of("owed_to_me") }
}

/** FN-23: run `write`, then settle or reopen the debts whose amount or repayments it changed. */
export async function withDebtSettlement<T>(tx: Tx, debtIds: string[], write: () => Promise<T>) {
  if (!debtIds.length) return write()
  const read = () => tx.select({ id: debts.id, amount: debts.amount, paid: debtPaid }).from(debts).where(inArray(debts.id, debtIds))
  await tx.select({ id: debts.id }).from(debts).where(inArray(debts.id, debtIds)).for("update") // two repayments at once: one waits
  const before = await read()
  const result = await write()
  for (const after of await read()) {
    const settle = settlementChange(before.find((d) => d.id === after.id)!, after)
    if (settle === null) continue
    await tx.update(debts).set({ settledAt: settle ? sql`coalesce(${debts.settledAt}, now())` : null }).where(eq(debts.id, after.id))
    if (settle) await tx.delete(notifications).where(unsentDebtReminders(after.id))
  }
  return result
}

/** The same for a change to transactions, which may be repayments. */
export async function withRepaymentCheck<T>(tx: Tx, transactionIds: string[], write: () => Promise<T>) {
  const rows = await tx
    .selectDistinct({ id: transactions.debtId })
    .from(transactions)
    .where(and(inArray(transactions.id, transactionIds), isNotNull(transactions.debtId)))
  return withDebtSettlement(tx, rows.map((r) => r.id!), write)
}

/** Reminders still to be sent; the reminder job queues them again while the debt is open. */
export const unsentDebtReminders = (id: string) => and(eq(notifications.sourceType, "debts"), eq(notifications.sourceId, id), isNull(notifications.sentAt))

/**
 * FN-11: run `write`, which saves these transactions; notify once for every budget it pushed past 80 % or 100 %.
 * Every write that adds spending goes through here.
 */
export async function withBudgetAlert<T>(tx: Tx, userId: string, lines: SpendingLine[], write: () => Promise<T>) {
  const at = budgetLines(lines)
  if (!at.length) return write()
  const set = await tx
    .select({ id: budgets.id, amount: budgets.amount, name: categories.name, categoryId: budgets.categoryId, month: budgets.month })
    .from(budgets)
    .innerJoin(categories, eq(categories.id, budgets.categoryId))
    .where(or(...at.map((l) => and(eq(budgets.categoryId, l.categoryId), eq(budgets.month, l.month)))))
  const spentNow = async () => {
    const totals: number[] = []
    for (const b of set) totals.push(await spentInCategory(tx, b.categoryId, b.month))
    return totals
  }
  const before = await spentNow()
  const result = await write()
  const after = await spentNow()
  for (const [i, b] of set.entries()) {
    const t = crossedThreshold(before[i], after[i], b.amount)
    if (!t) continue
    const month = formatMonth(b.month)
    await tx
      .insert(notifications)
      .values({
        userId,
        type: "budget",
        sourceType: "budgets",
        sourceId: b.id,
        title: `${b.name} budget`,
        body: t === 100 ? `${b.name} has used all of its ${month} budget` : `${b.name} has used 80% of its ${month} budget`,
        scheduledFor: new Date(),
      })
      .onConflictDoNothing()
  }
  return result
}

/**
 * FN-28: one transaction in "Other" that brings an account to its real balance. Answers the signed difference that was
 * saved (0 = already right). The same `id` again saves nothing and answers the first difference.
 */
export async function correctBalance(tx: Tx, userId: string, v: { id: string; walletId: string; realBalance: number; today: string }): Promise<{ difference: number } | { error: string }> {
  // the lock also holds back new transactions of this account: their foreign key needs the row
  const [w] = await tx.select({ id: wallets.id }).from(wallets).where(eq(wallets.id, v.walletId)).for("update")
  if (!w) return { error: "Account not found" }
  const [saved] = await tx
    .select({ type: transactions.type, amount: transactions.amount })
    .from(transactions)
    .where(and(eq(transactions.id, v.id), eq(transactions.walletId, v.walletId), isNull(transactions.deletedAt)))
  if (saved) return { difference: saved.type === "income" ? saved.amount : -saved.amount }
  // a statement of its own: it sees what was committed while this one waited for the lock
  const [{ balance }] = await tx.select({ balance: balanceOf }).from(wallets).where(eq(wallets.id, v.walletId))
  const difference = v.realBalance - balance
  if (!difference) return { difference: 0 }
  const type = difference > 0 ? ("income" as const) : ("expense" as const)
  const row = {
    id: v.id,
    userId,
    walletId: v.walletId,
    type,
    amount: Math.abs(difference),
    categoryId: await namedCategory(tx, userId, "Other", type),
    occurredOn: v.today,
    note: "Balance adjustment",
  }
  const done = await withBudgetAlert(tx, userId, [row], () => tx.insert(transactions).values(row).onConflictDoNothing().returning({ id: transactions.id }))
  // the id belongs to something else, e.g. an adjustment that was undone
  return done.length ? { difference } : { error: "Couldn't save the adjustment. Try again." }
}

export type ImportRow = StatementRow & { categoryId?: string; payeeId?: string }
export type StatementImport = { walletId: string; expenseCategoryId: string; incomeCategoryId: string; rows: ImportRow[]; format?: StatementFormat }

/** FN-12: save the rows the account doesn't have yet, and how the file was read. */
export async function importRows(tx: Tx, userId: string, v: StatementImport): Promise<{ added: number; duplicates: number } | { error: string }> {
  if (!(await ownWallet(tx, v.walletId))) return { error: "Account not found" }
  const defaults = { expense: v.expenseCategoryId, income: v.incomeCategoryId }
  const categoryIds = [...new Set([...Object.values(defaults), ...v.rows.flatMap((r) => r.categoryId ?? [])])]
  const kinds = new Map((await tx.select({ id: categories.id, kind: categories.kind }).from(categories).where(inArray(categories.id, categoryIds))).map((c) => [c.id, c.kind]))
  if (kinds.get(defaults.expense) !== "expense" || kinds.get(defaults.income) !== "income" || v.rows.some((r) => r.categoryId && kinds.get(r.categoryId) !== r.type))
    return { error: "Category not found" }
  const payeeIds = [...new Set(v.rows.flatMap((r) => r.payeeId ?? []))]
  if (payeeIds.length && (await tx.select({ id: payees.id }).from(payees).where(inArray(payees.id, payeeIds))).length !== payeeIds.length)
    return { error: "Payee not found" }

  const dates = v.rows.map((r) => r.occurredOn).sort()
  const existing = await tx
    .select({ occurredOn: transactions.occurredOn, type: transactions.type, amount: transactions.amount, note: transactions.note })
    .from(transactions)
    .where(and(eq(transactions.walletId, v.walletId), isNull(transactions.deletedAt), sql`${transactions.occurredOn} between ${dates[0]} and ${dates.at(-1)}`))
  const fresh = unseenRows(existing, v.rows)
  const values = fresh.map((r) => ({
    userId,
    walletId: v.walletId,
    type: r.type,
    amount: r.amount,
    categoryId: r.categoryId ?? defaults[r.type],
    payeeId: r.payeeId ?? null,
    occurredOn: r.occurredOn,
    note: r.note || null,
  }))
  if (values.length) await withBudgetAlert(tx, userId, values, () => tx.insert(transactions).values(values))
  if (v.format) await tx.update(wallets).set({ statementFormat: v.format }).where(eq(wallets.id, v.walletId))
  return { added: fresh.length, duplicates: v.rows.length - fresh.length }
}

/** FN-12: what the import preview guesses with; null when the account isn't the user's. Archived categories are not suggested. */
export async function importHints(tx: Tx, walletId: string): Promise<StatementHints | null> {
  const [w] = await tx.select({ format: wallets.statementFormat }).from(wallets).where(eq(wallets.id, walletId))
  if (!w) return null
  const ps = await tx
    .select({ id: payees.id, name: payees.name, categoryId: categories.id, kind: categories.kind })
    .from(payees)
    .leftJoin(categories, and(eq(categories.id, payees.defaultCategoryId), isNull(categories.archivedAt)))
    .orderBy(asc(payees.name))
    .limit(1000)
  // shortcut: guesses from the latest 5,000 transactions and 1,000 descriptions; group in SQL when someone logs more in a year
  const rows = await tx
    .select({ note: transactions.note, type: categories.kind, categoryId: categories.id })
    .from(transactions)
    .innerJoin(categories, and(eq(categories.id, transactions.categoryId), isNull(categories.archivedAt)))
    .where(and(isNull(transactions.deletedAt), isNotNull(transactions.note), sql`${transactions.occurredOn} >= current_date - interval '12 months'`))
    .orderBy(desc(transactions.occurredOn), desc(transactions.createdAt))
    .limit(5000)
  const history = new Map<string, StatementHints["history"][number]>()
  for (const { note, type, categoryId } of rows) {
    const text = cleanDescription(note!)
    if (text && history.size < 1000 && !history.has(`${type}|${text}`)) history.set(`${type}|${text}`, { text, type, categoryId })
  }
  return { format: w.format, payees: ps, history: [...history.values()] }
}
