"use server"

import { and, eq, isNull, sql } from "drizzle-orm"
import { refresh } from "@/lib/refresh"
import { z } from "zod"
import { type Tx, withUser } from "@/db"
import { categories, debts, notifications, transactions } from "@/db/schema"
import { ownWallet, unsentDebtReminders, withBudgetAlert, withDebtSettlement } from "@/lib/finance-db"
import { firstIssue } from "@/lib/result"
import { requireUnlocked } from "@/lib/session"

type Result = { ok: true } | { ok: false; error: string; field?: string }
const MAX = 1e15

const debtInput = z.object({
  direction: z.enum(["i_owe", "owed_to_me"]),
  person: z.string().trim().min(1, "Who is it with?").max(60, "At most 60 characters"),
  amount: z.number().int().min(1, "Enter an amount").max(MAX, "Amount is too large"),
  dueDate: z.union([z.iso.date(), z.literal("")]).transform((v) => v || null),
  note: z.string().trim().max(500).transform((v) => v || null),
})
export type DebtInput = z.input<typeof debtInput>

/** FN-23 */
export async function saveDebt(id: string | null, input: DebtInput): Promise<Result & { id?: string }> {
  const { userId } = await requireUnlocked()
  const v = debtInput.safeParse(input)
  if (!v.success) return firstIssue(v.error)
  const [d] = await withUser(userId, async (tx) => {
    if (!id) return tx.insert(debts).values({ userId, ...v.data }).returning({ id: debts.id })
    await tx.delete(notifications).where(unsentDebtReminders(id)) // the reminder job queues it again for the new date
    return withDebtSettlement(tx, [id], () => tx.update(debts).set(v.data).where(eq(debts.id, id)).returning({ id: debts.id }))
  })
  if (!d) return { ok: false, error: "Debt not found" }
  refresh()
  return { ok: true, id: d.id }
}

export async function setDebtSettled(id: string, settled: boolean): Promise<Result> {
  const { userId } = await requireUnlocked()
  await withUser(userId, async (tx) => {
    await tx.update(debts).set({ settledAt: settled ? new Date() : null }).where(eq(debts.id, id))
    if (settled) await tx.delete(notifications).where(unsentDebtReminders(id))
  })
  refresh()
  return { ok: true }
}

/** Repayments stay as transactions in Finance (their debt link is cleared). */
export async function deleteDebt(id: string): Promise<Result> {
  const { userId } = await requireUnlocked()
  await withUser(userId, async (tx) => {
    await tx.delete(notifications).where(unsentDebtReminders(id))
    await tx.delete(debts).where(eq(debts.id, id))
  })
  refresh()
  return { ok: true }
}

/** The "Debts" category of a kind, created the first time it is needed. */
async function debtCategory(tx: Tx, userId: string, kind: "income" | "expense") {
  const find = () =>
    tx
      .select({ id: categories.id })
      .from(categories)
      .where(and(eq(categories.kind, kind), sql`lower(${categories.name}) = 'debts'`))
  const [c] = await find()
  if (c) return c.id
  await tx.insert(categories).values({ userId, name: "Debts", kind, icon: "banknote", tone: "peach" }).onConflictDoNothing()
  return (await find())[0].id
}

const payInput = z.object({
  amount: z.number().int().min(1, "Enter an amount").max(MAX, "Amount is too large"),
  walletId: z.uuid("Pick an account"),
  occurredOn: z.iso.date("Pick a date"),
})

/** FN-23: a repayment is an expense (I owe) or income (owed to me) tagged with the debt; fully repaid settles it. */
export async function recordRepayment(debtId: string, input: z.input<typeof payInput>): Promise<Result> {
  const { userId } = await requireUnlocked()
  const v = payInput.safeParse(input)
  if (!v.success) return firstIssue(v.error)
  return withUser(userId, async (tx) => {
    const [d] = await tx.select().from(debts).where(and(eq(debts.id, debtId), isNull(debts.settledAt)))
    if (!d) return { ok: false, error: "Debt not found" }
    if (!(await ownWallet(tx, v.data.walletId))) return { ok: false, error: "Account not found", field: "walletId" }
    const type = d.direction === "i_owe" ? ("expense" as const) : ("income" as const)
    const categoryId = await debtCategory(tx, userId, type)
    const row = {
      userId,
      type,
      amount: v.data.amount,
      walletId: v.data.walletId,
      categoryId,
      occurredOn: v.data.occurredOn,
      note: d.direction === "i_owe" ? `Paid back ${d.person}` : `${d.person} paid back`,
      debtId,
    }
    await withDebtSettlement(tx, [debtId], () => withBudgetAlert(tx, userId, [row], () => tx.insert(transactions).values(row)))
    refresh()
    return { ok: true }
  })
}
