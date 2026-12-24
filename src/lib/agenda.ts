import { RRule } from "rrule"
import type { EventForm } from "@/app/(app)/agenda/agenda-client"
import { addDays, daysBetween, timeIn, todayIn, weekday, zonedToUtc } from "./dates"
import { type FormFreq, type Freq, type Weekday, WEEKDAYS } from "./repeat"

// Recurrence (AG-05/06): RRULE is expanded on the wall clock of the user's time zone ("floating"
// dates in UTC), then each occurrence is turned back into a real instant, so a class at 9:00 AM
// stays at 9:00 AM across DST changes. A series imported from another time zone repeats on that zone's clock (AGD-01).

export type Series = {
  id: string
  title: string
  location: string | null
  startsAt: Date
  endsAt: Date
  allDay: boolean
  recurrenceRule: string | null
  recurrenceUntil: string | null
  timeZone?: string | null
}

export type Exception = {
  eventId: string
  originalStart: Date
  isCancelled: boolean
  newStartsAt: Date | null
  newEndsAt: Date | null
  newTitle: string | null
  newLocation: string | null
}

export type Occurrence = {
  eventId: string
  /** The start the rule gave this occurrence (identifies it for exceptions); null for one-off events. */
  originalStart: Date | null
  start: Date
  end: Date
  title: string
  location: string | null
  allDay: boolean
}

/** "YYYY-MM-DD" + "HH:MM" in a time zone. */
export function wallClock(instant: Date, tz: string) {
  return { date: todayIn(tz, instant), time: timeIn(tz, instant) }
}

const floating = (date: string, time: string) => new Date(`${date}T${time}:00Z`)
const floatingOf = (instant: Date, tz: string) => {
  const w = wallClock(instant, tz)
  return floating(w.date, w.time)
}

/** UI fields → RRULE (without DTSTART/UNTIL; the end of the series lives in `recurrence_until`). */
export function buildRule(freq: Freq, days: Weekday[]) {
  if (freq === "none") return null
  const byDay = freq === "weekly" && days.length ? `;BYDAY=${WEEKDAYS.filter((d) => days.includes(d)).join(",")}` : ""
  return `FREQ=${freq.toUpperCase()}${byDay}`
}

/**
 * RRULE → UI fields; a weekly rule without BYDAY repeats on the start's weekday. A rule the form has no
 * fields for (every 2 weeks, 5 times, the first Monday) is "custom".
 */
export function parseRule(rule: string | null, startDate: string): { freq: FormFreq; days: Weekday[] } {
  const own = [WEEKDAYS[weekday(startDate)]]
  if (!rule) return { freq: "none", days: own }
  const freq = rule.match(/FREQ=(\w+)/)?.[1].toLowerCase() as Freq
  const byDay = rule.match(/BYDAY=([^;]+)/)?.[1].split(",")
  const days = byDay ? WEEKDAYS.filter((d) => byDay.includes(d)) : own
  const plain = rule.split(";").every((p) => /^(FREQ=(DAILY|WEEKLY|MONTHLY|YEARLY)|INTERVAL=1|WKST=\w+|)$/.test(p) || (freq === "weekly" && p.startsWith("BYDAY=") && days.length === byDay?.length))
  return plain ? { freq, days } : { freq: "custom", days: own }
}

/** The rule to save: the event's own rule, as it was written, unless the repeat fields changed. */
export function keptRule(rule: string | null, startDate: string, freq: FormFreq, days: Weekday[]) {
  const was = parseRule(rule, startDate)
  if (freq === "custom" || (freq === was.freq && (freq !== "weekly" || was.days.join() === WEEKDAYS.filter((d) => days.includes(d)).join()))) return rule
  return buildRule(freq, days)
}

/** The form's repeat fields for an event. "Mondays" in another time zone can be Tuesdays here, so such a rule is "custom" too. */
export function parseEventRule(e: Pick<Series, "recurrenceRule" | "startsAt" | "timeZone">, tz: string): { freq: FormFreq; days: Weekday[] } {
  const rule = parseRule(e.recurrenceRule, wallClock(e.startsAt, tz).date)
  return e.recurrenceRule && e.timeZone && e.timeZone !== tz ? { ...rule, freq: "custom" } : rule
}

/** The rule to save for an edited event, with the zone it repeats in: a new rule is in the user's own. */
export function keptRepeat(e: Pick<Series, "recurrenceRule" | "startsAt" | "timeZone">, tz: string, freq: FormFreq, days: Weekday[]) {
  if (freq !== "custom" && parseEventRule(e, tz).freq === "custom") return { recurrenceRule: buildRule(freq, days), timeZone: null }
  const recurrenceRule = keptRule(e.recurrenceRule, wallClock(e.startsAt, tz).date, freq, days)
  return { recurrenceRule, timeZone: (recurrenceRule === e.recurrenceRule && e.timeZone) || null }
}

