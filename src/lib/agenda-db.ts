import { and, eq, gt, gte, inArray, isNotNull, isNull, lt, or, sql } from "drizzle-orm"
import type { Tx } from "@/db"
import { calendars, eventExceptions, eventReminders, events, notes, notifications, tasks } from "@/db/schema"
import { expand, isReadOnly, nearestOccurrence, wallClock } from "./agenda"
import type { EventUndo } from "./agenda-undo"
import { addDays, formatDue, todayIn } from "./dates"

export async function exceptionsOf(tx: Tx, eventIds: string[]) {
  return eventIds.length ? tx.select().from(eventExceptions).where(inArray(eventExceptions.eventId, eventIds)) : []
}

/** SRC-01: the local date to open an event on; undefined when it is gone. */
export async function eventDay(tx: Tx, id: string, from: Date, tz: string) {
  const [e] = await tx.select().from(events).where(eq(events.id, id))
  return e && wallClock(nearestOccurrence(e, await exceptionsOf(tx, [id]), from, tz), tz).date
}

/** Occurrences of events in visible calendars that overlap [from, to), with their calendar tone. */
export async function occurrencesBetween(tx: Tx, from: Date, to: Date, tz: string) {
  const rows = await tx
    .select({ event: events, tone: calendars.tone })
    .from(events)
    .innerJoin(calendars, eq(calendars.id, events.calendarId))
    .where(
      and(
        eq(calendars.isVisible, true),
        lt(events.startsAt, to),
        or(
          and(isNull(events.recurrenceRule), gt(events.endsAt, from)),
          // a week of slack for occurrences that started before the window
          and(
            isNotNull(events.recurrenceRule),
            or(isNull(events.recurrenceUntil), gte(events.recurrenceUntil, addDays(wallClock(from, tz).date, -7))),
          ),
        ),
      ),
    )
  const ids = rows.map((r) => r.event.id)
  const exceptions = await exceptionsOf(tx, ids)
  return rows.flatMap((r) => expand(r.event, exceptions, from, to, tz).map((o) => ({ ...o, ...r })))
}

const HORIZON_DAYS = 30

/**
 * AG-07: pending notifications for the next 30 days, rebuilt whenever the event changes.
 * The daily bills job calls this again for recurring events, so long series keep 30 days of reminders.
 */
