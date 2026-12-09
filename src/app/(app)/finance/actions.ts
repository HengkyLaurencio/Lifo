"use server"

import { and, eq, isNotNull, isNull, sql } from "drizzle-orm"
import { refresh } from "next/cache"
import { z } from "zod"
import { type Tx, withUser } from "@/db"
import { budgets, categories, notifications, transactions, wallets } from "@/db/schema"
import { addMonths, CATEGORY_ICONS, crossedThreshold, formatMonth, monthEnd, monthOf, WALLET_TYPES } from "@/lib/finance"
import { requireUnlocked } from "@/lib/session"

type Result = { ok: true } | { ok: false; error: string }

const MAX = 1e15
const firstIssue = (e: z.ZodError) => ({ ok: false as const, error: e.issues[0].message })
const isUnique = (e: unknown) => (e as { cause?: { code?: string }; code?: string })?.cause?.code === "23505" || (e as { code?: string })?.code === "23505"

// RLS hides other users' rows, but FK checks do not: check ownership with an RLS select first.
async function ownWallet(tx: Tx, id: string) {
  const [w] = await tx.select({ id: wallets.id }).from(wallets).where(eq(wallets.id, id))
  return !!w
}
async function ownCategory(tx: Tx, id: string) {
  const [c] = await tx.select({ kind: categories.kind }).from(categories).where(eq(categories.id, id))
  return c?.kind
}

const walletInput = z.object({
  name: z.string().trim().min(1, "Add a name").max(50, "At most 50 characters"),
  type: z.enum(WALLET_TYPES),
  openingBalance: z.number().int("Whole rupiah only").min(-MAX).max(MAX),
})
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
    // FN-09: one photo as a data URL (resized on the device); null removes it, absent keeps it
    receipt: z
      .string()
      .max(RECEIPT_MAX, "The photo is too large")
      .regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/, "Pick a photo")
      .nullable()
      .optional(),
  })
  .refine((v) => v.type !== "transfer" || (v.toWalletId && v.toWalletId !== v.walletId), "Pick a different account to transfer to")
  .refine((v) => v.type === "transfer" || v.categoryId, "Pick a category")
  .transform(({ receipt, ...v }) => ({
    ...(v.type === "transfer" ? { ...v, categoryId: null, note: v.note || null } : { ...v, toWalletId: null, note: v.note || null }),
    ...(receipt === undefined ? {} : { receiptUrl: receipt }),
  }))
export type TransactionInput = z.input<typeof txInput>

async function checkRefs(tx: Tx, v: z.output<typeof txInput>) {
  if (!(await ownWallet(tx, v.walletId)) || (v.toWalletId && !(await ownWallet(tx, v.toWalletId)))) return "Account not found"
  if (v.categoryId && (await ownCategory(tx, v.categoryId)) !== v.type) return "Category not found"
}

async function spentIn(tx: Tx, categoryId: string, month: string) {
  const [r] = await tx
    .select({ n: sql<number>`coalesce(sum(${transactions.amount}), 0)`.mapWith(Number) })
    .from(transactions)
    .where(
      and(
        eq(transactions.type, "expense"),
        eq(transactions.categoryId, categoryId),
        isNull(transactions.deletedAt),
        sql`${transactions.occurredOn} between ${month} and ${monthEnd(month)}`,
      ),
    )
  return r.n
}

/** FN-11: run `write`; if it pushed an expense category past 80 % or 100 % of its budget, notify once. */
async function withBudgetAlert<T>(tx: Tx, userId: string, v: { type: string; categoryId: string | null; occurredOn: string }, write: () => Promise<T>) {
  if (v.type !== "expense" || !v.categoryId) return write()
  const month = monthOf(v.occurredOn)
  const [b] = await tx
    .select({ id: budgets.id, amount: budgets.amount, name: categories.name })
    .from(budgets)
    .innerJoin(categories, eq(categories.id, budgets.categoryId))
    .where(and(eq(budgets.categoryId, v.categoryId), eq(budgets.month, month)))
  if (!b) return write()
  const before = await spentIn(tx, v.categoryId, month)
  const result = await write()
  const t = crossedThreshold(before, await spentIn(tx, v.categoryId, month), b.amount)
  if (t)
    await tx
      .insert(notifications)
      .values({
        userId,
        type: "budget",
        sourceType: "budgets",
        sourceId: b.id,
        title: `${b.name} budget`,
        body: t === 100 ? `${b.name} has used all of its ${formatMonth(month)} budget` : `${b.name} has used 80% of its ${formatMonth(month)} budget`,
        scheduledFor: new Date(),
      })
      .onConflictDoNothing()
  return result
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
    await withBudgetAlert(tx, userId, v.data, () =>
      tx
        .insert(transactions)
        .values({ id, userId, ...v.data })
        .onConflictDoNothing(),
    )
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
    const [t] = await withBudgetAlert(tx, userId, v.data, () =>
      tx
        .update(transactions)
        .set(v.data)
        .where(and(eq(transactions.id, id), isNull(transactions.deletedAt)))
        .returning({ id: transactions.id }),
    )
    if (!t) return { ok: false, error: "Transaction not found" }
    refresh()
    return { ok: true }
  })
}

/** Soft delete, so the toast can undo it. */
export async function setTransactionDeleted(id: string, deleted: boolean): Promise<Result> {
  const { userId } = await requireUnlocked()
  const [t] = await withUser(userId, (tx) =>
    tx
      .update(transactions)
      .set({ deletedAt: deleted ? new Date() : null })
      .where(and(eq(transactions.id, id), deleted ? isNull(transactions.deletedAt) : isNotNull(transactions.deletedAt)))
      .returning({ id: transactions.id }),
  )
  if (!t) return { ok: false, error: "Transaction not found" }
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
    const [used] = await tx
      .select({ id: transactions.id })
      .from(transactions)
      .where(eq(transactions.categoryId, id))
      .union(tx.select({ id: budgets.id }).from(budgets).where(eq(budgets.categoryId, id)))
      .limit(1)
    if (used) return { ok: false, error: "This category is in use; archive it instead" }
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
