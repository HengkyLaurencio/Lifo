"use server"

import { and, eq, gte, inArray, isNull } from "drizzle-orm"
import { refresh } from "next/cache"
import { z } from "zod"
import { type Tx, withUser } from "@/db"
import { calendars, eventExceptions, eventReminders, events, notifications } from "@/db/schema"
import { FREQS, isSynced, keptRule, REMINDER_MINUTES, restOfRule, wallClock, WEEKDAYS } from "@/lib/agenda"
import { addDays, todayIn, zonedToUtc } from "@/lib/dates"
import { requireUnlocked } from "@/lib/session"
import { getSettings } from "@/lib/settings"
import { occurrencesBetween, syncEventReminders } from "@/lib/agenda-db"
import { firstIssue } from "@/lib/result"
import { isGoogleIcsUrl } from "@/lib/ics"
import { syncIcsCalendar } from "@/lib/ics-sync"

type Result = { ok: true } | { ok: false; error: string; field?: string }
export type Scope = "all" | "this" | "following"

async function context() {
  const { userId } = await requireUnlocked()
  const { timezone } = await getSettings(userId)
  return { userId, tz: timezone }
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
const reminders = z
  .array(z.number().refine((m) => (REMINDER_MINUTES as readonly number[]).includes(m), "Pick a listed reminder"))
  .max(REMINDER_MINUTES.length)
  .transform((m) => [...new Set(m)])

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
    freq: z.enum([...FREQS, "custom"]),
    days: z.array(z.enum(WEEKDAYS)).max(7),
    until: z.union([z.iso.date(), z.literal("")]).transform((v) => v || null),
    reminders,
  })
  .refine((v) => (v.allDay ? v.endDate >= v.startDate : `${v.endDate} ${v.endTime}` > `${v.startDate} ${v.startTime}`), {
    message: "The end must be after the start",
  })
  .refine((v) => v.freq === "none" || !v.until || v.until >= v.startDate, { message: "Repeat until must be after the start" })

export type EventInput = z.input<typeof eventInput>

/** `e`: the event being edited; it keeps its own rule when the repeat fields are as they were. */
function toRow(v: z.output<typeof eventInput>, tz: string, e?: typeof events.$inferSelect) {
  const recurrenceRule = keptRule(e?.recurrenceRule ?? null, e ? wallClock(e.startsAt, tz).date : v.startDate, v.freq, v.days)
  return {
    title: v.title,
    location: v.location || null,
    description: v.description || null,
    calendarId: v.calendarId,
    allDay: v.allDay,
    // all-day events span whole local days; the end is exclusive
    startsAt: zonedToUtc(v.startDate, v.allDay ? "00:00" : v.startTime, tz),
    endsAt: v.allDay ? zonedToUtc(addDays(v.endDate, 1), "00:00", tz) : zonedToUtc(v.endDate, v.endTime, tz),
    recurrenceRule,
    recurrenceUntil: recurrenceRule && v.until,
  }
}

function parse(input: EventInput) {
  const v = eventInput.safeParse(input)
  return v.success ? { data: v.data, error: undefined } : { ...firstIssue(v.error), data: undefined }
}

/** AG-01/05/07 */
export async function createEvent(input: EventInput): Promise<Result & { id?: string }> {
  const { userId, tz } = await context()
  const v = parse(input)
  if (!v.data) return v
  const row = toRow(v.data, tz)
  return withUser(userId, async (tx) => {
    if (!(await ownCalendar(tx, row.calendarId))) return { ok: false, error: "Calendar not found" }
    const [e] = await tx.insert(events).values({ userId, ...row }).returning({ id: events.id })
    await setReminders(tx, userId, e.id, v.data.reminders)
    await syncEventReminders(tx, e.id, tz)
    refresh()
    return { ok: true, id: e.id }
  })
}

/** AGD-03: an event that may be changed here; the next sync would undo a change to a synced one. */
async function editable(tx: Tx, id: string) {
  const [r] = await tx.select({ e: events, icsUrl: calendars.icsUrl }).from(events).innerJoin(calendars, eq(calendars.id, events.calendarId)).where(eq(events.id, id))
  if (!r) return { error: "Event not found" }
  return isSynced(r.e.externalSource, r.icsUrl) ? { error: "This event comes from Google Calendar. Change it there." } : { e: r.e }
}

