import "server-only"
import { and, eq, inArray, isNotNull, notInArray, sql } from "drizzle-orm"
import { withUser } from "@/db"
import { calendars, eventExceptions, events } from "@/db/schema"
import { icsRange, icsToUtc, isGoogleIcsUrl, parseIcs } from "./ics"

const MAX_BYTES = 2_000_000
const MAX_EVENTS = 2000
const KEEP_PAST_MS = 180 * 86_400_000

/** Fetch the file: Google's host only, 10 s, 2 MB. */
async function fetchIcs(url: string) {
  if (!isGoogleIcsUrl(url)) throw new Error("Use the secret address in iCal format from Google Calendar")
  const res = await fetch(url, { signal: AbortSignal.timeout(10_000), redirect: "error", cache: "no-store" })
  if (!res.ok) throw new Error(res.status === 404 ? "Google Calendar doesn't know this address anymore" : "Google Calendar didn't answer")
  if (Number(res.headers.get("content-length") ?? 0) > MAX_BYTES) throw new Error("This calendar is too big to import")
  const text = await res.text()
  if (text.length > MAX_BYTES) throw new Error("This calendar is too big to import")
  if (!text.includes("BEGIN:VCALENDAR")) throw new Error("That address didn't return a calendar")
  return text
}

/**
 * AG-11: one-way import into a Lifo calendar. Events are matched by their iCal UID, so a sync updates
 * them in place; events removed in Google disappear here too. Changes made in Lifo are overwritten.
 */
export async function syncIcsCalendar(userId: string, calendarId: string, tz: string): Promise<{ ok: true; count: number } | { ok: false; error: string }> {
  const [cal] = await withUser(userId, (tx) => tx.select().from(calendars).where(eq(calendars.id, calendarId)))
  if (!cal?.icsUrl) return { ok: false, error: "Calendar not found" }
  let text: string
  try {
    text = await fetchIcs(cal.icsUrl)
  } catch (e) {
    return { ok: false, error: e instanceof Error && !/fetch failed|aborted|timeout/i.test(e.message) ? e.message : "Google Calendar didn't answer" }
  }
  const all = parseIcs(text)
  const since = Date.now() - KEEP_PAST_MS
  const masters = all
    .filter((e) => !e.recurrenceId && !e.cancelled)
    .map((e) => ({ e, ...icsRange(e, tz) }))
    .filter((x) => x.e.rrule || x.endsAt.getTime() > since)
    .slice(0, MAX_EVENTS)
  const overrides = all.filter((e) => e.recurrenceId)

  const count = await withUser(userId, async (tx) => {
    const ids = new Map<string, string>()
    for (let i = 0; i < masters.length; i += 200) {
      const rows = masters.slice(i, i + 200).map(({ e, allDay, startsAt, endsAt }) => ({
        userId,
        calendarId,
        title: (e.title || "(No title)").slice(0, 500),
        location: e.location?.slice(0, 500) ?? null,
        description: e.description?.slice(0, 10_000) ?? null,
        startsAt,
        endsAt,
        allDay,
        recurrenceRule: e.rrule || null,
        recurrenceUntil: e.rrule ? e.until : null,
        externalSource: "ics",
        externalId: e.uid.slice(0, 500),
      }))
      const saved = await tx
        .insert(events)
        .values(rows)
        .onConflictDoUpdate({
          target: [events.calendarId, events.externalId],
          targetWhere: isNotNull(events.externalId),
          set: {
            title: sql`excluded.title`,
            location: sql`excluded.location`,
            description: sql`excluded.description`,
            startsAt: sql`excluded.starts_at`,
            endsAt: sql`excluded.ends_at`,
            allDay: sql`excluded.all_day`,
            recurrenceRule: sql`excluded.recurrence_rule`,
            recurrenceUntil: sql`excluded.recurrence_until`,
            updatedAt: new Date(),
          },
        })
        .returning({ id: events.id, externalId: events.externalId })
      for (const r of saved) ids.set(r.externalId!, r.id)
    }
    // gone from Google → gone here
    await tx
      .delete(events)
      .where(and(eq(events.calendarId, calendarId), eq(events.externalSource, "ics"), ids.size ? notInArray(events.id, [...ids.values()]) : undefined))
    // EXDATE and moved/cancelled single occurrences become exceptions, rebuilt on every sync
    const recurring = masters.filter((m) => m.e.rrule && ids.has(m.e.uid))
    if (recurring.length) await tx.delete(eventExceptions).where(inArray(eventExceptions.eventId, recurring.map((m) => ids.get(m.e.uid)!)))
    const exceptions = new Map<string, typeof eventExceptions.$inferInsert>()
    for (const m of recurring)
      for (const x of m.e.exdates) {
        const originalStart = icsToUtc(x, tz)
        exceptions.set(`${m.e.uid}|${originalStart.getTime()}`, { userId, eventId: ids.get(m.e.uid)!, originalStart, isCancelled: true })
      }
    for (const o of overrides) {
      const eventId = ids.get(o.uid)
      if (!eventId || !o.recurrenceId) continue
      const originalStart = icsToUtc(o.recurrenceId, tz)
      const r = icsRange(o, tz)
      exceptions.set(`${o.uid}|${originalStart.getTime()}`, {
        userId,
        eventId,
        originalStart,
        isCancelled: o.cancelled,
        newStartsAt: o.cancelled ? null : r.startsAt,
        newEndsAt: o.cancelled ? null : r.endsAt,
        newTitle: o.title || null,
        newLocation: o.location,
      })
    }
    const rows = [...exceptions.values()]
    for (let i = 0; i < rows.length; i += 200) await tx.insert(eventExceptions).values(rows.slice(i, i + 200)).onConflictDoNothing()
    await tx.update(calendars).set({ syncedAt: new Date() }).where(eq(calendars.id, calendarId))
    return ids.size
  })
  return { ok: true, count }
}
