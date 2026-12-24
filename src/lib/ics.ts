// AG-11: the repeat of a Google Calendar event, which comes as iCalendar (RFC 5545) lines.
import { addDays, timeIn, todayIn, zonedToUtc } from "./dates"

/** A date (all-day when `time` is null) with the zone it was written in: "UTC", a TZID, or null (floating). */
export type IcsTime = { date: string; time: string | null; tz: string | null }
export type IcsRepeat = { start: IcsTime; rrule: string | null; until: IcsTime | null; exdates: IcsTime[] }

function parseTime(value: string, params: Record<string, string>): IcsTime | null {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})\d{2}(Z)?)?$/.exec(value.trim())
  if (!m) return null
  const date = `${m[1]}-${m[2]}-${m[3]}`
  if (!m[4] || params.VALUE === "DATE") return { date, time: null, tz: null }
  return { date, time: `${m[4]}:${m[5]}`, tz: m[6] ? "UTC" : (params.TZID ?? null) }
}

/** RRULE and EXDATE lines; others are ignored. UNTIL is kept apart (events.recurrence_until), the rest stays an RRULE for the rrule library. */
export function parseRepeat(start: IcsTime, lines: string[]): IcsRepeat {
  const out: IcsRepeat = { start, rrule: null, until: null, exdates: [] }
  for (const line of lines) {
    const colon = line.indexOf(":")
    if (colon < 0) continue
    const [name, ...rawParams] = line.slice(0, colon).split(";")
    const params = Object.fromEntries(rawParams.map((p) => p.split("=") as [string, string]).map(([k, v]) => [k.toUpperCase(), (v ?? "").replace(/^"|"$/g, "")]))
    const value = line.slice(colon + 1)
    if (name.toUpperCase() === "RRULE") {
      const parts = value.split(";").filter(Boolean)
      const until = parts.find((p) => p.startsWith("UNTIL="))
      out.until = until ? parseTime(until.slice(6), {}) : null
      out.rrule = parts.filter((p) => !p.startsWith("UNTIL=")).join(";")
    } else if (name.toUpperCase() === "EXDATE")
      for (const v of value.split(",")) {
        const t = parseTime(v, params)
        if (t) out.exdates.push(t)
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
export function icsZone(e: Pick<IcsRepeat, "start" | "rrule">) {
  const { time, tz } = e.start
  return e.rrule && time && tz && validZone(tz) ? tz : null
}

/**
 * AGD-02: the last date a series can occur on in `tz`, the zone it repeats in (events.recurrence_until keeps a date, not a time).
 * A day the series ends on before the event's time of day doesn't count.
 */
export function icsUntil(e: Pick<IcsRepeat, "start" | "until">, tz: string) {
  if (!e.until) return null
  if (!e.until.time) return e.until.date
  const end = icsToUtc(e.until, tz)
  const date = todayIn(tz, end)
  return timeIn(tz, end) < timeIn(tz, icsToUtc(e.start, tz)) ? addDays(date, -1) : date
}
