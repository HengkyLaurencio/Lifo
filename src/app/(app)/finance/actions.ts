"use server"

import { and, eq, inArray, isNotNull, isNull, ne, sql } from "drizzle-orm"
import { refresh } from "@/lib/refresh"
import { z } from "zod"
import { type Tx, withUser } from "@/db"
import { budgets, categories, payees, transactionSplits, transactionTemplates, transactions, wallets } from "@/db/schema"
import { addMonths, CATEGORY_ICONS, WALLET_TYPES } from "@/lib/finance"
import { requireUnlocked } from "@/lib/session"
import { firstIssue } from "@/lib/result"
import { getSettings } from "@/lib/settings"
import { todayIn } from "@/lib/dates"
import { DATE_FORMATS, type StatementHints } from "@/lib/statement"
import { categoryInUse, correctBalance, importHints, importRows, ownCategory, ownWallet, upsertPayee, withBudgetAlert, withRepaymentCheck } from "@/lib/finance-db"

type Result = { ok: true } | { ok: false; error: string; field?: string }

const MAX = 1e15
const isUnique = (e: unknown) => (e as { cause?: { code?: string }; code?: string })?.cause?.code === "23505" || (e as { code?: string })?.code === "23505"

const day = z.number().int().min(1, "Pick a day from 1 to 31").max(31, "Pick a day from 1 to 31").nullable()
const walletInput = z
  .object({
    name: z.string().trim().min(1, "Add a name").max(50, "At most 50 characters"),
    type: z.enum(WALLET_TYPES),
    openingBalance: z.number().int("Whole rupiah only").min(-MAX).max(MAX),
    // FN-18: credit cards only
    statementDay: day.optional().default(null),
    dueDay: day.optional().default(null),
  })
  .transform((v) => (v.type === "credit" ? v : { ...v, statementDay: null, dueDay: null }))
export type WalletInput = z.input<typeof walletInput>

/** FN-01 (also the "first account" onboarding step). */
export async function saveWallet(id: string | null, input: WalletInput): Promise<Result> {
  const { userId } = await requireUnlocked()
  const v = walletInput.safeParse(input)
  if (!v.success) return firstIssue(v.error)
  await withUser(userId, async (tx) => {
    if (id) return tx.update(wallets).set(v.data).where(eq(wallets.id, id))
    const [r] = await tx.select({ p: sql<number>`coalesce(max(${wallets.position}), -1) + 1` }).from(wallets)
    await tx.insert(wallets).values({ userId, ...v.data, position: Number(r.p) })
  })
  refresh()
  return { ok: true }
}

export async function setWalletArchived(id: string, archived: boolean): Promise<Result> {
  const { userId } = await requireUnlocked()
  await withUser(userId, (tx) => tx.update(wallets).set({ archivedAt: archived ? new Date() : null }).where(eq(wallets.id, id)))
  refresh()
  return { ok: true }
}

const balanceInput = z.object({ walletId: z.uuid(), realBalance: z.number().int("Whole rupiah only").min(-MAX).max(MAX), id: z.uuid() })

/** FN-28: log the difference between the real balance and Lifo's; `difference` 0 = already right. */
export async function adjustBalance(walletId: string, realBalance: number, id: string): Promise<Result & { difference?: number }> {
  const { userId } = await requireUnlocked()
  const v = balanceInput.safeParse({ walletId, realBalance, id })
  if (!v.success) return firstIssue(v.error)
  const today = todayIn((await getSettings(userId)).timezone)
  return withUser(userId, async (tx) => {
    const r = await correctBalance(tx, userId, { ...v.data, today })
    if ("error" in r) return { ok: false, error: r.error }
    refresh()
    return { ok: true, difference: r.difference }
  })
}

// shortcut: receipts live in the row as a data URL (≈ 200 KB each); move to object storage if they pile up
const RECEIPT_MAX = 700_000