/** "Every 2 weeks for 5 times" */
export function ruleText(rule: string) {
  // the library leaves BYSETPOS out of its words
  if (rule.includes("BYSETPOS")) return "Custom repeat"
  const text = new RRule(RRule.parseString(rule)).toText()
  return text[0].toUpperCase() + text.slice(1)
}

/** The rule for a series that goes on from the occurrence at `original`: "5 times" becomes the times that are left. */
export function restOfRule(rule: string, startsAt: Date, original: Date, tz: string) {
  const count = Number(rule.match(/COUNT=(\d+)/)?.[1] ?? 0)
  if (!count) return rule
  const to = floatingOf(original, tz)
  const before = new RRule({ ...RRule.parseString(rule), dtstart: floatingOf(startsAt, tz) }).between(floatingOf(startsAt, tz), to, true).filter((d) => d < to).length
  return rule.replace(/COUNT=\d+/, `COUNT=${Math.max(1, count - before)}`)
}

/** The same rule with its weekdays moved by `days`; null when it is tied to days that can't just move (the first Monday, the 15th). */
export function shiftRule(rule: string, days: number) {
  const parts = rule.split(";")
  const byDay = parts.find((p) => p.startsWith("BYDAY="))?.slice(6).split(",") ?? []
  const idx = byDay.map((d) => WEEKDAYS.indexOf(d as Weekday))
  const everyWeek = !/INTERVAL=(?!1(;|$))/.test(rule)
  if (parts.some((p) => /^BY(?!DAY=)/.test(p)) || (byDay.length && !rule.includes("FREQ=WEEKLY")) || idx.includes(-1) || (byDay.length > 1 && !everyWeek)) return null
  const moved = new Set(idx.map((i) => (((i + days) % 7) + 7) % 7))
  return parts.map((p) => (p.startsWith("BYDAY=") ? `BYDAY=${WEEKDAYS.filter((_, i) => moved.has(i)).join(",")}` : p)).join(";")
}

type SeriesRow = Omit<Series, "id">

/** The repeat of a series whose events move by `shift` days; one that was changed by hand is taken as it is. Null: shiftRule can't. */
export function shiftRepeat<R extends SeriesRow>(s: SeriesRow, row: R, shift: number): R | null {
  if (!shift || !row.recurrenceRule || row.recurrenceRule !== s.recurrenceRule) return row
  const recurrenceRule = shiftRule(row.recurrenceRule, shift)
  const { recurrenceUntil: until } = row
  return recurrenceRule === null ? null : { ...row, recurrenceRule, recurrenceUntil: until && until === s.recurrenceUntil ? addDays(until, shift) : until }
}

/**
 * AGD-06 "All events": an edit made on one occurrence (`row`, opened as `shown`), as a change to the whole series.
 * The series keeps its own first date, moved by as many days as the occurrence was.
 */
export function seriesEdit<R extends SeriesRow>(s: SeriesRow, shown: Pick<Occurrence, "title" | "location" | "start" | "end">, row: R, tz: string) {
  const start = wallClock(row.startsAt, tz)
  const end = wallClock(row.endsAt, tz)
  const shift = daysBetween(wallClock(shown.start, tz).date, start.date)
  if (!row.recurrenceRule) return { row, shift }
  const next = shiftRepeat(s, row, shift)
  if (!next) return null
  const first = addDays(wallClock(s.startsAt, tz).date, shift)
  const sameTime = row.startsAt.getTime() === shown.start.getTime() && row.endsAt.getTime() === shown.end.getTime() && row.allDay === s.allDay
  return {
    shift,
    row: {
      ...next,
      // a changed occurrence has its own title, place and time: only what was edited now goes to the others
      title: row.title === shown.title ? s.title : row.title,
      location: row.location === shown.location ? s.location : row.location,
      startsAt: sameTime ? s.startsAt : zonedToUtc(first, start.time, tz),
      endsAt: sameTime ? s.endsAt : zonedToUtc(addDays(first, daysBetween(start.date, end.date)), end.time, tz),
    },
  }
}

/** Exceptions are keyed by the start their rule gave; when the series moves, cancelled and changed events must move their key along. */
export function moveKey(originalStart: Date, shift: number, startsAt: Date, tz: string) {
  return zonedToUtc(addDays(wallClock(originalStart, tz).date, shift), wallClock(startsAt, tz).time, tz)
}

type EventSource = { externalSource: string | null; googleLocked: boolean }
type CalendarSource = { icsUrl: string | null; googleSynced: boolean; googleWritable: boolean }

/** AGD-03: an event that can only be changed in Google Calendar: imported by address, in a calendar the user can only view, or with guests. */
export const isReadOnly = (e: EventSource, c: CalendarSource) => (c.googleSynced ? !c.googleWritable || e.googleLocked : e.externalSource === "ics" && !!c.icsUrl)

/** A calendar new events can go in. One imported by address counts: a sync leaves events added here alone. */
export const canAddTo = (c: Pick<CalendarSource, "googleSynced" | "googleWritable">) => !c.googleSynced || c.googleWritable