/** The occurrence a "this"/"following" edit targets; "following" on the first one means the whole series. */
async function target(tx: Tx, id: string, scope: Scope, originalStart: string | null) {
  const { e, error } = await editable(tx, id)
  if (!e) return { error }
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

/** AG-07 for a synced event (AGD-03): a sync keeps the reminders set in Lifo. */
export async function setEventReminders(id: string, minutes: number[]): Promise<Result> {
  const { userId, tz } = await context()
  const v = reminders.safeParse(minutes)
  if (!v.success) return firstIssue(v.error)
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Event not found" }
  return withUser(userId, async (tx) => {
    const [e] = await tx.select({ id: events.id }).from(events).where(eq(events.id, id))
    if (!e) return { ok: false, error: "Event not found" }
    await setReminders(tx, userId, id, v.data)
    await syncEventReminders(tx, id, tz)
    refresh()
    return { ok: true }
  })
}

/** AG-01/05/06/07 */
export async function updateEvent(id: string, input: EventInput, scope: Scope, originalStart: string | null): Promise<Result> {
  const { userId, tz } = await context()
  const v = parse(input)
  if (!v.data) return v
  return withUser(userId, async (tx) => {
    if (!(await ownCalendar(tx, v.data.calendarId))) return { ok: false, error: "Calendar not found" }
    const t = await target(tx, id, scope, originalStart)
    if (!t.e) return { ok: false, error: t.error }
    const { e, original } = t
    const row = toRow(v.data, tz, e)

    if (t.scope === "this" && original) {
      // AG-06 "Only this one": an exception; the series stays intact
      const change = { newStartsAt: row.startsAt, newEndsAt: row.endsAt, newTitle: row.title, newLocation: row.location, isCancelled: false }
      await tx
        .insert(eventExceptions)
        .values({ userId, eventId: e.id, originalStart: original, ...change })
        .onConflictDoUpdate({ target: [eventExceptions.eventId, eventExceptions.originalStart], set: change })
      await syncEventReminders(tx, e.id, tz)
    } else if (t.scope === "following" && original) {
      // AG-06 "This and following": the old series ends, a new one starts here
      await truncate(tx, e, original, tz)
      const recurrenceRule = row.recurrenceRule && row.recurrenceRule === e.recurrenceRule ? restOfRule(row.recurrenceRule, e.startsAt, original, tz) : row.recurrenceRule
      const [n] = await tx.insert(events).values({ userId, ...row, recurrenceRule }).returning({ id: events.id })
      await setReminders(tx, userId, n.id, v.data.reminders)
      await syncEventReminders(tx, e.id, tz)
      await syncEventReminders(tx, n.id, tz)
    } else {
      // exceptions are keyed by the rule's start times; a new start or rule makes them stale
      if (row.startsAt.getTime() !== e.startsAt.getTime() || row.recurrenceRule !== e.recurrenceRule)
        await tx.delete(eventExceptions).where(eq(eventExceptions.eventId, e.id))
      await tx.update(events).set(row).where(eq(events.id, e.id))
      await setReminders(tx, userId, e.id, v.data.reminders)
      await syncEventReminders(tx, e.id, tz)
    }
    refresh()
    return { ok: true }
  })
}

export async function deleteEvent(id: string, scope: Scope, originalStart: string | null): Promise<Result> {
  const { userId, tz } = await context()
  return withUser(userId, async (tx) => {
    const t = await target(tx, id, scope, originalStart)
    if (!t.e) return { ok: false, error: t.error }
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
    await syncEventReminders(tx, e.id, tz)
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
  if (!v.success) return firstIssue(v.error)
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

/** AG-13: titles of other events overlapping this time (all-day events don't count). Saving is still allowed. */
export async function eventOverlaps(
  input: Pick<EventInput, "startDate" | "startTime" | "endDate" | "endTime" | "allDay">,
  except?: { eventId: string; originalStart: string | null },
): Promise<string[]> {
  const { userId, tz } = await context()
  const v = z
    .object({ startDate: z.iso.date(), startTime: z.string().regex(/^\d\d:\d\d$/), endDate: z.iso.date(), endTime: z.string().regex(/^\d\d:\d\d$/), allDay: z.boolean() })
    .safeParse(input)
  if (!v.success || v.data.allDay) return []
  const from = zonedToUtc(v.data.startDate, v.data.startTime, tz)
  const to = zonedToUtc(v.data.endDate, v.data.endTime, tz)
  if (to <= from) return []
  const found = await withUser(userId, (tx) => occurrencesBetween(tx, from, to, tz))
  return [
    ...new Set(
      found
        .filter((o) => !o.allDay && o.start < to && o.end > from)
        .filter((o) => !except || o.eventId !== except.eventId || (except.originalStart !== null && o.originalStart?.toISOString() !== except.originalStart))
        .map((o) => o.title),
    ),
  ].slice(0, 3)
}

const importInput = z.object({
  name: z.string().trim().min(1, "Add a name").max(50, "At most 50 characters"),
  url: z.string().trim().max(1000).refine(isGoogleIcsUrl, "Paste the secret address in iCal format from Google Calendar settings"),
})

/** AG-11: a new calendar filled from a Google Calendar secret iCal address (one-way, re-synced daily). */
export async function importIcsCalendar(input: z.input<typeof importInput>): Promise<Result & { count?: number }> {
  const { userId, tz } = await context()
  const v = importInput.safeParse(input)
  if (!v.success) return firstIssue(v.error)
  const [cal] = await withUser(userId, (tx) =>
    tx.insert(calendars).values({ userId, name: v.data.name, tone: "peach", icsUrl: v.data.url }).returning({ id: calendars.id }),
  )
  const r = await syncIcsCalendar(userId, cal.id, tz)
  if (!r.ok) {
    await withUser(userId, (tx) => tx.delete(calendars).where(eq(calendars.id, cal.id)))
    return { ok: false, error: r.error, field: "url" }
  }
  refresh()
  return { ok: true, count: r.count }
}

export async function syncCalendarNow(id: string): Promise<Result & { count?: number }> {
  const { userId, tz } = await context()
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Calendar not found" }
  const r = await syncIcsCalendar(userId, id, tz)
  refresh()
  return r
}

/** Keeps the imported events as they are, without further updates. */
export async function stopCalendarSync(id: string): Promise<Result> {
  const { userId } = await context()
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Calendar not found" }
  await withUser(userId, (tx) => tx.update(calendars).set({ icsUrl: null }).where(eq(calendars.id, id)))
  refresh()
  return { ok: true }
}
