import { and, eq, gt, gte, inArray, isNotNull, isNull, lt, or } from "drizzle-orm"
import type { Tx } from "@/db"
import { calendars, eventExceptions, eventReminders, events, notifications } from "@/db/schema"
import { expand, wallClock } from "./agenda"
import { addDays, formatDue, todayIn } from "./dates"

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
  const exceptions = ids.length ? await tx.select().from(eventExceptions).where(inArray(eventExceptions.eventId, ids)) : []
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
