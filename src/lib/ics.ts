// AG-11: a small iCalendar (RFC 5545) reader for one-way import of a Google Calendar secret address.
import { addDays, timeIn, todayIn, zonedToUtc } from "./dates"

/** A date (all-day when `time` is null) with the zone it was written in: "UTC", a TZID, or null (floating). */
export type IcsTime = { date: string; time: string | null; tz: string | null }
export type IcsEvent = {
  uid: string
  title: string
  location: string | null
  description: string | null
  start: IcsTime
  end: IcsTime | null
  durationMs: number | null
  rrule: string | null
  until: IcsTime | null
  exdates: IcsTime[]
  recurrenceId: IcsTime | null
  cancelled: boolean
}

const unescape = (v: string) => v.replace(/\\([nN,;\\])/g, (_, c: string) => (c === "n" || c === "N" ? "\n" : c))

function parseTime(value: string, params: Record<string, string>): IcsTime | null {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})\d{2}(Z)?)?$/.exec(value.trim())
  if (!m) return null
  const date = `${m[1]}-${m[2]}-${m[3]}`
  if (!m[4] || params.VALUE === "DATE") return { date, time: null, tz: null }
  return { date, time: `${m[4]}:${m[5]}`, tz: m[6] ? "UTC" : (params.TZID ?? null) }
}

function parseDuration(v: string) {
  const m = /^P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(v.trim())
  if (!m) return null
  const [w, d, h, min, s] = m.slice(1).map((x) => Number(x ?? 0))
  return ((((w * 7 + d) * 24 + h) * 60 + min) * 60 + s) * 1000
}

/** Every VEVENT in the file; unreadable events are skipped. */
export function parseIcs(text: string): IcsEvent[] {
  const lines = text.replace(/\r\n?/g, "\n").replace(/\n[ \t]/g, "").split("\n")
  const out: IcsEvent[] = []
  let cur: Partial<IcsEvent> | null = null
  let depth = 0 // VALARM etc. nested inside a VEVENT
  for (const line of lines) {
    if (line === "BEGIN:VEVENT") {
      cur = { exdates: [], cancelled: false, location: null, description: null, rrule: null, until: null, recurrenceId: null, end: null, durationMs: null }
      depth = 0
      continue
    }
    if (!cur) continue
    if (line.startsWith("BEGIN:")) depth++
    else if (line.startsWith("END:") && line !== "END:VEVENT") depth--
    else if (line === "END:VEVENT") {
      if (cur.uid && cur.start) out.push({ title: "", ...cur } as IcsEvent)
      cur = null
      continue
    }
    if (depth > 0) continue
    const colon = line.indexOf(":")
    if (colon < 0) continue
    const [name, ...rawParams] = line.slice(0, colon).split(";")
    const params = Object.fromEntries(rawParams.map((p) => p.split("=") as [string, string]).map(([k, v]) => [k.toUpperCase(), (v ?? "").replace(/^"|"$/g, "")]))
    const value = line.slice(colon + 1)
    switch (name.toUpperCase()) {
      case "UID":
        cur.uid = value.trim()
        break
      case "SUMMARY":
        cur.title = unescape(value).trim()
        break
      case "LOCATION":
        cur.location = unescape(value).trim() || null
        break
      case "DESCRIPTION":
        cur.description = unescape(value).trim() || null
        break
      case "DTSTART":
        cur.start = parseTime(value, params) ?? undefined
        break
      case "DTEND":
        cur.end = parseTime(value, params)
        break
      case "DURATION":
        cur.durationMs = parseDuration(value)
        break
      case "RRULE": {
        // UNTIL is kept apart (events.recurrence_until), the rest stays an RRULE for the rrule library
        const parts = value.split(";").filter(Boolean)
        const until = parts.find((p) => p.startsWith("UNTIL="))
        cur.until = until ? parseTime(until.slice(6), {}) : null
        cur.rrule = parts.filter((p) => !p.startsWith("UNTIL=")).join(";")
        break
      }
      case "EXDATE":
        for (const v of value.split(",")) {
          const t = parseTime(v, params)
          if (t) cur.exdates!.push(t)
        }
        break
      case "RECURRENCE-ID":
        cur.recurrenceId = parseTime(value, params)
        break
      case "STATUS":
        cur.cancelled = value.trim().toUpperCase() === "CANCELLED"
        break
    }
  }
  return out
}

const validZone = (tz: string) => {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz })
    return true
  } catch {
    return false
  }
}

/** An IcsTime as an instant; all-day and floating times use the user's zone, unknown TZIDs too. */
export function icsToUtc(t: IcsTime, userTz: string) {
  if (!t.time) return zonedToUtc(t.date, "00:00", userTz)
  if (t.tz === "UTC") return new Date(`${t.date}T${t.time}:00Z`)
  return zonedToUtc(t.date, t.time, t.tz && validZone(t.tz) ? t.tz : userTz)
}

/** AGD-01: the zone a series repeats in, when it isn't simply the user's (all-day, floating or unknown). */
export function icsZone(e: Pick<IcsEvent, "start" | "rrule">) {
  const { time, tz } = e.start
  return e.rrule && time && tz && validZone(tz) ? tz : null
}

/** Start and end for the events table (all-day ends at the next midnight, like events made in Lifo). */
export function icsRange(e: IcsEvent, userTz: string) {
  const allDay = !e.start.time
  const startsAt = icsToUtc(e.start, userTz)
  let endsAt = e.end ? icsToUtc(e.end, userTz) : e.durationMs ? new Date(startsAt.getTime() + e.durationMs) : null
  if (!endsAt || endsAt <= startsAt) endsAt = allDay ? zonedToUtc(addDays(e.start.date, 1), "00:00", userTz) : new Date(startsAt.getTime() + 3_600_000)
  return { allDay, startsAt, endsAt }
}

/** Only Google Calendar's secret iCal addresses are fetched (no other hosts, no redirects elsewhere). */
export function isGoogleIcsUrl(raw: string) {
  try {
    const u = new URL(raw.trim())
    return u.protocol === "https:" && u.hostname === "calendar.google.com" && u.pathname.startsWith("/calendar/ical/") && u.pathname.endsWith(".ics")
  } catch {
    return false
  }
}

/**
 * AGD-02: the last date a series can occur on in `tz`, the zone it repeats in (events.recurrence_until keeps a date, not a time).
 * A day the series ends on before the event's time of day doesn't count.
 */
export function icsUntil(e: Pick<IcsEvent, "start" | "until">, tz: string) {
  if (!e.until) return null
  if (!e.until.time) return e.until.date
  const end = icsToUtc(e.until, tz)
  const date = todayIn(tz, end)
  return timeIn(tz, end) < timeIn(tz, icsToUtc(e.start, tz)) ? addDays(date, -1) : date
}

/** The Google calendar a secret address belongs to: /calendar/ical/{calendar id}/private-…/basic.ics */
export function icsCalendarId(url: string) {
  try {
    return decodeURIComponent(new URL(url).pathname.split("/")[3])
  } catch {
    return null
  }
}