const txInput = z
  .object({
    type: z.enum(["expense", "income", "transfer"]),
    amount: z.number().int("Whole rupiah only").min(1, "Enter an amount").max(MAX, "Amount is too large"),
    walletId: z.uuid("Pick an account"),
    toWalletId: z.uuid().nullable(),
    categoryId: z.uuid().nullable(),
    occurredOn: z.iso.date("Pick a date"),
    note: z.string().trim().max(500, "At most 500 characters"),
    // FN-17: who was paid; matched to a saved payee by name
    payee: z.string().trim().max(80, "At most 80 characters").optional(),
    // FN-24: an expense split over categories; the parts add up to the amount
    splits: z
      .array(z.object({ categoryId: z.uuid("Pick a category"), amount: z.number().int().min(1, "Enter an amount").max(MAX) }))
      .max(20)
      .optional(),
    // FN-09: one photo as a data URL (resized on the device); null removes it, absent keeps it
    receipt: z
      .string()
      .max(RECEIPT_MAX, "The photo is too large")
      .regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/, "Pick a photo")
      .nullable()
      .optional(),
  })
  .refine((v) => v.type !== "transfer" || (v.toWalletId && v.toWalletId !== v.walletId), "Pick a different account to transfer to")
  .refine((v) => v.type === "transfer" || v.categoryId || v.splits?.length, { message: "Pick a category", path: ["categoryId"] })
  .refine((v) => !v.splits?.length || (v.type === "expense" && v.splits.length >= 2), { message: "A split needs at least two parts", path: ["splits"] })
  .refine((v) => !v.splits?.length || v.splits.reduce((s, p) => s + p.amount, 0) === v.amount, { message: "The parts must add up to the amount", path: ["splits"] })
  .transform(({ receipt, payee, splits, ...v }) => ({
    row: {
      ...(v.type === "transfer"
        ? { ...v, categoryId: null, note: v.note || null }
        : { ...v, toWalletId: null, categoryId: splits?.length ? splits[0].categoryId : v.categoryId, note: v.note || null }),
      ...(receipt === undefined ? {} : { receiptUrl: receipt }),
    },
    payee: v.type === "transfer" ? "" : (payee ?? undefined),
    splits: v.type === "expense" ? (splits ?? []) : [],
  }))
export type TransactionInput = z.input<typeof txInput>

async function checkRefs(tx: Tx, { row: v, splits }: z.output<typeof txInput>) {
  if (!(await ownWallet(tx, v.walletId)) || (v.toWalletId && !(await ownWallet(tx, v.toWalletId)))) return "Account not found"
  if (v.categoryId && (await ownCategory(tx, v.categoryId)) !== v.type) return "Category not found"
  for (const p of splits) if ((await ownCategory(tx, p.categoryId)) !== "expense") return "Category not found"
}

/** Payee (FN-17) and split parts (FN-24) that go with a saved transaction. `payee` undefined = keep. */
async function saveExtras(tx: Tx, userId: string, id: string, v: z.output<typeof txInput>) {
  if (v.payee !== undefined) {
    const payeeId = v.payee ? await upsertPayee(tx, userId, v.payee, v.row.categoryId) : null
    await tx.update(transactions).set({ payeeId }).where(eq(transactions.id, id))
  }
  await tx.delete(transactionSplits).where(eq(transactionSplits.transactionId, id))
  if (v.splits.length) await tx.insert(transactionSplits).values(v.splits.map((p) => ({ userId, transactionId: id, ...p })))
}

/** FN-02/08. `clientId` makes an offline replay idempotent. */
export async function createTransaction(input: TransactionInput, clientId?: string): Promise<Result> {
  const { userId } = await requireUnlocked()
  const v = txInput.safeParse(input)
  if (!v.success) return firstIssue(v.error)
  const id = z.uuid().safeParse(clientId).data
  return withUser(userId, async (tx) => {
    const bad = await checkRefs(tx, v.data)
    if (bad) return { ok: false, error: bad }
    // split parts are saved inside `write`, so the alert measures the spending after them
    await withBudgetAlert(tx, userId, [{ ...v.data.row, splits: v.data.splits }], async () => {
      const [t] = await tx
        .insert(transactions)
        .values({ id, userId, ...v.data.row })
        .onConflictDoNothing()
        .returning({ id: transactions.id })
      // a replay of an already saved offline transaction inserts nothing
      if (t) await saveExtras(tx, userId, t.id, v.data)
    })
    refresh()
    return { ok: true }
  })
}

export async function updateTransaction(id: string, input: TransactionInput): Promise<Result> {
  const { userId } = await requireUnlocked()
  const v = txInput.safeParse(input)
  if (!v.success) return firstIssue(v.error)
  return withUser(userId, async (tx) => {
    const bad = await checkRefs(tx, v.data)
    if (bad) return { ok: false, error: bad }
    const t = await withRepaymentCheck(tx, [id], () =>
      withBudgetAlert(tx, userId, [{ ...v.data.row, splits: v.data.splits }], async () => {
        const [r] = await tx
          .update(transactions)
          .set(v.data.row)
          .where(and(eq(transactions.id, id), isNull(transactions.deletedAt)))
          .returning({ id: transactions.id })
        if (r) await saveExtras(tx, userId, r.id, v.data)
        return r
      }),
    )
    if (!t) return { ok: false, error: "Transaction not found" }
    refresh()
    return { ok: true }
  })
}

