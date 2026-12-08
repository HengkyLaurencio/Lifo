"use server"

import { and, eq, gte, inArray, isNull } from "drizzle-orm"
import { refresh } from "next/cache"
import { z } from "zod"
import { type Tx, withUser } from "@/db"
import { calendars, eventExceptions, eventReminders, events, notifications } from "@/db/schema"
import { buildRule, expand, FREQS, REMINDER_MINUTES, WEEKDAYS, wallClock } from "@/lib/agenda"
import { addDays, formatDue, todayIn, zonedToUtc } from "@/lib/dates"
import { requireUnlocked } from "@/lib/session"
import { getSettings } from "@/lib/settings"

type Result = { ok: true } | { ok: false; error: string }
export type Scope = "all" | "this" | "following"

async function context() {
  const { userId } = await requireUnlocked()
  const { timezone } = await getSettings(userId)
  return { userId, tz: timezone }
}

const HORIZON_DAYS = 30

/**
 * AG-07: pending notifications for the next 30 days, rebuilt whenever the event changes.
 * shortcut: later occurrences of long series get theirs from the Phase 8 delivery job (it must top up past 30 days).
 */
async function syncReminders(tx: Tx, eventId: string, tz: string) {
  await tx
    .delete(notifications)
    .where(and(eq(notifications.sourceType, "events"), eq(notifications.sourceId, eventId), isNull(notifications.sentAt)))
  const [e] = await tx.select().from(events).where(eq(events.id, eventId))
  if (!e) return
  const mins = await tx.select({ m: eventReminders.minutesBefore }).from(eventReminders).where(eq(eventReminders.eventId, eventId))
  if (!mins.length) return
  const exceptions = await tx.select().from(eventExceptions).where(eq(eventExceptions.eventId, eventId))
  const now = Date.now()
  const until = now + HORIZON_DAYS * 86_400_000
  const rows = expand(e, exceptions, new Date(now), new Date(until + 86_400_000), tz).flatMap((o) => {
    const w = wallClock(o.start, tz)
    return mins
      .map(({ m }) => new Date(o.start.getTime() - m * 60_000))
      .filter((at) => at.getTime() > now && at.getTime() <= until)
      .map((at) => ({
        userId: e.userId,
        type: "event" as const,
        sourceType: "events",
        sourceId: e.id,
        title: o.title,
        body: [formatDue(w.date, o.allDay ? null : w.time, todayIn(tz, at)), o.location].filter(Boolean).join(" · "),
        scheduledFor: at,
      }))
  })
  if (rows.length) await tx.insert(notifications).values(rows).onConflictDoNothing()
}

async function setReminders(tx: Tx, userId: string, eventId: string, minutes: number[]) {
  await tx.delete(eventReminders).where(eq(eventReminders.eventId, eventId))
  if (minutes.length) await tx.insert(eventReminders).values(minutes.map((minutesBefore) => ({ userId, eventId, minutesBefore })))
}

/** A calendar the user owns (RLS hides other users' calendars; FK checks alone would not). */
async function ownCalendar(tx: Tx, id: string) {
  const [c] = await tx.select({ id: calendars.id }).from(calendars).where(eq(calendars.id, id))
  return c?.id
}

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Pick a time")
const eventInput = z
  .object({
    title: z.string().trim().min(1, "Add a title").max(500, "At most 500 characters"),
    location: z.string().trim().max(500, "Location is too long"),
    description: z.string().trim().max(10_000, "Notes are too long"),
    calendarId: z.uuid(),
    allDay: z.boolean(),
    startDate: z.iso.date(),
    startTime: time,
    endDate: z.iso.date(),
    endTime: time,
    freq: z.enum(FREQS),
    days: z.array(z.enum(WEEKDAYS)).max(7),
    until: z.union([z.iso.date(), z.literal("")]).transform((v) => v || null),
    reminders: z
      .array(z.number().refine((m) => (REMINDER_MINUTES as readonly number[]).includes(m), "Pick a listed reminder"))
      .max(REMINDER_MINUTES.length)
      .transform((m) => [...new Set(m)]),
  })
  .refine((v) => (v.allDay ? v.endDate >= v.startDate : `${v.endDate} ${v.endTime}` > `${v.startDate} ${v.startTime}`), {
    message: "The end must be after the start",
  })
  .refine((v) => v.freq === "none" || !v.until || v.until >= v.startDate, { message: "Repeat until must be after the start" })