export async function syncEventReminders(tx: Tx, eventId: string, tz: string) {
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

export type Scope = "all" | "this" | "following"

/** A calendar the user owns (RLS hides other users' calendars; FK checks alone would not). */
export async function ownCalendar(tx: Tx, id: string) {
  const [c] = await tx.select().from(calendars).where(eq(calendars.id, id))
  return c
}

type EventRecord = typeof events.$inferSelect
type OccurrenceState = { startsAt: Date; endsAt: Date; title: string; location: string | null } | "cancelled"

/** What one occurrence of a series is with this exception, or as the series has it without one. */
export function occurrenceState(e: EventRecord, originalStart: Date, x?: Pick<typeof eventExceptions.$inferSelect, "isCancelled" | "newStartsAt" | "newEndsAt" | "newTitle" | "newLocation"> | null): OccurrenceState {
  if (x?.isCancelled) return "cancelled"
  const startsAt = x?.newStartsAt ?? originalStart
  return { startsAt, endsAt: x?.newEndsAt ?? new Date(startsAt.getTime() + e.endsAt.getTime() - e.startsAt.getTime()), title: x?.newTitle ?? e.title, location: x?.newLocation ?? e.location }
}
/** What has to happen in Google Calendar before a change is saved here (google-write.ts). */
export type GoogleStep =
  | { do: "insert"; event: EventRecord }
  | { do: "change"; before: EventRecord; after: EventRecord }
  | { do: "occurrence"; event: EventRecord; originalStart: Date; to: OccurrenceState }
  | { do: "delete"; event: EventRecord }
  | { do: "restore"; event: EventRecord }
/** Filled while a change runs, with the Google calendar each step is for. Empty: the change is Lifo's own. */
export type GoogleSteps = (GoogleStep & { googleId: string })[]

/** Every change to an event names its step here; one in a Lifo calendar needs none. */
export async function googleStep(tx: Tx, steps: GoogleSteps, calendarId: string, step: GoogleStep) {
  const c = await ownCalendar(tx, calendarId)
  if (c?.googleSynced && c.googleId) steps.push({ ...step, googleId: c.googleId })
}

/** AGD-03: an event that may be changed here; the next sync would undo a change to a synced one. */
async function editable(tx: Tx, id: string) {
  const [r] = await tx.select({ e: events, c: calendars }).from(events).innerJoin(calendars, eq(calendars.id, events.calendarId)).where(eq(events.id, id))
  if (!r) return { error: "Event not found" }
  return isReadOnly(r.e, r.c) ? { error: "This event comes from Google Calendar. Change it there." } : { e: r.e }
}

/** The occurrence a "this"/"following" edit targets; "following" on the first one means the whole series. */
export async function eventTarget(tx: Tx, id: string, scope: Scope, originalStart: string | null) {
  const { e, error } = await editable(tx, id)
  if (!e) return { error }
  const original = originalStart ? new Date(originalStart) : null
  if (!e.recurrenceRule || !original || Number.isNaN(original.getTime())) return { e, scope: "all" as const, original: null }
  if (scope === "following" && original <= e.startsAt) return { e, scope: "all" as const, original }
  return { e, scope, original }
}

/** In the zone the series repeats in, like `recurrence_until`. */
const lastDayBefore = (e: typeof events.$inferSelect, original: Date, tz: string) => addDays(todayIn(e.timeZone ?? tz, original), -1)

/** End the series the day before `original` and drop (and return) the exceptions after it. */
export async function truncateSeries(tx: Tx, e: typeof events.$inferSelect, original: Date, tz: string) {
  await tx
    .update(events)
    .set({ recurrenceUntil: lastDayBefore(e, original, tz) })
    .where(eq(events.id, e.id))
  return tx.delete(eventExceptions).where(and(eq(eventExceptions.eventId, e.id), gte(eventExceptions.originalStart, original))).returning()
}

/** AG-06: delete one occurrence, the rest of a series, or the event. Returns what Undo needs. */
export async function removeEvent(
  tx: Tx,
  userId: string,
  id: string,
  scope: Scope,
  originalStart: string | null,
  tz: string,
  steps: GoogleSteps,
): Promise<{ undo: EventUndo; error?: undefined } | { undo?: undefined; error: string }> {
  const t = await eventTarget(tx, id, scope, originalStart)
  if (!t.e) return { error: t.error }
  const { e, original } = t
  let undo: EventUndo
  if (t.scope === "this" && original) {
    const [was] = await tx
      .select()
      .from(eventExceptions)
      .where(and(eq(eventExceptions.eventId, e.id), eq(eventExceptions.originalStart, original)))
    undo = { kind: "this", eventId: e.id, originalStart: original, was: was ?? null }
    const cancel = { isCancelled: true, newStartsAt: null, newEndsAt: null, newTitle: null, newLocation: null }
    await tx
      .insert(eventExceptions)
      .values({ userId, eventId: e.id, originalStart: original, ...cancel })
      .onConflictDoUpdate({ target: [eventExceptions.eventId, eventExceptions.originalStart], set: cancel })
    await googleStep(tx, steps, e.calendarId, { do: "occurrence", event: e, originalStart: original, to: "cancelled" })
  } else if (t.scope === "following" && original) {
    const exceptions = await truncateSeries(tx, e, original, tz)
    await googleStep(tx, steps, e.calendarId, { do: "change", before: e, after: { ...e, recurrenceUntil: lastDayBefore(e, original, tz) } })
    undo = { kind: "following", eventId: e.id, cut: lastDayBefore(e, original, tz), until: e.recurrenceUntil, exceptions }
  } else {
    undo = {
      kind: "all",
      event: e,
      exceptions: await tx.select().from(eventExceptions).where(eq(eventExceptions.eventId, e.id)),
      reminders: await tx.select().from(eventReminders).where(eq(eventReminders.eventId, e.id)),
      noteIds: (await tx.select({ id: notes.id }).from(notes).where(eq(notes.eventId, e.id))).map((n) => n.id),
      taskIds: (await tx.select({ id: tasks.id }).from(tasks).where(eq(tasks.eventId, e.id))).map((n) => n.id),
    }
    await tx.delete(events).where(eq(events.id, e.id))
    await googleStep(tx, steps, e.calendarId, { do: "delete", event: e })
  }
  await syncEventReminders(tx, e.id, tz)
  return { undo }
}

/** AG-16: the tasks these events plan time for. */
export async function tasksOf(tx: Tx, occurrences: { event: { taskId: string | null } }[]) {
  const ids = [...new Set(occurrences.flatMap((o) => o.event.taskId ?? []))]
  const rows = ids.length ? await tx.select({ id: tasks.id, title: tasks.title, status: tasks.status }).from(tasks).where(and(inArray(tasks.id, ids), isNull(tasks.deletedAt))) : []
  return new Map(rows.map((t) => [t.id, { id: t.id, title: t.title, done: t.status === "done" }]))
}

/** AG-16: deleting tasks takes the time planned for them with it; what has passed stays as events. Returns what Undo needs. */
export async function removeBlocks(tx: Tx, userId: string, taskIds: string[], tz: string, steps: GoogleSteps): Promise<EventUndo[]> {
  const blocks = await tx.select({ id: events.id }).from(events).where(and(inArray(events.taskId, taskIds), gte(events.startsAt, new Date()))).orderBy(events.id)
  const undo: EventUndo[] = []
  for (const b of blocks) {
    const r = await removeEvent(tx, userId, b.id, "all", null, tz, steps)
    if (r.undo) undo.push(r.undo) // one that can only be changed in Google stays
  }
  return undo
}

/** AGD-05: the reverse of removeEvent, unless the event changed since. Links find it again by its id. */
export async function putBackEvent(tx: Tx, userId: string, undo: EventUndo, tz: string, steps: GoogleSteps): Promise<{ ok: true } | { ok: false; error: string }> {
  const changed = { ok: false as const, error: "This event changed since then, so it can't be undone" }
  if (undo.kind === "all") {
    const { event } = undo
    if (!(await ownCalendar(tx, event.calendarId))) return { ok: false, error: "The calendar of this event was deleted" }
    const [back] = await tx.insert(events).values({ ...event, userId }).onConflictDoNothing().returning({ id: events.id })
    if (!back) return changed
    await googleStep(tx, steps, event.calendarId, { do: "restore", event })
    if (undo.exceptions.length) await tx.insert(eventExceptions).values(undo.exceptions)
    if (undo.reminders.length) await tx.insert(eventReminders).values(undo.reminders)
    // deleting set these to null; that was no edit, so neither is this
    if (undo.noteIds.length)
      await tx.update(notes).set({ eventId: event.id, updatedAt: sql`${notes.updatedAt}` }).where(and(inArray(notes.id, undo.noteIds), isNull(notes.eventId)))
    if (undo.taskIds.length)
      await tx.update(tasks).set({ eventId: event.id, updatedAt: sql`${tasks.updatedAt}` }).where(and(inArray(tasks.id, undo.taskIds), isNull(tasks.eventId)))
    await syncEventReminders(tx, event.id, tz)
    return { ok: true }
  }
  const { e, error } = await editable(tx, undo.eventId)
  if (!e) return { ok: false, error }
  if (undo.kind === "this") {
    const [gone] = await tx
      .delete(eventExceptions)
      .where(and(eq(eventExceptions.eventId, e.id), eq(eventExceptions.originalStart, undo.originalStart), eq(eventExceptions.isCancelled, true)))
      .returning({ id: eventExceptions.id })
    if (!gone) return changed
    if (undo.was) await tx.insert(eventExceptions).values(undo.was)
    await googleStep(tx, steps, e.calendarId, { do: "occurrence", event: e, originalStart: undo.originalStart, to: occurrenceState(e, undo.originalStart, undo.was) })
  } else {
    if (e.recurrenceUntil !== undo.cut) return changed
    await tx.update(events).set({ recurrenceUntil: undo.until }).where(eq(events.id, e.id))
    await googleStep(tx, steps, e.calendarId, { do: "change", before: e, after: { ...e, recurrenceUntil: undo.until } })
    if (undo.exceptions.length) await tx.insert(eventExceptions).values(undo.exceptions).onConflictDoNothing()
  }
  await syncEventReminders(tx, e.id, tz)
  return { ok: true }
}