/** Soft delete, so the toast can undo it. */
export async function setTransactionDeleted(id: string, deleted: boolean): Promise<Result> {
  return bulkSetTransactionsDeleted([id], deleted)
}

const ids = z.array(z.uuid()).min(1, "Select at least one").max(500, "At most 500 at a time")

/** FN-25: delete or restore many at once (one Undo). */
export async function bulkSetTransactionsDeleted(list: string[], deleted: boolean): Promise<Result> {
  const { userId } = await requireUnlocked()
  const v = ids.safeParse(list)
  if (!v.success) return firstIssue(v.error)
  const done = await withUser(userId, (tx) =>
    withRepaymentCheck(tx, v.data, () =>
      tx
        .update(transactions)
        .set({ deletedAt: deleted ? new Date() : null })
        .where(and(inArray(transactions.id, v.data), deleted ? isNull(transactions.deletedAt) : isNotNull(transactions.deletedAt)))
        .returning({ id: transactions.id }),
    ),
  )
  if (!done.length) return { ok: false, error: "Transaction not found" }
  refresh()
  return { ok: true }
}

/** FN-25: move many to one category; only transactions of the category's kind, and not split ones, change. */
export async function bulkSetCategory(list: string[], categoryId: string): Promise<Result & { changed?: number }> {
  const { userId } = await requireUnlocked()
  const v = ids.safeParse(list)
  if (!v.success || !z.uuid().safeParse(categoryId).success) return { ok: false, error: "Select transactions and a category" }
  return withUser(userId, async (tx) => {
    const kind = await ownCategory(tx, categoryId)
    if (!kind) return { ok: false, error: "Category not found" }
    const where = and(
      inArray(transactions.id, v.data),
      eq(transactions.type, kind),
      isNull(transactions.deletedAt),
      sql`not exists (select 1 from transaction_splits s where s.transaction_id = "transactions"."id")`,
    )
    const rows = await tx.select({ type: transactions.type, occurredOn: transactions.occurredOn }).from(transactions).where(where)
    const done = await withBudgetAlert(tx, userId, rows.map((r) => ({ ...r, categoryId })), () =>
      tx.update(transactions).set({ categoryId }).where(where).returning({ id: transactions.id }),
    )
    refresh()
    return { ok: true, changed: done.length }
  })
}

/** FN-25: move many to one account. Transfers stay: they have two accounts, and one of them may be a goal's. */
export async function bulkSetAccount(list: string[], walletId: string): Promise<Result & { changed?: number }> {
  const { userId } = await requireUnlocked()
  const v = ids.safeParse(list)
  if (!v.success || !z.uuid().safeParse(walletId).success) return { ok: false, error: "Select transactions and an account" }
  return withUser(userId, async (tx) => {
    if (!(await ownWallet(tx, walletId))) return { ok: false, error: "Account not found" }
    const done = await tx
      .update(transactions)
      .set({ walletId })
      .where(and(inArray(transactions.id, v.data), ne(transactions.type, "transfer"), isNull(transactions.deletedAt)))
      .returning({ id: transactions.id })
    refresh()
    return { ok: true, changed: done.length }
  })
}

/** FN-25: move many to one date. */
export async function bulkSetDate(list: string[], occurredOn: string): Promise<Result & { changed?: number }> {
  const { userId } = await requireUnlocked()
  const v = ids.safeParse(list)
  if (!v.success || !z.iso.date().safeParse(occurredOn).success) return { ok: false, error: "Select transactions and a date" }
  return withUser(userId, async (tx) => {
    const where = and(inArray(transactions.id, v.data), isNull(transactions.deletedAt))
    const rows = await tx.select({ id: transactions.id, type: transactions.type, categoryId: transactions.categoryId }).from(transactions).where(where)
    const parts = await tx
      .select({ transactionId: transactionSplits.transactionId, categoryId: transactionSplits.categoryId })
      .from(transactionSplits)
      .where(inArray(transactionSplits.transactionId, v.data))
    const lines = rows.map((r) => ({ ...r, occurredOn, splits: parts.filter((p) => p.transactionId === r.id) }))
    const done = await withBudgetAlert(tx, userId, lines, () => tx.update(transactions).set({ occurredOn }).where(where).returning({ id: transactions.id }))
    refresh()
    return { ok: true, changed: done.length }
  })
}

