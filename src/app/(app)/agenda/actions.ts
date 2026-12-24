"use server"

import { randomUUID } from "node:crypto"
import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm"
import { refresh } from "@/lib/refresh"
import { z } from "zod"
import { type Tx, withUser } from "@/db"
import { calendars, eventExceptions, eventReminders, events, notifications, tasks } from "@/db/schema"
import { canAddTo, freeSlot, keptRepeat, moveKey, newEventForm, restOfRule, seriesEdit, shiftRepeat, wallClock } from "@/lib/agenda"
import { FREQS, REMINDER_MINUTES, WEEKDAYS } from "@/lib/repeat"
import { addDays, daysBetween, todayIn, zonedToUtc } from "@/lib/dates"
import { requireUnlocked } from "@/lib/session"
import { getSettings } from "@/lib/settings"
import { eventTarget, googleStep, occurrencesBetween, ownCalendar, putBackEvent, removeEvent, type Scope, syncEventReminders, truncateSeries } from "@/lib/agenda-db"
import { readUndo, signUndo } from "@/lib/agenda-undo"
import { firstIssue } from "@/lib/result"
import { isGoogleIcsUrl } from "@/lib/ics"
import type { EventForm } from "./agenda-client"
import { syncIcsCalendar } from "@/lib/ics-sync"
import { syncGoogleCalendar, unpicked } from "@/lib/google-sync"
import { stopWatching } from "@/lib/google-watch"
import { changeEvents } from "@/lib/google-write"

type Result = { ok: true } | { ok: false; error: string; field?: string }

async function context() {
  const { userId } = await requireUnlocked()
  const { timezone } = await getSettings(userId)
  return { userId, tz: timezone }
}

