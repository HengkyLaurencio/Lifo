import { timingSafeEqual } from "node:crypto"
import { and, asc, eq, getTableColumns, gte, inArray, isNotNull, isNull, lt, lte, or, sql } from "drizzle-orm"
import { sendNotification, type WebPushError } from "web-push"
import { db, type Tx, withUser } from "@/db"
import {
  aiActions,
  budgets,
  debts,
  eventReminders,
  events,
  googleConnections,
  links,
  notes,
  notifications,
  pushDevices,
  sessions,
  subscriptionCharges,
  subscriptions,
  tasks,
  transactions,
  usageEvents,
  users,
  userSettings,
} from "@/db/schema"
import { LINK_KINDS, type LinkKind } from "@/db/schema/links"
import { weekOf } from "./agenda"
import { syncEventReminders } from "./agenda-db"
import { addDays, daysBetween, formatDue, timeIn, todayIn, zonedToUtc } from "./dates"
import { formatIDR, nextDayOfMonth } from "./finance"
import { debtPaid, walletsWithBalance } from "./finance-db"
import { logError, purgeErrors } from "./error-log"
import { disconnectGoogle } from "./google-connect"
import { syncedCalendars, syncGoogleCalendar } from "./google-sync"
import { watch } from "./google-watch"
import { syncAllHabitReminders } from "./habits-db"
import { actionRef, pushActions } from "./notify-action"
import { reviewWeek } from "./review"
import { addDueCharges } from "./subscriptions-db"
import { recordUsage } from "./usage"
import { heldUntil, inQuietHours, notificationHref, quietEndsAt, reminderAt, stripMoney, summaryText } from "./notify"

const DAY = 86_400_000
/** A reminder this late is only kept in the notification center, not pushed. */
const STALE_MS = 60 * 60_000

/** Jobs are called by Vercel Cron / cron-job.org with `Authorization: Bearer $CRON_SECRET`. */
export function authorized(req: Request) {
  const secret = process.env.CRON_SECRET
  const got = req.headers.get("authorization") ?? ""
  const want = `Bearer ${secret}`
  return !!secret && got.length === want.length && timingSafeEqual(Buffer.from(got), Buffer.from(want))
}

// shortcut: one pass over every user, fine for a personal app; batch by pending index when there are thousands
// `only` limits a run to some users (tests)
const activeUsers = (only?: string[]) =>
  db
    .select({ id: users.id })
    .from(users)
    .where(and(isNull(users.deletedAt), only ? inArray(users.id, only) : undefined))

async function settingsOf(tx: Parameters<Parameters<typeof withUser>[1]>[0], userId: string) {
  const [s] = await tx.select().from(userSettings).where(eq(userSettings.userId, userId))
  return s
}

/** Pushed with high urgency so phones in battery saver still deliver them on time. */
const URGENT = new Set(["event", "task"])
/** A push that failed on every device for a temporary reason (429, 5xx, network) is tried again, up to this many times. */
const MAX_ATTEMPTS = 3
const transient = (code: number | undefined) => code === undefined || code === 429 || code >= 500

/** The next daily summary time, so the send gate wakes up for it (queueSummary runs inside this job). */
function nextSummaryAt(s: typeof userSettings.$inferSelect, now: Date) {
  if (s.notifyPrefs.summary === false) return Infinity
  const time = s.dailySummaryTime.slice(0, 5)
  const today = todayIn(s.timezone, now)
  const at = zonedToUtc(today, time, s.timezone)
  return (now < at ? at : zonedToUtc(addDays(today, 1), time, s.timezone)).getTime()
}

/**
 * Every minute: push due notifications (AC-10 types + quiet hours, AC-11). `nextDue` (ms) is when
 * something is due next, for the send gate; undefined = nothing scheduled.
 */
