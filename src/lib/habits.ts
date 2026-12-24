import { addDays, weekday } from "./dates"
import { type Weekday, WEEKDAYS } from "./repeat"

/** How far back a day can still be ticked. */
export const BACK_DAYS = 7

type Schedule = { days: Weekday[]; startsOn: string }

// shortcut: past days are judged by today's schedule; keep old schedules if habits ever change days often
export const scheduledOn = (h: Schedule, day: string) => day >= h.startsOn && h.days.includes(WEEKDAYS[weekday(day)])

/** HB-03: "4 of 5 this week". A tick on a day that isn't scheduled doesn't count. */
export function weekCount(h: Schedule, done: ReadonlySet<string>, week: string) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(week, i)).filter((d) => scheduledOn(h, d))
  return { done: days.filter((d) => done.has(d)).length, total: days.length }
}

/** HB-03: scheduled days in a row that were done, back from today. Today counts once it is done and breaks nothing before that. */
export function streak(h: Schedule, done: ReadonlySet<string>, today: string) {
  let n = 0
  for (let day = today; day >= h.startsOn; day = addDays(day, -1)) {
    if (!scheduledOn(h, day)) continue
    if (done.has(day)) n++
    else if (day !== today) break
  }
  return n
}

export type DayState = "done" | "missed" | "open" | "ahead" | "off"
/** What one day of a habit shows. "open": today or later today; "off": not scheduled. */
export function dayState(h: Schedule, done: ReadonlySet<string>, day: string, today: string): DayState {
  if (done.has(day)) return "done"
  if (!scheduledOn(h, day)) return "off"
  return day < today ? "missed" : day === today ? "open" : "ahead"
}

export const canTick = (h: Pick<Schedule, "startsOn">, day: string, today: string) => day <= today && day >= addDays(today, -BACK_DAYS) && day >= h.startsOn