async function setReminders(tx: Tx, userId: string, eventId: string, minutes: number[]) {
  await tx.delete(eventReminders).where(eq(eventReminders.eventId, eventId))
  if (minutes.length) await tx.insert(eventReminders).values(minutes.map((minutesBefore) => ({ userId, eventId, minutesBefore })))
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

/** `e`: the event being edited; it keeps its own rule and time zone when the repeat fields are as they were. */
function toRow(v: z.output<typeof eventInput>, tz: string, e?: typeof events.$inferSelect) {
  const startsAt = zonedToUtc(v.startDate, v.allDay ? "00:00" : v.startTime, tz)
  const { recurrenceRule, timeZone } = keptRepeat(e ?? { recurrenceRule: null, startsAt }, tz, v.freq, v.days)
  return {
    title: v.title,
    location: v.location || null,
    description: v.description || null,
    calendarId: v.calendarId,
    allDay: v.allDay,
    // all-day events span whole local days; the end is exclusive
    startsAt,
    endsAt: v.allDay ? zonedToUtc(addDays(v.endDate, 1), "00:00", tz) : zonedToUtc(v.endDate, v.endTime, tz),
    recurrenceRule,
    recurrenceUntil: recurrenceRule && v.until,
    timeZone,
  }
}

function parse(input: EventInput) {
  const v = eventInput.safeParse(input)
  return v.success ? { data: v.data, error: undefined } : { ...firstIssue(v.error), data: undefined }
}

/** AG-01/05/07 */
export async function createEvent(input: EventInput, clientId?: string, taskId?: string): Promise<Result & { id?: string }> {
  const { userId, tz } = await context()
  const v = parse(input)
  if (!v.data) return v
  const row = toRow(v.data, tz)
  const id = z.uuid().safeParse(clientId).data ?? randomUUID()
  return changeEvents<Result & { id?: string }>(userId, tz, async (tx, steps) => {
    const cal = await ownCalendar(tx, row.calendarId)
    if (!cal) return { ok: false, error: "Calendar not found" }
    if (!canAddTo(cal)) return { ok: false, error: "This calendar can only be changed in Google Calendar. Pick another one.", field: "calendarId" }
    // AG-16: RLS hides other users' tasks; the foreign key alone would not
    if (taskId && !(await openTask(tx, taskId))) return { ok: false, error: "Task not found" }
    const [e] = await tx.insert(events).values({ id, userId, taskId, ...row }).onConflictDoNothing().returning()
    if (!e) return { ok: true, id } // sent twice
    await googleStep(tx, steps, e.calendarId, { do: "insert", event: e })
    await setReminders(tx, userId, e.id, v.data.reminders)
    await syncEventReminders(tx, e.id, tz)
    refresh()
    return { ok: true, id: e.id }
  })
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

const OTHER_CALENDAR = { ok: false as const, error: "An event can't move to or from a Google calendar. Add it there as a new event.", field: "calendarId" }
const FIXED_DAYS = { ok: false as const, error: "This event repeats on fixed days. To move it to another day, pick another option under Repeat.", field: "startDate" }

/** AG-01/05/06/07 */
export async function updateEvent(id: string, input: EventInput, scope: Scope, originalStart: string | null): Promise<Result> {
  const { userId, tz } = await context()
  const v = parse(input)
  if (!v.data) return v
  const nextId = randomUUID()
  return changeEvents<Result>(userId, tz, async (tx, steps) => {
    const cal = await ownCalendar(tx, v.data.calendarId)
    if (!cal) return { ok: false, error: "Calendar not found" }
    const t = await eventTarget(tx, id, scope, originalStart)
    if (!t.e) return { ok: false, error: t.error }
    const { e, original } = t
    if (cal.id !== e.calendarId && (cal.googleSynced || (await ownCalendar(tx, e.calendarId))?.googleSynced)) return OTHER_CALENDAR
    const row = toRow(v.data, tz, e)
    const zone = row.timeZone ?? tz // days and rules move in the zone the series repeats in
    const exceptions = original ? await tx.select().from(eventExceptions).where(eq(eventExceptions.eventId, e.id)) : []
    // the occurrence as the form showed it
    const x = exceptions.find((x) => x.originalStart.getTime() === original?.getTime())
    const start = x?.newStartsAt ?? original ?? e.startsAt
    const shown = {
      title: x?.newTitle ?? e.title,
      location: x?.newLocation ?? e.location,
      start,
      end: x?.newEndsAt ?? new Date(start.getTime() + e.endsAt.getTime() - e.startsAt.getTime()),
    }

    if (t.scope === "this" && original) {
      // AG-06 "Only this one": an exception; the series stays intact
      const change = { newStartsAt: row.startsAt, newEndsAt: row.endsAt, newTitle: row.title, newLocation: row.location, isCancelled: false }
      await tx
        .insert(eventExceptions)
        .values({ userId, eventId: e.id, originalStart: original, ...change })
        .onConflictDoUpdate({ target: [eventExceptions.eventId, eventExceptions.originalStart], set: change })
      await googleStep(tx, steps, e.calendarId, { do: "occurrence", event: e, originalStart: original, to: row })
      await syncEventReminders(tx, e.id, tz)
    } else if (t.scope === "following" && original) {
      // AG-06 "This and following": the old series ends, a new one starts here
      const rest = { ...e, recurrenceRule: restOfRule(e.recurrenceRule!, e.startsAt, original, zone) }
      const shift = daysBetween(wallClock(shown.start, zone).date, wallClock(row.startsAt, zone).date)
      const next = shiftRepeat(rest, row.recurrenceRule === e.recurrenceRule ? { ...row, recurrenceRule: rest.recurrenceRule } : row, shift)
      if (!next) return FIXED_DAYS
      await truncateSeries(tx, e, original, tz)
      const [n] = await tx.insert(events).values({ id: nextId, userId, ...next }).returning()
      await googleStep(tx, steps, e.calendarId, { do: "insert", event: n })
      const [cut] = await tx.select().from(events).where(eq(events.id, e.id))
      await googleStep(tx, steps, e.calendarId, { do: "change", before: e, after: cut })
      await setReminders(tx, userId, n.id, v.data.reminders)
      await syncEventReminders(tx, e.id, tz)
      await syncEventReminders(tx, n.id, tz)
    } else {
      // AG-06 "All events", or an event that doesn't repeat
      const edit = original ? seriesEdit(e, shown, row, zone) : { row, shift: 0 }
      if (!edit) return FIXED_DAYS
      const moved = edit.row.startsAt.getTime() !== e.startsAt.getTime()
      if (exceptions.length) {
        await tx.delete(eventExceptions).where(eq(eventExceptions.eventId, e.id))
        // another repeat makes them meaningless; otherwise they follow the series, and the opened one gets what was typed
        if (row.recurrenceRule === e.recurrenceRule)
          await tx.insert(eventExceptions).values(
            exceptions.map((o) => ({
              ...o,
              originalStart: moved ? moveKey(o.originalStart, edit.shift, edit.row.startsAt, zone) : o.originalStart,
              ...(o === x && !o.isCancelled && { newStartsAt: row.startsAt, newEndsAt: row.endsAt, newTitle: row.title, newLocation: row.location }),
            })),
          ).onConflictDoNothing()
      }
      const [after] = await tx.update(events).set(edit.row).where(eq(events.id, e.id)).returning()
      await googleStep(tx, steps, e.calendarId, { do: "change", before: e, after })
      await setReminders(tx, userId, e.id, v.data.reminders)
      await syncEventReminders(tx, e.id, tz)
    }
    refresh()
    return { ok: true }
  })
}

/** AG-06. `undo` puts it back with restoreEvent. */
export async function deleteEvent(id: string, scope: Scope, originalStart: string | null): Promise<Result & { undo?: string }> {
  const { userId, tz } = await context()
  return changeEvents<Result & { undo?: string }>(userId, tz, async (tx, steps) => {
    const r = await removeEvent(tx, userId, id, scope, originalStart, tz, steps)
    if (!r.undo) return { ok: false, error: r.error }
    refresh()
    return { ok: true, undo: signUndo(userId, r.undo) }
  })
}

/** AGD-05: Undo of deleteEvent. */
export async function restoreEvent(token: string): Promise<Result> {
  const { userId, tz } = await context()
  const undo = readUndo(userId, token)
  if (!undo) return { ok: false, error: "This event can't be restored" }
  return changeEvents<Result>(userId, tz, async (tx, steps) => {
    const r = await putBackEvent(tx, userId, undo, tz, steps)
    if (r.ok) refresh()
    return r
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

/** Deletes every event in it (confirmed in the UI), here only: Google keeps its own. The default calendar stays. */
export async function deleteCalendar(id: string): Promise<Result> {
  const { userId } = await context()
  const cal = await withUser(userId, (tx) => ownCalendar(tx, id))
  if (cal?.googleSynced && !cal.isDefault) await stopWatching(userId, cal)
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

const openTask = async (tx: Tx, id: string) =>
  z.uuid().safeParse(id).success ? (await tx.select().from(tasks).where(and(eq(tasks.id, id), eq(tasks.status, "open"), isNull(tasks.deletedAt))))[0] : undefined

/** AG-16: "Block time" opens the event form with the task's title and length in the first free slot, from `date` or today. */
export async function blockForm(taskId: string, date?: string): Promise<{ ok: true; form: EventForm; calendars: { id: string; name: string; tone: "brand" | "peach"; isDefault: boolean; isVisible: boolean }[] } | { ok: false; error: string }> {
  const { userId, tz } = await context()
  const now = new Date()
  const today = todayIn(tz, now)
  const day = date && z.iso.date().safeParse(date).success && date > today ? date : today
  return withUser(userId, async (tx) => {
    const t = await openTask(tx, taskId)
    if (!t) return { ok: false, error: "Task not found" }
    const cals = (await tx.select().from(calendars).orderBy(desc(calendars.isDefault), asc(calendars.createdAt))).filter(canAddTo)
    const minutes = t.estimateMinutes ?? 60
    const busy = await occurrencesBetween(tx, zonedToUtc(day, "00:00", tz), zonedToUtc(addDays(day, 8), "00:00", tz), tz)
    const start = freeSlot(busy, minutes, day, now, tz)
    const form = { ...newEventForm(cals[0]?.id ?? "", day, today, now, tz), title: t.title }
    const from = start ?? zonedToUtc(form.startDate, form.startTime, tz)
    const [s, e] = [from, new Date(from.getTime() + minutes * 60_000)].map((d) => wallClock(d, tz))
    return {
      ok: true,
      form: { ...form, startDate: s.date, startTime: s.time, endDate: e.date, endTime: e.time },
      calendars: cals.map(({ id, name, tone, isDefault, isVisible }) => ({ id, name, tone, isDefault, isVisible })),
    }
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

export async function syncCalendarNow(id: string): Promise<Result> {
  const { userId, tz } = await context()
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Calendar not found" }
  const cal = await withUser(userId, (tx) => ownCalendar(tx, id))
  const r = cal?.googleSynced ? await syncGoogleCalendar(userId, id, tz) : await syncIcsCalendar(userId, id, tz)
  refresh()
  return r
}

/** Keeps the imported events as they are, without further updates. */
export async function stopCalendarSync(id: string): Promise<Result> {
  const { userId } = await context()
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Calendar not found" }
  const cal = await withUser(userId, (tx) => ownCalendar(tx, id))
  if (!cal) return { ok: false, error: "Calendar not found" }
  await withUser(userId, (tx) => tx.update(calendars).set({ icsUrl: null, ...unpicked }).where(eq(calendars.id, id)))
  if (cal.googleSynced) await stopWatching(userId, cal)
  refresh()
  return { ok: true }
}
