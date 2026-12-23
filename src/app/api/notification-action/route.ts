import { and, eq, isNotNull } from "drizzle-orm"
import { withUser } from "@/db"
import { notifications, subscriptions, userSettings } from "@/db/schema"
import { todayIn } from "@/lib/dates"
import { remindsAbout } from "@/lib/notify"
import { readActionRef } from "@/lib/notify-action"
import { markActive } from "@/lib/send-gate"
import { openDates, settleCharge } from "@/lib/subscriptions-db"
import { markTaskDone } from "@/lib/todo-db"

const WEEK = 7 * 86_400_000
const SNOOZE = 60 * 60_000

/**
 * AC-22: a button on a push notification (from the service worker, no session).
 * The signed ref proves which notification; only Done / Snooze 1h (tasks) and Skip (bills) run here.
 */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { ref?: unknown; action?: unknown }
  const ref = readActionRef(body.ref)
  if (!ref || !["done", "snooze", "skip"].includes(String(body.action))) return Response.json({ ok: false }, { status: 400 })
  const action = String(body.action)
  const r = await withUser(ref.userId, async (tx) => {
    const [n] = await tx
      .select()
      .from(notifications)
      .where(and(eq(notifications.id, ref.notificationId), isNotNull(notifications.sentAt)))
    if (!n?.sourceId || Date.now() - n.sentAt!.getTime() > WEEK) return { ok: false as const, status: 410 }
    const [s] = await tx.select({ tz: userSettings.timezone }).from(userSettings).where(eq(userSettings.userId, ref.userId))
    const tz = s?.tz ?? "Asia/Jakarta"
    let done: { ok: boolean } = { ok: false }
    if (n.sourceType === "tasks" && action === "done") done = await markTaskDone(tx, ref.userId, tz, n.sourceId, true)
    if (n.sourceType === "tasks" && action === "snooze") {
      await tx
        .insert(notifications)
        .values({ userId: ref.userId, type: n.type, sourceType: n.sourceType, sourceId: n.sourceId, title: n.title, body: n.body, scheduledFor: new Date(Date.now() + SNOOZE) })
        .onConflictDoNothing()
      done = { ok: true }
    }
    if (n.sourceType === "subscriptions" && action === "skip") {
      const [sub] = await tx.select().from(subscriptions).where(eq(subscriptions.id, n.sourceId))
      const about = { day: todayIn(tz, n.scheduledFor), body: n.body }
      const due = sub && (await openDates(tx, sub)).find((d) => remindsAbout(about, d, sub.reminderDaysBefore))
      if (due) done = await settleCharge(tx, ref.userId, tz, sub.id, due, false)
    }
    if (done.ok) await tx.update(notifications).set({ readAt: new Date() }).where(eq(notifications.id, n.id))
    return { ok: done.ok, status: done.ok ? 200 : 409 }
  })
  if (r.ok) await markActive() // committed above; a snooze queues a new reminder
  return Response.json({ ok: r.ok }, { status: r.status })
}
