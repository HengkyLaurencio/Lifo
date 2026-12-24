import { weekOf } from "./agenda"
import { addDays, daysBetween } from "./dates"

/** TY-19: on its last day the week that is ending, otherwise the one before (its first day). */
export function reviewWeek(today: string, weekStart: number) {
  const week = weekOf(today, weekStart)
  return daysBetween(week, today) === 6 ? week : addDays(week, -7)
}

/** The card on Today: from the last day of the week until it is reviewed, at most through the second day of the next one. */
export function showReview(today: string, weekStart: number, reviewed: string | null) {
  const day = daysBetween(weekOf(today, weekStart), today)
  return (day === 6 || day <= 1) && !isReviewed(reviewWeek(today, weekStart), reviewed)
}

export const isReviewed = (week: string, reviewed: string | null) => !!reviewed && reviewed >= week

/** "Weekly review · Dec 14 – 20" */
export function reviewTitle(week: string) {
  const f = (d: string, o: Intl.DateTimeFormatOptions) => new Date(`${d}T00:00Z`).toLocaleDateString("en-US", { ...o, timeZone: "UTC" })
  const end = addDays(week, 6)
  return `Weekly review · ${f(week, { month: "short", day: "numeric" })} – ${f(end, week.slice(0, 7) === end.slice(0, 7) ? { day: "numeric" } : { month: "short", day: "numeric" })}`
}