const templateInput = z.object({
  name: z.string().trim().min(1, "Add a name").max(40, "At most 40 characters"),
  type: z.enum(["expense", "income", "transfer"]),
  amount: z.number().int().min(1).max(MAX).nullable(),
  walletId: z.uuid().nullable(),
  toWalletId: z.uuid().nullable(),
  categoryId: z.uuid().nullable(),
  payee: z.string().trim().max(80),
  note: z.string().trim().max(500),
})
export type TemplateInput = z.input<typeof templateInput>

/** FN-15: one-tap transactions, saved from the transaction sheet. */
export async function saveTemplate(input: TemplateInput): Promise<Result> {
  const { userId } = await requireUnlocked()
  const v = templateInput.safeParse(input)
  if (!v.success) return firstIssue(v.error)
  const { payee, ...t } = v.data
  return withUser(userId, async (tx) => {
    if ((t.walletId && !(await ownWallet(tx, t.walletId))) || (t.toWalletId && !(await ownWallet(tx, t.toWalletId)))) return { ok: false, error: "Account not found" }
    if (t.categoryId && (await ownCategory(tx, t.categoryId)) !== t.type) return { ok: false, error: "Category not found" }
    const payeeId = payee && t.type !== "transfer" ? await upsertPayee(tx, userId, payee, t.categoryId) : null
    const [r] = await tx.select({ p: sql<number>`coalesce(max(${transactionTemplates.position}), -1) + 1` }).from(transactionTemplates)
    await tx.insert(transactionTemplates).values({ userId, ...t, note: t.note || null, payeeId, position: Number(r.p) })
    refresh()
    return { ok: true }
  })
}

export async function deleteTemplate(id: string): Promise<Result> {
  const { userId } = await requireUnlocked()
  await withUser(userId, (tx) => tx.delete(transactionTemplates).where(eq(transactionTemplates.id, id)))
  refresh()
  return { ok: true }
}

/** FN-17: a new name; when another payee has it already, the two become one. */
export async function renamePayee(id: string, name: string): Promise<Result> {
  const { userId } = await requireUnlocked()
  const v = z.object({ id: z.uuid(), name: z.string().trim().min(1, "Add a name").max(80, "At most 80 characters") }).safeParse({ id, name })
  if (!v.success) return firstIssue(v.error)
  return withUser(userId, async (tx) => {
    const [other] = await tx.select({ id: payees.id }).from(payees).where(and(sql`lower(${payees.name}) = lower(${v.data.name})`, ne(payees.id, id)))
    if (other) {
      await tx.update(transactions).set({ payeeId: other.id }).where(eq(transactions.payeeId, id))
      await tx.update(transactionTemplates).set({ payeeId: other.id }).where(eq(transactionTemplates.payeeId, id))
      await tx.delete(payees).where(eq(payees.id, id))
    } else await tx.update(payees).set({ name: v.data.name }).where(eq(payees.id, id))
    refresh()
    return { ok: true }
  })
}

export async function deletePayee(id: string): Promise<Result> {
  const { userId } = await requireUnlocked()
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Payee not found" }
  await withUser(userId, (tx) => tx.delete(payees).where(eq(payees.id, id)))
  refresh()
  return { ok: true }
}

const categoryInput = z.object({
  name: z.string().trim().min(1, "Add a name").max(40, "At most 40 characters"),
  kind: z.enum(["expense", "income"]),
  icon: z.enum(CATEGORY_ICONS),
  tone: z.enum(["brand", "peach"]),
})
export type CategoryInput = z.input<typeof categoryInput>

/** FN-03. The kind of an existing category stays (its transactions depend on it). */
export async function saveCategory(id: string | null, input: CategoryInput): Promise<Result> {
  const { userId } = await requireUnlocked()
  const v = categoryInput.safeParse(input)
  if (!v.success) return firstIssue(v.error)
  try {
    await withUser(userId, (tx) =>
      id
        ? tx.update(categories).set({ name: v.data.name, icon: v.data.icon, tone: v.data.tone }).where(eq(categories.id, id))
        : tx.insert(categories).values({ userId, ...v.data }),
    )
  } catch (e) {
    if (isUnique(e)) return { ok: false, error: "A category with this name already exists" }
    throw e
  }
  refresh()
  return { ok: true }
}

/** A used category can only be archived; system categories stay. */
export async function deleteCategory(id: string): Promise<Result> {
  const { userId } = await requireUnlocked()
  return withUser(userId, async (tx) => {
    const [c] = await tx.select().from(categories).where(eq(categories.id, id))
    if (!c) return { ok: false, error: "Category not found" }
    if (c.isSystem) return { ok: false, error: "This category is built in" }
    if (await categoryInUse(tx, id)) return { ok: false, error: "This category is in use; archive it instead" }
    await tx.delete(categories).where(eq(categories.id, id))
    refresh()
    return { ok: true }
  })
}

