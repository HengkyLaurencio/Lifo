"use server"

import { and, eq, gte, inArray, isNull } from "drizzle-orm"
import { refresh } from "@/lib/refresh"
import { z } from "zod"
import { withUser } from "@/db"
import { categories, notifications, subscriptionCharges, subscriptions, transactions, wallets } from "@/db/schema"
import { todayIn } from "@/lib/dates"
import { requireUnlocked } from "@/lib/session"
import { getSettings } from "@/lib/settings"
import { anchorDay, CYCLE_UNITS, nextBillingDate } from "@/lib/subscriptions"
import { firstIssue } from "@/lib/result"
import { dropMovedCharge, resumeFrom, settleCharge, syncReminders } from "@/lib/subscriptions-db"

type Result = { ok: true } | { ok: false; error: string; field?: string }

async function context() {
  const { userId } = await requireUnlocked()
  const { timezone } = await getSettings(userId)
  return { userId, tz: timezone }
}


const subInput = z
  .object({
  kind: z.enum(["expense", "income", "transfer"]),
  name: z.string().trim().min(1, "Add a name").max(80, "At most 80 characters"),
  amount: z.number().int("Whole rupiah only").min(1, "Enter an amount").max(1e15, "Amount is too large"),
  cycleUnit: z.enum(CYCLE_UNITS),
  cycleCount: z.number().int().min(1, "At least every 1").max(52, "At most every 52"),
  nextBillingDate: z.iso.date("Pick the next billing date"),
  walletId: z.uuid("Pick the account"),
  toWalletId: z.uuid().nullable(),
  categoryId: z.uuid("Pick a category").nullable(),
  reminderDaysBefore: z.number().int().min(0).max(30),
  tone: z.enum(["brand", "peach"]),
  trialEndsOn: z.union([z.iso.date(), z.literal("")]).transform((v) => v || null),
})
  .refine((v) => v.kind !== "transfer" || (v.toWalletId && v.toWalletId !== v.walletId), { message: "Pick another account to move money to", path: ["toWalletId"] })
  .refine((v) => v.kind === "transfer" || v.categoryId, { message: "Pick a category", path: ["categoryId"] })
export type SubscriptionInput = z.input<typeof subInput>

/** SB-01 */
export async function saveSubscription(id: string | null, input: SubscriptionInput): Promise<Result & { id?: string }> {
  const { userId, tz } = await context()
  const v = subInput.safeParse(input)
  if (!v.success) return firstIssue(v.error)
  return withUser(userId, async (tx) => {
    // RLS hides other users' rows; FK checks alone would not
    const { kind } = v.data
    const own = await tx
      .select({ id: wallets.id })
      .from(wallets)
      .where(inArray(wallets.id, [v.data.walletId, ...(v.data.toWalletId ? [v.data.toWalletId] : [])]))
    if (own.length !== (kind === "transfer" ? 2 : 1)) return { ok: false, error: "Account not found", field: "walletId" }
    if (kind !== "transfer") {
      const [c] = await tx.select({ kind: categories.kind }).from(categories).where(eq(categories.id, v.data.categoryId!))
      if (c?.kind !== kind) return { ok: false, error: "Category not found", field: "categoryId" }
    }
    const [old] = id
      ? await tx.select({ date: subscriptions.nextBillingDate, day: subscriptions.billingAnchorDay }).from(subscriptions).where(eq(subscriptions.id, id)).for("update")
      : []
    const row = {
      ...v.data,
      toWalletId: kind === "transfer" ? v.data.toWalletId : null,
      categoryId: kind === "transfer" ? null : v.data.categoryId,
      initial: v.data.name.trim()[0].toUpperCase(),
      billingAnchorDay: anchorDay(v.data.nextBillingDate, old),
    }
    const [s] = id
      ? await tx.update(subscriptions).set(row).where(eq(subscriptions.id, id)).returning()
      : await tx.insert(subscriptions).values({ userId, ...row }).returning()
    if (!s) return { ok: false, error: "Subscription not found" }
    if (old) await dropMovedCharge(tx, s, old.date)
    // SB-09: a new price applies from the next bill on; resolved bills keep what was charged
    await tx
      .update(subscriptionCharges)
      .set({ amount: s.amount })
      .where(and(eq(subscriptionCharges.subscriptionId, s.id), eq(subscriptionCharges.status, "pending"), gte(subscriptionCharges.dueDate, s.nextBillingDate)))
    await syncReminders(tx, s, tz)
    refresh()
    return { ok: true, id: s.id }
  })
}

