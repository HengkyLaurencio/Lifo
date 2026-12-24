// AG-11: a Google Calendar event as a Lifo row, and back. Pure, so both directions are tested without Google.
import { RRule } from "rrule"
import { wallClock } from "./agenda"
import { addDays, zonedToUtc } from "./dates"
import { icsRange, icsToUtc, icsUntil, icsZone, parseIcs } from "./ics"

export type GoogleTime = { date?: string | null; dateTime?: string | null; timeZone?: string | null }
export type GoogleEvent = {
  id: string
  iCalUID?: string
  status?: string
  etag?: string
  htmlLink?: string
  eventType?: string
  summary?: string
  location?: string
  description?: string
  start?: GoogleTime
  end?: GoogleTime
  recurrence?: string[]
  recurringEventId?: string
  originalStartTime?: GoogleTime
  organizer?: { self?: boolean }
  attendees?: { self?: boolean }[]
  locked?: boolean
}

/** Not plans of the user: a birthday from Contacts, or where they work that day. */
const SKIPPED = ["birthday", "workingLocation"]
export const isSkipped = (g: GoogleEvent) => SKIPPED.includes(g.eventType ?? "default")

export const googleInstant = (t: GoogleTime, tz: string) => (t.dateTime ? new Date(t.dateTime) : zonedToUtc(t.date!, "00:00", tz))

const icsStamp = (w: { date: string; time: string }) => `${w.date.replaceAll("-", "")}T${w.time.replace(":", "")}00`

/** A one-off event or a series; its changed occurrences come as events of their own (googleException). */
export function rowOfGoogle(g: GoogleEvent, tz: string) {
  if (!g.start || !(g.start.date || g.start.dateTime)) return null
  const allDay = !!g.start.date
  const startsAt = googleInstant(g.start, tz)
  const end = g.end && (g.end.date || g.end.dateTime) ? googleInstant(g.end, tz) : null
  const lines = g.recurrence ?? []
  const rules = lines.filter((l) => l.startsWith("RRULE")).length
  // the repeat goes through the iCal reader, so an imported and a synced series behave the same
  const zone = g.start.timeZone ?? "UTC"
  const start = allDay ? `DTSTART;VALUE=DATE:${g.start.date!.replaceAll("-", "")}` : `DTSTART;TZID=${zone}:${icsStamp(wallClock(startsAt, zone))}`
  const [e] = parseIcs(["BEGIN:VEVENT", "UID:x", start, ...lines, "END:VEVENT"].join("\n"))
  const { endsAt } = icsRange(e, tz)
  return {
    row: {
      title: (g.summary?.trim() || "(No title)").slice(0, 500),
      location: g.location?.slice(0, 500) || null,
      description: g.description?.slice(0, 10_000) || null,
      startsAt,
      endsAt: end && end > startsAt ? end : endsAt,
      allDay,
      recurrenceRule: e.rrule || null,
      recurrenceUntil: e.rrule ? icsUntil(e, icsZone(e) ?? tz) : null,
      timeZone: icsZone(e),
      externalSource: "google",
      externalId: g.id,
      etag: g.etag ?? null,
      googleLink: g.htmlLink ?? null,
      googleLocked:
        !!g.locked ||
        (g.eventType ?? "default") !== "default" ||
        !!g.attendees?.some((a) => !a.self) ||
        (!!g.organizer && !g.organizer.self) ||
        rules > 1 ||
        lines.some((l) => /^(RDATE|EXRULE)/.test(l)) ||
        // text Lifo had to cut would be saved back shorter
        (g.description?.length ?? 0) > 10_000,
    },
    skipped: e.exdates.map((x) => icsToUtc(x, tz)),
  }
}

/** One changed or cancelled occurrence of a series. */
export function exceptionOfGoogle(g: GoogleEvent, tz: string) {
  const cancelled = g.status === "cancelled"
  const moved = !cancelled && g.start && g.end
  return {
    originalStart: googleInstant(g.originalStartTime!, tz),
    isCancelled: cancelled,
    newStartsAt: moved ? googleInstant(g.start!, tz) : null,
    newEndsAt: moved ? googleInstant(g.end!, tz) : null,
    newTitle: cancelled ? null : (g.summary?.slice(0, 500) ?? null),
    newLocation: cancelled ? null : (g.location?.slice(0, 500) ?? null),
  }
}

export type EventRow = {
  title: string
  location: string | null
  description: string | null
  startsAt: Date
  endsAt: Date
  allDay: boolean
  recurrenceRule: string | null
  recurrenceUntil: string | null
  timeZone: string | null
}

const stamp = (d: Date) => d.toISOString().replace(/[-:]|\.\d{3}/g, "")

/** RRULE with its end. The standard allows COUNT or UNTIL, not both: whichever ends first stays. */
function recurrenceOf(r: EventRow, zone: string) {
  if (!r.recurrenceRule) return []
  const until = r.recurrenceUntil
  if (!until) return [`RRULE:${r.recurrenceRule}`]
  let rule = r.recurrenceRule
  if (/COUNT=/.test(rule)) {
    const w = wallClock(r.startsAt, zone)
    const last = new RRule({ ...RRule.parseString(rule), dtstart: new Date(`${w.date}T${w.time}:00Z`) }).all().at(-1)
    if (!last || last.toISOString().slice(0, 10) <= until) return [`RRULE:${rule}`]
    rule = rule.split(";").filter((p) => !p.startsWith("COUNT=")).join(";")
  }
  // the last second of that day in the zone the series repeats in
  const end = r.allDay ? until.replaceAll("-", "") : stamp(new Date(zonedToUtc(addDays(until, 1), "00:00", zone).getTime() - 1000))
  return [`RRULE:${rule};UNTIL=${end}`]
}

export function timeToGoogle(at: Date, allDay: boolean, zone: string): GoogleTime {
  // the other form is cleared, for an event that changes between timed and all day
  return allDay ? { date: wallClock(at, zone).date, dateTime: null, timeZone: null } : { date: null, dateTime: at.toISOString(), timeZone: zone }
}

export function googleOfRow(r: EventRow, tz: string) {
  const zone = r.allDay ? tz : (r.timeZone ?? tz)
  return {
    summary: r.title,
    location: r.location ?? "",
    description: r.description ?? "",
    start: timeToGoogle(r.startsAt, r.allDay, zone),
    end: timeToGoogle(r.endsAt, r.allDay, zone),
    recurrence: recurrenceOf(r, zone),
  }
}

/** Only what changed is sent, so Google keeps what Lifo doesn't show or had to simplify. */
export function googleChanges(before: EventRow, after: EventRow, tz: string) {
  const a = googleOfRow(before, tz)
  const b = googleOfRow(after, tz)
  return Object.fromEntries(Object.entries(b).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(a[k as keyof typeof a]))) as Partial<typeof b>
}
