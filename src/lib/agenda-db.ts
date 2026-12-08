import { and, eq, gt, gte, inArray, isNotNull, isNull, lt, or } from "drizzle-orm"
import type { Tx } from "@/db"
import { calendars, eventExceptions, events } from "@/db/schema"
import { expand, wallClock } from "./agenda"
import { addDays } from "./dates"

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