export async function runSend(now = new Date(), only?: string[]) {
  const vapid = {
    subject: process.env.VAPID_SUBJECT ?? "",
    publicKey: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "",
    privateKey: process.env.VAPID_PRIVATE_KEY ?? "",
  }
  let pushed = 0
  let nextDue = Infinity
  for (const u of await activeUsers(only)) {
    const batch = await withUser(u.id, async (tx) => {
      const s = await settingsOf(tx, u.id)
      if (!s) return null
      await queueSummary(tx, u.id, s, now)
      const quiet = inQuietHours(timeIn(s.timezone, now), s.quietStart, s.quietEnd)
      const due = await tx
        .select()
        .from(notifications)
        .where(and(isNull(notifications.sentAt), lte(notifications.scheduledFor, now)))
        .orderBy(asc(notifications.scheduledFor))
        .limit(50)

      // types turned off are never sent (and never shown)
      const off = due.filter((n) => s.notifyPrefs[n.type] === false).map((n) => n.id)
      if (off.length) await tx.delete(notifications).where(inArray(notifications.id, off))
      let ready = due.filter((n) => s.notifyPrefs[n.type] !== false)

      if (quiet && ready.length) {
        // wait for the end of quiet hours, except reminders for events that start before then
        const end = quietEndsAt(now, s.timezone, s.quietStart, s.quietEnd).getTime()
        const ids = ready.filter((n) => n.type === "event" && n.sourceId).map((n) => n.sourceId!)
        const mins = ids.length
          ? await tx.select({ eventId: eventReminders.eventId, m: eventReminders.minutesBefore }).from(eventReminders).where(inArray(eventReminders.eventId, ids))
          : []
        ready = ready.filter(
          (n) => n.type === "event" && mins.some((r) => r.eventId === n.sourceId && n.scheduledFor.getTime() + r.m * 60_000 < end),
        )
      }

      // claim before pushing so overlapping runs never send twice
      const claimed = ready.length
        ? await tx
            .update(notifications)
            .set({ sentAt: now })
            .where(and(inArray(notifications.id, ready.map((n) => n.id)), isNull(notifications.sentAt)))
            .returning()
        : []
      const fresh = claimed.filter((n) => now.getTime() - heldUntil(n.scheduledFor, s.timezone, s.quietStart, s.quietEnd).getTime() < STALE_MS)
      const devices = fresh.length ? await tx.select().from(pushDevices) : []
      // AC-22: "Open notes" on an event reminder goes to the event's first note
      const eventIds = fresh.filter((n) => n.sourceType === "events" && n.sourceId).map((n) => n.sourceId!)
      const eventNotes = eventIds.length
        ? await tx.select({ id: notes.id, eventId: notes.eventId }).from(notes).where(and(inArray(notes.eventId, eventIds), isNull(notes.deletedAt)))
        : []

      // what is left: held by quiet hours (or past the batch limit) → their end (or now); else the earliest future one
      const [left] = await tx
        .select({ at: sql`min(${notifications.scheduledFor})`.mapWith(notifications.scheduledFor) })
        .from(notifications)
        .where(isNull(notifications.sentAt))
      const leftAt = !left?.at ? Infinity : left.at > now ? left.at.getTime() : quiet ? quietEndsAt(now, s.timezone, s.quietStart, s.quietEnd).getTime() : now.getTime()
      return { claimed: fresh, devices, eventNotes, next: Math.min(leftAt, nextSummaryAt(s, now)) }
    })
    if (!batch) continue
    nextDue = Math.min(nextDue, batch.next)
    if (!batch.claimed.length) continue
    if (!batch.devices.length || !vapid.privateKey || !vapid.subject) {
      console.error("push skipped", { user: u.id, devices: batch.devices.length, vapid: !!vapid.privateKey, subject: !!vapid.subject })
      continue
    }

    const gone = new Set<string>()
    const retry: string[] = []
    for (const n of batch.claimed) {
      const note = batch.eventNotes.find((x) => x.eventId === n.sourceId)
      const ref = actionRef(u.id, n.id)
      const payload = JSON.stringify({
        title: n.title,
        body: stripMoney(n.body),
        url: notificationHref(n),
        tag: n.id,
        ...(ref ? { ref, actions: pushActions(n.sourceType, !!note) } : {}),
        ...(note ? { notesUrl: `/notes/${note.id}` } : {}),
      })
      const options = {
        vapidDetails: vapid,
        TTL: 3600,
        urgency: URGENT.has(n.type) ? ("high" as const) : ("normal" as const),
        // a newer summary replaces one the push service still holds
        ...(n.type === "summary" ? { topic: "summary" } : {}),
      }
      let delivered = false
      let temporary = false
      // all devices at once; notifications stay in order so a dropped device is skipped for the next one
      await Promise.all(
        batch.devices
          .filter((d) => !gone.has(d.id))
          .map(async (d) => {
            try {
              await sendNotification({ endpoint: d.endpoint, keys: { p256dh: d.p256dh, auth: d.authKey } }, payload, options)
              pushed++
              delivered = true
            } catch (e) {
              const code = (e as WebPushError).statusCode
              if (code === 404 || code === 410) gone.add(d.id) // the browser dropped the subscription
              else {
                temporary ||= transient(code)
                console.error("push failed", { device: d.id, code, error: (e as Error).message })
                await logError("job", "push", e)
              }
            }
          }),
      )
      // retry only when no device got it, so nobody sees it twice
      if (!delivered && temporary && n.attempts + 1 < MAX_ATTEMPTS) retry.push(n.id)
    }
    if (gone.size || retry.length)
      await withUser(u.id, async (tx) => {
        if (gone.size) await tx.delete(pushDevices).where(inArray(pushDevices.id, [...gone]))
        if (retry.length)
          await tx
            .update(notifications)
            .set({ sentAt: null, attempts: sql`${notifications.attempts} + 1` })
            .where(inArray(notifications.id, retry))
      })
    if (retry.length) nextDue = now.getTime()
  }
  return { pushed, nextDue: nextDue === Infinity ? undefined : nextDue }
}