export type EventInput = z.input<typeof eventInput>

function toRow(v: z.output<typeof eventInput>, tz: string) {
  return {
    title: v.title,
    location: v.location || null,
    description: v.description || null,
    calendarId: v.calendarId,
    allDay: v.allDay,
    // all-day events span whole local days; the end is exclusive
    startsAt: zonedToUtc(v.startDate, v.allDay ? "00:00" : v.startTime, tz),
    endsAt: v.allDay ? zonedToUtc(addDays(v.endDate, 1), "00:00", tz) : zonedToUtc(v.endDate, v.endTime, tz),
    recurrenceRule: buildRule(v.freq, v.days),
    recurrenceUntil: v.freq === "none" ? null : v.until,
  }
}

function parse(input: EventInput) {
  const v = eventInput.safeParse(input)
  return v.success ? { data: v.data } : { error: v.error.issues[0].message }
}

/** AG-01/05/07 */
export async function createEvent(input: EventInput): Promise<Result> {
  const { userId, tz } = await context()
  const v = parse(input)
  if (!v.data) return { ok: false, error: v.error }
  const row = toRow(v.data, tz)
  return withUser(userId, async (tx) => {
    if (!(await ownCalendar(tx, row.calendarId))) return { ok: false, error: "Calendar not found" }
    const [e] = await tx.insert(events).values({ userId, ...row }).returning({ id: events.id })
    await setReminders(tx, userId, e.id, v.data.reminders)
    await syncReminders(tx, e.id, tz)
    refresh()
    return { ok: true }
  })
}

/** The occurrence a "this"/"following" edit targets; "following" on the first one means the whole series. */
async function target(tx: Tx, id: string, scope: Scope, originalStart: string | null) {
  const [e] = await tx.select().from(events).where(eq(events.id, id))
  if (!e) return null
  const original = originalStart ? new Date(originalStart) : null
  if (!e.recurrenceRule || !original || Number.isNaN(original.getTime())) return { e, scope: "all" as const, original: null }
  if (scope === "following" && original <= e.startsAt) return { e, scope: "all" as const, original }
  return { e, scope, original }
}

/** End the series the day before `original` and drop the exceptions after it. */
async function truncate(tx: Tx, e: typeof events.$inferSelect, original: Date, tz: string) {
  await tx
    .update(events)
    .set({ recurrenceUntil: addDays(todayIn(tz, original), -1) })
    .where(eq(events.id, e.id))
  await tx.delete(eventExceptions).where(and(eq(eventExceptions.eventId, e.id), gte(eventExceptions.originalStart, original)))
}