/** SB-05: "Paid" creates one transaction; the date moves forward one cycle from the billing date. "Skip" moves it without one. */
export async function resolveCharge(id: string, dueDate: string, paid: boolean): Promise<Result & { chargeId?: string }> {
  const { userId, tz } = await context()
  if (!z.iso.date().safeParse(dueDate).success) return { ok: false, error: "Bill not found" }
  const r = await withUser(userId, (tx) => settleCharge(tx, userId, tz, id, dueDate, paid))
  refresh()
  return r
}

/** Undo from the toast: removes the transaction and puts the bill back. */
export async function undoCharge(chargeId: string): Promise<Result> {
  const { userId, tz } = await context()
  return withUser(userId, async (tx) => {
    const [c] = await tx.select().from(subscriptionCharges).where(eq(subscriptionCharges.id, chargeId))
    if (!c) return { ok: false, error: "Bill not found" }
    if (c.transactionId) await tx.delete(transactions).where(eq(transactions.id, c.transactionId)) // trigger → pending
    const [s] = await tx.select().from(subscriptions).where(eq(subscriptions.id, c.subscriptionId))
    // a bill that passed stays unpaid; one paid on time or early becomes the next bill again
    if (s && c.dueDate >= todayIn(tz) && s.nextBillingDate === nextBillingDate(c.dueDate, s.cycleUnit, s.cycleCount, s.billingAnchorDay)) {
      await tx.delete(subscriptionCharges).where(eq(subscriptionCharges.id, c.id))
      const [back] = await tx.update(subscriptions).set({ nextBillingDate: c.dueDate }).where(eq(subscriptions.id, s.id)).returning()
      await syncReminders(tx, back, tz)
    } else {
      await tx.update(subscriptionCharges).set({ status: "pending", resolvedAt: null }).where(eq(subscriptionCharges.id, c.id))
    }
    refresh()
    return { ok: true }
  })
}

/** SB-06: pause/resume, or cancel with an end date (stops right away; the date is kept as a record). */
export async function setSubscriptionStatus(id: string, status: "active" | "paused" | "cancelled", endedOn?: string): Promise<Result> {
  const { userId, tz } = await context()
  if (endedOn && !z.iso.date().safeParse(endedOn).success) return { ok: false, error: "Pick an end date" }
  return withUser(userId, async (tx) => {
    const [old] = await tx.select({ status: subscriptions.status }).from(subscriptions).where(eq(subscriptions.id, id)).for("update")
    const [s] = await tx
      .update(subscriptions)
      .set({ status, endedOn: status === "cancelled" ? (endedOn ?? todayIn(tz)) : null })
      .where(eq(subscriptions.id, id))
      .returning()
    if (!s) return { ok: false, error: "Subscription not found" }
    if (status === "active" && old.status !== "active") await resumeFrom(tx, s, todayIn(tz), tz)
    else await syncReminders(tx, s, tz)
    refresh()
    return { ok: true }
  })
}

/** Its bills go with it; transactions already logged stay in Finance. */
export async function deleteSubscription(id: string): Promise<Result> {
  const { userId } = await context()
  await withUser(userId, async (tx) => {
    await tx
      .delete(notifications)
      .where(and(eq(notifications.sourceType, "subscriptions"), eq(notifications.sourceId, id), isNull(notifications.sentAt)))
    await tx.delete(subscriptions).where(eq(subscriptions.id, id))
  })
  refresh()
  return { ok: true }
}