/**
 * TY-11: within an hour after the user's summary time, one notification with today's unfinished
 * tasks and spending (the unique source index keeps it to one per day). Tapping it opens Todo,
 * where "Move to tomorrow" is one tap.
 */
async function queueSummary(tx: Tx, userId: string, s: typeof userSettings.$inferSelect, now: Date) {
  if (s.notifyPrefs.summary === false) return
  const today = todayIn(s.timezone, now)
  const at = zonedToUtc(today, s.dailySummaryTime.slice(0, 5), s.timezone)
  if (now < at || now.getTime() - at.getTime() >= STALE_MS) return
  const [open] = await tx
    .select({ n: sql<number>`count(*)`.mapWith(Number) })
    .from(tasks)
    .where(and(eq(tasks.status, "open"), lte(tasks.dueDate, today), isNull(tasks.deletedAt), isNull(tasks.parentTaskId)))
  const [spent] = await tx
    .select({ n: sql<number>`coalesce(sum(${transactions.amount}), 0)`.mapWith(Number) })
    .from(transactions)
    .where(and(eq(transactions.type, "expense"), eq(transactions.occurredOn, today), isNull(transactions.deletedAt)))
  const body = summaryText(open.n, spent.n)
  // TY-19: on the last day of the week it asks for the review, also when there is nothing else to say
  const week = reviewWeek(today, s.weekStart)
  if (week === weekOf(today, s.weekStart) && week !== s.reviewedWeek)
    return void (await tx
      .insert(notifications)
      .values({ userId, type: "summary", sourceType: "review", sourceId: userId, title: "Time to review your week", body: body ?? "Look back at it and plan the next one", scheduledFor: at })
      .onConflictDoNothing())
  if (body)
    await tx
      .insert(notifications)
      .values({ userId, type: "summary", sourceType: "summary", sourceId: userId, title: "Evening summary", body, scheduledFor: at })
      .onConflictDoNothing()
}