/** AG-01/05/06/07 */
export async function updateEvent(id: string, input: EventInput, scope: Scope, originalStart: string | null): Promise<Result> {
  const { userId, tz } = await context()
  const v = parse(input)
  if (!v.data) return { ok: false, error: v.error }
  const row = toRow(v.data, tz)
  return withUser(userId, async (tx) => {
    if (!(await ownCalendar(tx, row.calendarId))) return { ok: false, error: "Calendar not found" }
    const t = await target(tx, id, scope, originalStart)
    if (!t) return { ok: false, error: "Event not found" }
    const { e, original } = t

    if (t.scope === "this" && original) {
      // AG-06 "Only this one": an exception; the series stays intact
      const change = { newStartsAt: row.startsAt, newEndsAt: row.endsAt, newTitle: row.title, newLocation: row.location, isCancelled: false }
      await tx
        .insert(eventExceptions)
        .values({ userId, eventId: e.id, originalStart: original, ...change })
        .onConflictDoUpdate({ target: [eventExceptions.eventId, eventExceptions.originalStart], set: change })
      await syncReminders(tx, e.id, tz)
    } else if (t.scope === "following" && original) {
      // AG-06 "This and following": the old series ends, a new one starts here
      await truncate(tx, e, original, tz)
      const [n] = await tx.insert(events).values({ userId, ...row }).returning({ id: events.id })
      await setReminders(tx, userId, n.id, v.data.reminders)
      await syncReminders(tx, e.id, tz)
      await syncReminders(tx, n.id, tz)
    } else {
      // exceptions are keyed by the rule's start times; a new start or rule makes them stale
      if (row.startsAt.getTime() !== e.startsAt.getTime() || row.recurrenceRule !== e.recurrenceRule)
        await tx.delete(eventExceptions).where(eq(eventExceptions.eventId, e.id))
      await tx.update(events).set(row).where(eq(events.id, e.id))
      await setReminders(tx, userId, e.id, v.data.reminders)
      await syncReminders(tx, e.id, tz)
    }
    refresh()
    return { ok: true }
  })
}

export async function deleteEvent(id: string, scope: Scope, originalStart: string | null): Promise<Result> {
  const { userId, tz } = await context()
  return withUser(userId, async (tx) => {
    const t = await target(tx, id, scope, originalStart)
    if (!t) return { ok: false, error: "Event not found" }
    const { e, original } = t
    if (t.scope === "this" && original) {
      const cancel = { isCancelled: true, newStartsAt: null, newEndsAt: null, newTitle: null, newLocation: null }
      await tx
        .insert(eventExceptions)
        .values({ userId, eventId: e.id, originalStart: original, ...cancel })
        .onConflictDoUpdate({ target: [eventExceptions.eventId, eventExceptions.originalStart], set: cancel })
    } else if (t.scope === "following" && original) {
      await truncate(tx, e, original, tz)
    } else {
      await tx.delete(events).where(eq(events.id, e.id))
    }
    await syncReminders(tx, e.id, tz)
    refresh()
    return { ok: true }
  })
}

const calendarInput = z.object({
  name: z.string().trim().min(1, "Add a name").max(50, "At most 50 characters"),
  tone: z.enum(["brand", "peach"]),
})

/** AG-04 */
export async function saveCalendar(id: string | null, input: z.input<typeof calendarInput>): Promise<Result> {
  const { userId } = await context()
  const v = calendarInput.safeParse(input)
  if (!v.success) return { ok: false, error: v.error.issues[0].message }
  await withUser(userId, (tx) =>
    id
      ? tx.update(calendars).set(v.data).where(eq(calendars.id, id))
      : tx.insert(calendars).values({ userId, ...v.data }),
  )
  refresh()
  return { ok: true }
}

export async function setCalendarVisible(id: string, visible: boolean): Promise<Result> {
  const { userId } = await context()
  await withUser(userId, (tx) => tx.update(calendars).set({ isVisible: visible }).where(eq(calendars.id, id)))
  refresh()
  return { ok: true }
}

/** Deletes every event in it (confirmed in the UI). The default calendar stays. */
export async function deleteCalendar(id: string): Promise<Result> {
  const { userId } = await context()
  return withUser(userId, async (tx) => {
    const [c] = await tx.select().from(calendars).where(eq(calendars.id, id))
    if (!c) return { ok: false, error: "Calendar not found" }
    if (c.isDefault) return { ok: false, error: "The default calendar can't be deleted" }
    const ids = (await tx.select({ id: events.id }).from(events).where(eq(events.calendarId, id))).map((r) => r.id)
    if (ids.length)
      await tx
        .delete(notifications)
        .where(and(eq(notifications.sourceType, "events"), inArray(notifications.sourceId, ids), isNull(notifications.sentAt)))
    await tx.delete(calendars).where(eq(calendars.id, id))
    refresh()
    return { ok: true }
  })
}