export async function setCategoryArchived(id: string, archived: boolean): Promise<Result> {
  const { userId } = await requireUnlocked()
  await withUser(userId, (tx) =>
    tx
      .update(categories)
      .set({ archivedAt: archived ? new Date() : null })
      .where(and(eq(categories.id, id), eq(categories.isSystem, false))),
  )
  refresh()
  return { ok: true }
}

const month = z.iso.date().refine((m) => m.endsWith("-01"), "Pick a month")

/** FN-06: amount null or 0 removes the budget. */
export async function setBudget(categoryId: string, monthStart: string, amount: number | null): Promise<Result> {
  const { userId } = await requireUnlocked()
  const v = z
    .object({ categoryId: z.uuid(), month, amount: z.number().int().min(0).max(MAX).nullable() })
    .safeParse({ categoryId, month: monthStart, amount })
  if (!v.success) return firstIssue(v.error)
  return withUser(userId, async (tx) => {
    if ((await ownCategory(tx, categoryId)) !== "expense") return { ok: false, error: "Category not found" }
    const where = and(eq(budgets.categoryId, categoryId), eq(budgets.month, monthStart))
    if (!amount) await tx.delete(budgets).where(where)
    else
      await tx
        .insert(budgets)
        .values({ userId, categoryId, month: monthStart, amount })
        .onConflictDoUpdate({ target: [budgets.userId, budgets.categoryId, budgets.month], set: { amount } })
    refresh()
    return { ok: true }
  })
}

/** FN-06: copy last month's budgets; budgets already set this month are kept. */
export async function copyBudgets(monthStart: string): Promise<Result> {
  const { userId } = await requireUnlocked()
  const v = month.safeParse(monthStart)
  if (!v.success) return firstIssue(v.error)
  await withUser(userId, async (tx) => {
    const prev = await tx
      .select({ categoryId: budgets.categoryId, amount: budgets.amount })
      .from(budgets)
      .innerJoin(categories, eq(categories.id, budgets.categoryId))
      .where(and(eq(budgets.month, addMonths(monthStart, -1)), isNull(categories.archivedAt)))
    if (prev.length)
      await tx
        .insert(budgets)
        .values(prev.map((b) => ({ userId, month: monthStart, ...b })))
        .onConflictDoNothing()
  })
  refresh()
  return { ok: true }
}

// a longer header is not worth remembering: cut, it no longer matches and the columns are guessed again
const header = z.string().transform((s) => s.slice(0, 200))
const importInput = z.object({
  walletId: z.uuid("Pick an account"),
  expenseCategoryId: z.uuid("Pick a category for spending"),
  incomeCategoryId: z.uuid("Pick a category for income"),
  rows: z
    .array(
      z.object({
        occurredOn: z.iso.date(),
        amount: z.number().int().min(1).max(MAX),
        type: z.enum(["expense", "income"]),
        note: z.string().trim().max(500),
        categoryId: z.uuid().optional(),
        payeeId: z.uuid().optional(),
      }),
    )
    .min(1, "No rows to import")
    .max(2000, "At most 2,000 rows at a time"),
  format: z.object({ date: header, amount: header, note: header, type: header.nullable(), dateFormat: z.enum(DATE_FORMATS), positiveIsSpending: z.boolean() }).optional(),
})

/**
 * FN-12: transactions parsed from a bank statement CSV on the device. A row the account already has
 * (same date, type, amount and note) is skipped, so importing the same file twice adds nothing; equal rows are counted.
 */
export async function importStatement(input: z.input<typeof importInput>): Promise<Result & { added?: number; duplicates?: number }> {
  const { userId } = await requireUnlocked()
  const v = importInput.safeParse(input)
  if (!v.success) return firstIssue(v.error)
  return withUser(userId, async (tx) => {
    const r = await importRows(tx, userId, v.data)
    if ("error" in r) return { ok: false, error: r.error }
    refresh()
    return { ok: true, ...r }
  })
}

/** FN-12: the account's saved format, and what the preview guesses categories from. */
export async function statementHints(walletId: string): Promise<StatementHints | null> {
  const { userId } = await requireUnlocked()
  if (!z.uuid().safeParse(walletId).success) return null
  return withUser(userId, (tx) => importHints(tx, walletId))
}