/** Daily: pending charges for bills entering their reminder window (SB rules), money and backup reminders + top up event reminders. */
export async function runBills(now = new Date(), only?: string[]) {
  let charges = 0
  for (const u of await activeUsers(only)) {
    const synced = await withUser(u.id, async (tx) => {
      const s = await settingsOf(tx, u.id)
      const tz = s?.timezone ?? "Asia/Jakarta"
      const today = todayIn(tz, now)
      // locked: "Paid" on another device moves the same dates
      const subs = await tx.select().from(subscriptions).where(eq(subscriptions.status, "active")).for("update")
      for (const x of subs) charges += await addDueCharges(tx, x, today, tz)
      await queueMoneyReminders(tx, u.id, today, tz, now)
      if (s) await queueBackupReminder(tx, s, now)
      // AC-24: a bill still unpaid the day after it was due counts as missed (once: the job runs daily)
      const missed = await tx
        .select({ id: subscriptionCharges.id })
        .from(subscriptionCharges)
        .where(and(eq(subscriptionCharges.status, "pending"), eq(subscriptionCharges.dueDate, addDays(today, -1))))
      for (let i = 0; i < missed.length; i++) await recordUsage(tx, u.id, "bill_missed")
      const recurring = await tx
        .selectDistinct({ id: events.id })
        .from(events)
        .innerJoin(eventReminders, eq(eventReminders.eventId, events.id))
        .where(isNotNull(events.recurrenceRule))
      for (const e of recurring) await syncEventReminders(tx, e.id, tz)
      await syncAllHabitReminders(tx, tz)
      const [google] = await tx.select({ status: googleConnections.status }).from(googleConnections)
      return { tz, google: google?.status === "active" ? await syncedCalendars(tx) : [] }
    })
    // AG-11: outside the transaction (network); a failing calendar keeps its old events
    for (const c of synced.google)
      try {
        await syncGoogleCalendar(u.id, c.id, synced.tz)
        await watch(u.id, c)
      } catch (e) {
        await logError("job", "google calendar sync", e)
      }
  }
  return { charges }
}

const CARD_DAYS_BEFORE = 3

/**
 * FN-18/23: 8:00 AM reminders, 3 days before a credit card payment is due (when the card owes money)
 * and the day before a debt is due; one that was added later than that is reminded the next morning. One per due date.
 */
async function queueMoneyReminders(tx: Tx, userId: string, today: string, tz: string, now: Date) {
  const rows: (typeof notifications.$inferInsert)[] = []
  const had = await tx
    .select({ id: notifications.sourceId, at: notifications.scheduledFor })
    .from(notifications)
    .where(and(inArray(notifications.sourceType, ["wallets", "debts"]), gte(notifications.scheduledFor, zonedToUtc(addDays(today, -CARD_DAYS_BEFORE), "00:00", tz))))
  const plan = (id: string, due: string, daysBefore: number) => {
    const from = zonedToUtc(addDays(due, -daysBefore), "00:00", tz)
    return had.some((n) => n.id === id && n.at >= from) ? null : reminderAt(due, daysBefore, now, tz)
  }
  const dayWord = (due: string, day: string) => {
    const when = formatDue(due, null, day)
    return /^(Today|Tomorrow)$/.test(when) ? when.toLowerCase() : `on ${when}`
  }
  for (const w of await walletsWithBalance(tx)) {
    if (w.type !== "credit" || !w.dueDay || w.archivedAt || w.balance >= 0) continue
    const due = nextDayOfMonth(today, w.dueDay)
    if (daysBetween(today, due) > CARD_DAYS_BEFORE) continue
    const r = plan(w.id, due, CARD_DAYS_BEFORE)
    if (!r) continue
    rows.push({
      userId,
      type: "credit_card",
      sourceType: "wallets",
      sourceId: w.id,
      title: `${w.name} payment`,
      body: `${formatIDR(-w.balance)} is due ${dayWord(due, r.day)}`,
      scheduledFor: r.at,
    })
  }
  const open = await tx.select({ ...getTableColumns(debts), paid: debtPaid }).from(debts).where(and(isNull(debts.settledAt), isNotNull(debts.dueDate)))
  for (const d of open) {
    const days = daysBetween(today, d.dueDate!)
    if (days > 1 || days < 0) continue
    const r = plan(d.id, d.dueDate!, 1)
    if (!r) continue
    rows.push({
      userId,
      type: "debt",
      sourceType: "debts",
      sourceId: d.id,
      title: d.direction === "i_owe" ? `Pay back ${d.person}` : `${d.person} owes you`,
      body: `${formatIDR(Math.max(d.amount - d.paid, 0))} is due ${dayWord(d.dueDate!, r.day)}`,
      scheduledFor: r.at,
    })
  }
  if (rows.length) await tx.insert(notifications).values(rows).onConflictDoNothing()
}

const BACKUP_DAYS = 30

