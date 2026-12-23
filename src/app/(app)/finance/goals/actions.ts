"use server"

import { and, eq, isNull } from "drizzle-orm"
import { refresh } from "@/lib/refresh"
import { z } from "zod"
import { withUser } from "@/db"
import { goals, transactions } from "@/db/schema"
import { goalAccountLocked } from "@/lib/finance"
import { ownWallet } from "@/lib/finance-db"
import { firstIssue } from "@/lib/result"
import { requireUnlocked } from "@/lib/session"

type Result = { ok: true } | { ok: false; error: string; field?: string }
const MAX = 1e15

const goalInput = z.object({
  name: z.string().trim().min(1, "Add a name").max(60, "At most 60 characters"),
  targetAmount: z.number().int().min(1, "Enter a target").max(MAX, "Amount is too large"),
  targetDate: z.union([z.iso.date(), z.literal("")]).transform((v) => v || null),
  walletId: z.uuid("Pick the account the savings sit in"),
  tone: z.enum(["brand", "peach"]),
})
export type GoalInput = z.input<typeof goalInput>

/** FN-22 */
export async function saveGoal(id: string | null, input: GoalInput): Promise<Result & { id?: string }> {
  const { userId } = await requireUnlocked()
  const v = goalInput.safeParse(input)
  if (!v.success) return firstIssue(v.error)
  return withUser(userId, async (tx) => {
    if (!(await ownWallet(tx, v.data.walletId))) return { ok: false, error: "Account not found", field: "walletId" }
    if (id) {
      const [old] = await tx.select({ walletId: goals.walletId }).from(goals).where(eq(goals.id, id)).for("update")
      const [moved] = await tx
        .select({ id: transactions.id })
        .from(transactions)
        .where(and(eq(transactions.goalId, id), isNull(transactions.deletedAt)))
        .limit(1)
      if (old && goalAccountLocked(old.walletId, v.data.walletId, !!moved))
        return { ok: false, error: "This goal already has savings in its account. Add a new goal for another account.", field: "walletId" }
    }
    const [g] = id
      ? await tx.update(goals).set(v.data).where(eq(goals.id, id)).returning({ id: goals.id })
      : await tx.insert(goals).values({ userId, ...v.data }).returning({ id: goals.id })
    if (!g) return { ok: false, error: "Goal not found" }
    refresh()
    return { ok: true, id: g.id }
  })
}

/** Archived goals keep their history; their transactions stay. */
export async function setGoalArchived(id: string, archived: boolean): Promise<Result> {
  const { userId } = await requireUnlocked()
  await withUser(userId, (tx) => tx.update(goals).set({ archivedAt: archived ? new Date() : null }).where(eq(goals.id, id)))
  refresh()
  return { ok: true }
}

const moveInput = z.object({
  amount: z.number().int().min(1, "Enter an amount").max(MAX, "Amount is too large"),
  walletId: z.uuid("Pick an account"),
  occurredOn: z.iso.date("Pick a date"),
  withdraw: z.boolean(),
})

/** FN-22: adding to a goal is a transfer into its account (taking out, a transfer back), tagged with the goal. */
export async function moveGoalMoney(goalId: string, input: z.input<typeof moveInput>): Promise<Result> {
  const { userId } = await requireUnlocked()
  const v = moveInput.safeParse(input)
  if (!v.success) return firstIssue(v.error)
  return withUser(userId, async (tx) => {
    const [g] = await tx.select().from(goals).where(and(eq(goals.id, goalId), isNull(goals.archivedAt)))
    if (!g?.walletId) return { ok: false, error: "Goal not found" }
    if (!(await ownWallet(tx, v.data.walletId))) return { ok: false, error: "Account not found", field: "walletId" }
    if (v.data.walletId === g.walletId) return { ok: false, error: "Pick another account than the goal's own", field: "walletId" }
    const [from, to] = v.data.withdraw ? [g.walletId, v.data.walletId] : [v.data.walletId, g.walletId]
    await tx.insert(transactions).values({
      userId,
      type: "transfer",
      amount: v.data.amount,
      walletId: from,
      toWalletId: to,
      occurredOn: v.data.occurredOn,
      note: `${v.data.withdraw ? "From" : "To"} goal: ${g.name}`,
      goalId,
    })
    refresh()
    return { ok: true }
  })
}
