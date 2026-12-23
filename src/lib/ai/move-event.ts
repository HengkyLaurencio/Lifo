import type { EventInput } from "@/app/(app)/agenda/actions"
import { addDays, daysBetween } from "../dates"

type When = Pick<EventInput, "allDay" | "startDate" | "startTime" | "endDate" | "endTime">

const HOUR = 3_600_000
const at = (date: string, time: string) => Date.parse(`${date}T${time}:00Z`)

/**
 * AI-03: a new date or time for an event, on the wall clock. Its length stays unless a new end is given;
 * an all-day event that gets a start time lasts an hour. An end before the start means past midnight (at most 12 hours).
 */
export function moveEvent<T extends When>(e: T, to: { date?: string; startTime?: string; endTime?: string }): T {
  const startDate = to.date ?? e.startDate
  if (e.allDay && !to.startTime) return { ...e, startDate, endDate: addDays(e.endDate, daysBetween(e.startDate, startDate)) }
  const startTime = to.startTime ?? e.startTime
  const start = at(startDate, startTime)
  const length = e.allDay ? HOUR : at(e.endDate, e.endTime) - at(e.startDate, e.startTime)
  let end = start + length
  if (to.endTime) {
    end = at(addDays(startDate, length < 24 * HOUR ? 0 : daysBetween(e.startDate, e.endDate)), to.endTime)
    if (end <= start && end + 24 * HOUR - start <= 12 * HOUR) end += 24 * HOUR
  }
  const iso = new Date(end).toISOString()
  return { ...e, allDay: false, startDate, startTime, endDate: iso.slice(0, 10), endTime: iso.slice(11, 16) }
}