/** AC-30: at the next 8:00 AM when the last export (or the start of the account) is over 30 days old; at most once every 30 days. */
async function queueBackupReminder(tx: Tx, s: typeof userSettings.$inferSelect, now: Date) {
  const cutoff = new Date(now.getTime() - BACKUP_DAYS * DAY)
  if (s.notifyPrefs.backup === false || (s.lastExportAt ?? s.createdAt) > cutoff) return
  const [recent] = await tx.select({ id: notifications.id }).from(notifications).where(and(eq(notifications.sourceType, "backup"), gte(notifications.scheduledFor, cutoff))).limit(1)
  if (recent) return
  // an empty account has nothing to lose
  const { rows } = await tx.execute<{ any: boolean }>(sql`select exists (select 1 from ${tasks}) or exists (select 1 from ${notes}) or exists (select 1 from ${transactions}) as any`)
  if (!rows[0].any) return
  const today = todayIn(s.timezone, now)
  const at = zonedToUtc(today, "08:00", s.timezone)
  await tx
    .insert(notifications)
    .values({
      userId: s.userId,
      type: "backup",
      sourceType: "backup",
      sourceId: s.userId,
      title: "Back up your data",
      body: `${s.lastExportAt ? "Your last export is over 30 days old" : "You haven't exported your data yet"}. Download a copy in Settings.`,
      scheduledFor: at > now ? at : zonedToUtc(addDays(today, 1), "08:00", s.timezone),
    })
    .onConflictDoNothing()
}

const LINK_TABLES: Record<LinkKind, string> = { task: "tasks", event: "events", note: "notes", transaction: "transactions", subscription: "subscriptions", goal: "goals", debt: "debts", wallet: "wallets" }

/** CX-09 links have no foreign keys, so the ones to deleted records go here. */
const purgeLinks = (tx: Tx) =>
  tx.delete(links).where(
    or(
      ...LINK_KINDS.flatMap((kind) => {
        const gone = (id: typeof links.aId | typeof links.bId) => sql`not exists (select 1 from ${sql.identifier(LINK_TABLES[kind])} t where t.id = ${id})`
        return [and(eq(links.aKind, kind), gone(links.aId)), and(eq(links.bKind, kind), gone(links.bId))]
      }),
    ),
  )

/** Daily: Trash older than 30 days, notifications and Assistant actions older than 90, links to deleted records, expired sessions, and accounts deleted 30+ days ago (AC-15). */
export async function runPurge(now = new Date(), only?: string[]) {
  const cutoff = new Date(now.getTime() - 30 * DAY)
  for (const u of await activeUsers(only))
    await withUser(u.id, async (tx) => {
      await tx.delete(tasks).where(lt(tasks.deletedAt, cutoff))
      await tx.delete(notes).where(lt(notes.deletedAt, cutoff))
      await tx.delete(transactions).where(lt(transactions.deletedAt, cutoff))
      await tx.delete(usageEvents).where(lt(usageEvents.occurredAt, new Date(now.getTime() - 396 * DAY))) // 13 months
      const old = new Date(now.getTime() - 90 * DAY)
      await tx.delete(notifications).where(lt(notifications.scheduledFor, old))
      await tx.delete(aiActions).where(lt(aiActions.createdAt, old))
      await purgeLinks(tx)
    })
  const gone = await db
    .select({ id: users.id })
    .from(users)
    .where(and(lt(users.deletedAt, cutoff), only ? inArray(users.id, only) : undefined))
  for (const u of gone) await purgeUser(u.id)
  if (!only) {
    await db.delete(sessions).where(lt(sessions.expiresAt, now))
    await purgeErrors(new Date(now.getTime() - 90 * DAY))
  }
  return { users: gone.length }
}

/** Permanently delete one user. Rows that RESTRICT wallets/categories go first, then the cascade does the rest. */
export async function purgeUser(userId: string) {
  await disconnectGoogle(userId)
  await withUser(userId, async (tx) => {
    await tx.delete(transactions).where(sql`true`)
    await tx.delete(subscriptions).where(sql`true`)
    await tx.delete(budgets).where(sql`true`)
  })
  await db.delete(users).where(eq(users.id, userId))
}
