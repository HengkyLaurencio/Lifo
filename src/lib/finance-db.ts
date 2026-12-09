import { and, asc, desc, eq, getTableColumns, gte, isNull, lte, sql, type SQL } from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"
import type { Tx } from "@/db"
import { categories, transactions, wallets } from "@/db/schema"
import { addMonths, monthEnd } from "./finance"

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

const spent = sql<number>`coalesce(sum(${transactions.amount}), 0)`.mapWith(Number)
const expenseIn = (from: string, to: string) =>
  and(eq(transactions.type, "expense"), isNull(transactions.deletedAt), gte(transactions.occurredOn, from), lte(transactions.occurredOn, to))

/** FN-06/07: spending per expense category in one month. */
export function spendingByCategory(tx: Tx, month: string) {
  return tx
    .select({ categoryId: transactions.categoryId, name: categories.name, amount: spent })
    .from(transactions)
    .innerJoin(categories, eq(categories.id, transactions.categoryId))
    .where(expenseIn(month, monthEnd(month)))
    .groupBy(transactions.categoryId, categories.name)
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

/** FN-10: income and spending in one month (transfers are neither). */
export async function monthTotals(tx: Tx, month: string) {
  const rows = await tx
    .select({ type: transactions.type, amount: spent })
    .from(transactions)
    .where(and(isNull(transactions.deletedAt), gte(transactions.occurredOn, month), lte(transactions.occurredOn, monthEnd(month))))
    .groupBy(transactions.type)
  const of = (t: string) => rows.find((r) => r.type === t)?.amount ?? 0
  return { income: of("income"), spending: of("expense") }
}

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
  return { wallets: ws, categories: cs }
}
