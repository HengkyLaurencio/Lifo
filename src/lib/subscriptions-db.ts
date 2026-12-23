import "server-only"
import { and, asc, eq, isNull } from "drizzle-orm"
import type { Tx } from "@/db"
import { notifications, subscriptionCharges, subscriptions, transactions } from "@/db/schema"
import { addDays, formatDue, todayIn, zonedToUtc } from "./dates"
import { formatIDR } from "./finance"
import { withBudgetAlert } from "./finance-db"
import { canConfirm, nextBillingDate, reminderDates } from "./subscriptions"

type Sub = typeof subscriptions.$inferSelect

/** The bill waiting for Paid/Skip: an older pending charge (its transaction was deleted) or the next billing date. */
export async function openDue(tx: Tx, s: Sub) {
  const [c] = await tx
    .select({ dueDate: subscriptionCharges.dueDate })
    .from(subscriptionCharges)
    .where(and(eq(subscriptionCharges.subscriptionId, s.id), eq(subscriptionCharges.status, "pending")))
    .orderBy(asc(subscriptionCharges.dueDate))
    .limit(1)
  return c && c.dueDate < s.nextBillingDate ? c.dueDate : s.nextBillingDate
}

/** The bill moved from `oldDate`: its unpaid charge there would stay on Today. Older unpaid charges are real and stay. */
export function dropMovedCharge(tx: Tx, s: Sub, oldDate: string) {
  if (oldDate === s.nextBillingDate) return
  return tx
    .delete(subscriptionCharges)
    .where(and(eq(subscriptionCharges.subscriptionId, s.id), eq(subscriptionCharges.status, "pending"), eq(subscriptionCharges.dueDate, oldDate)))
}

/** SB-04: 8:00 AM x days before and on the day, for active subscriptions only. Rebuilt on every change. */
export async function syncReminders(tx: Tx, s: Sub, tz: string) {
  await tx
    .delete(notifications)
    .where(and(eq(notifications.sourceType, "subscriptions"), eq(notifications.sourceId, s.id), isNull(notifications.sentAt)))
  if (s.status !== "active") return
  // SB-08: x days before (at least 1) the free trial turns into a paid plan, at 8:00 AM
  if (s.trialEndsOn) {
    const day = addDays(s.trialEndsOn, -Math.max(1, s.reminderDaysBefore))
    const at = zonedToUtc(day, "08:00", tz)
    const when = formatDue(s.trialEndsOn, null, day)
    if (at.getTime() > Date.now())
      await tx
        .insert(notifications)
        .values({
          userId: s.userId,
          type: "subscription",
          sourceType: "subscriptions",
          sourceId: s.id,
          title: s.name,
          body: `Your ${s.name} free trial ends ${when === "Tomorrow" ? "tomorrow" : `on ${when}`}`,
          scheduledFor: at,
        })
        .onConflictDoNothing()
  }
  const due = s.nextBillingDate
  const rows = reminderDates(due, s.reminderDaysBefore)
    .map((d) => ({ d, at: zonedToUtc(d, "08:00", tz) }))
    .filter(({ at }) => at.getTime() > Date.now())
    .map(({ d, at }) => {
      const when = formatDue(due, null, d)
      return {
        userId: s.userId,
        type: "subscription" as const,
        sourceType: "subscriptions",
        sourceId: s.id,
        title: s.name,
        body: `${s.name} ${formatIDR(s.amount)} ${VERB[s.kind]} ${/^(Today|Tomorrow)$/.test(when) ? when.toLowerCase() : `on ${when}`}`,
        scheduledFor: at,
      }
    })
  if (rows.length) await tx.insert(notifications).values(rows).onConflictDoNothing()
}

const VERB = { expense: "is billed", income: "is due to arrive", transfer: "is due to move" } as const

/** SB-05 core, shared by the Bills action and push actions (AC-22): "Paid" creates one transaction; the date moves forward one cycle from the billing date. "Skip" moves it without one. */
export async function settleCharge(
  tx: Tx,
  userId: string,
  tz: string,
  id: string,
  dueDate: string,
  paid: boolean,
): Promise<{ ok: true; chargeId: string } | { ok: false; error: string }> {
  const today = todayIn(tz)
  {
    const [s] = await tx.select().from(subscriptions).where(eq(subscriptions.id, id)).for("update")
    if (!s || s.status !== "active") return { ok: false, error: "Subscription not found" }
    if (dueDate !== (await openDue(tx, s)) || !canConfirm(dueDate, today)) return { ok: false, error: "This bill isn't due yet" }
    const [existing] = await tx
      .select()
      .from(subscriptionCharges)
      .where(and(eq(subscriptionCharges.subscriptionId, s.id), eq(subscriptionCharges.dueDate, dueDate)))
    const amount = existing?.amount ?? s.amount
    let transactionId: string | null = null
    if (paid) {
      if (!s.walletId) return { ok: false, error: "Pick the paying account first" }
      const row = {
        userId,
        walletId: s.walletId,
        type: s.kind,
        amount,
        categoryId: s.kind === "transfer" ? null : s.categoryId,
        toWalletId: s.kind === "transfer" ? s.toWalletId : null,
        occurredOn: dueDate < today ? dueDate : today, // paid early → today
        note: s.name,
      }
      const [t] = await withBudgetAlert(tx, userId, [row], () => tx.insert(transactions).values(row).returning({ id: transactions.id }))
      transactionId = t.id
    }
    const change = { status: paid ? ("paid" as const) : ("skipped" as const), transactionId, resolvedAt: new Date() }
    const [charge] = await tx
      .insert(subscriptionCharges)
      .values({ userId, subscriptionId: s.id, dueDate, amount, ...change })
      .onConflictDoUpdate({ target: [subscriptionCharges.subscriptionId, subscriptionCharges.dueDate], set: change })
      .returning({ id: subscriptionCharges.id })
    let next = s
    if (dueDate === s.nextBillingDate) {
      ;[next] = await tx
        .update(subscriptions)
        .set({ nextBillingDate: nextBillingDate(dueDate, s.cycleUnit, s.cycleCount, s.billingAnchorDay) })
        .where(eq(subscriptions.id, s.id))
        .returning()
    }
    await syncReminders(tx, next, tz)
    return { ok: true, chargeId: charge.id }
  }
}