/** Occurrences of one event that overlap [from, to). */
export function expand(s: Series, exceptions: Exception[], from: Date, to: Date, tz: string): Occurrence[] {
  const overlaps = (start: Date, end: Date) => start < to && end > from
  const base = { eventId: s.id, title: s.title, location: s.location, allDay: s.allDay }
  if (!s.recurrenceRule) {
    return overlaps(s.startsAt, s.endsAt) ? [{ ...base, originalStart: null, start: s.startsAt, end: s.endsAt }] : []
  }
  const duration = s.endsAt.getTime() - s.startsAt.getTime()
  const zone = s.timeZone ?? tz
  const rule = new RRule({
    ...RRule.parseString(s.recurrenceRule),
    dtstart: floatingOf(s.startsAt, zone),
    until: s.recurrenceUntil ? floating(s.recurrenceUntil, "23:59") : null,
  })
  const own = exceptions.filter((e) => e.eventId === s.id)
  const changed = new Set(own.map((e) => e.originalStart.getTime()))
  const day = 86_400_000
  const out: Occurrence[] = []
  for (const f of rule.between(new Date(floatingOf(from, zone).getTime() - duration - day), new Date(floatingOf(to, zone).getTime() + day), true)) {
    const iso = f.toISOString()
    const start = zonedToUtc(iso.slice(0, 10), iso.slice(11, 16), zone)
    const end = new Date(start.getTime() + duration)
    if (!changed.has(start.getTime()) && overlaps(start, end)) out.push({ ...base, originalStart: start, start, end })
  }
  for (const e of own) {
    if (e.isCancelled) continue
    const start = e.newStartsAt ?? e.originalStart
    const end = e.newEndsAt ?? new Date(start.getTime() + duration)
    if (overlaps(start, end))
      out.push({ ...base, originalStart: e.originalStart, start, end, title: e.newTitle ?? s.title, location: e.newLocation ?? s.location })
  }
  return out.sort((a, b) => a.start.getTime() - b.start.getTime())
}

/** SRC-01: when the event happens next, seen from `from` (now counts); its last time when it is over. */
export function nearestOccurrence(s: Series, exceptions: Exception[], from: Date, tz: string): Date {
  if (!s.recurrenceRule) return s.startsAt
  // a short look first: most series repeat within weeks; 8 years reaches the next Feb 29
  for (const days of [40, 400, 2930]) {
    const [next] = expand(s, exceptions, from, new Date(from.getTime() + days * 86_400_000), tz)
    if (next) return next.start
  }
  return expand(s, exceptions, s.startsAt, from, tz).at(-1)?.start ?? s.startsAt
}

/** Local dates an occurrence touches (AG: events crossing midnight show on both days). */
export function daysOf(o: Pick<Occurrence, "start" | "end">, tz: string) {
  const last = todayIn(tz, new Date(o.end.getTime() - 1))
  const days: string[] = []
  for (let d = todayIn(tz, o.start); d <= last && days.length < 366; d = addDays(d, 1)) days.push(d)
  return days
}

/** First day of the week containing `date`; weekStart 1 = Monday … 7 = Sunday (ISO). */
export function weekOf(date: string, weekStart: number) {
  const back = (weekday(date) - (weekStart % 7) + 7) % 7
  return addDays(date, -back)
}

const QUARTER = 15 * 60_000

/** AG-16: the first gap of `minutes` between 08:00 and 20:00, on `date` or up to 7 days later. null: none. */
export function freeSlot(busy: Pick<Occurrence, "start" | "end" | "allDay">[], minutes: number, date: string, now: Date, tz: string) {
  const taken = busy.filter((b) => !b.allDay).sort((a, b) => a.start.getTime() - b.start.getTime())
  for (let i = 0; i <= 7; i++) {
    const day = addDays(date, i)
    const last = zonedToUtc(day, "20:00", tz).getTime() - minutes * 60_000
    let at = Math.max(zonedToUtc(day, "08:00", tz).getTime(), Math.ceil(now.getTime() / QUARTER) * QUARTER)
    for (const b of taken) if (b.end.getTime() > at && b.start.getTime() < at + minutes * 60_000) at = Math.ceil(b.end.getTime() / QUARTER) * QUARTER
    if (at <= last) return new Date(at)
  }
  return null
}

/** A new event on `date`: the next full hour today, 9:00 AM on other days. */
export function newEventForm(calendarId: string, date: string, today: string, now: Date, tz: string): EventForm {
  const hour = date === today ? Math.min(Number(wallClock(now, tz).time.slice(0, 2)) + 1, 23) : 9
  const pad = (h: number) => `${String(h).padStart(2, "0")}:00`
  return {
    title: "",
    location: "",
    description: "",
    calendarId,
    allDay: false,
    startDate: date,
    startTime: pad(hour),
    endDate: hour === 23 ? addDays(date, 1) : date,
    endTime: pad((hour + 1) % 24),
    freq: "none",
    days: parseRule(null, date).days,
    until: "",
    reminders: [15],
  }
}
