import type { EventForm } from "@/app/(app)/agenda/agenda-client"
import { addDays } from "./dates"

// AG-17: the hour grid works in minutes since midnight of the day shown.

export const STEP = 15
export const DAY = 1440

export const snap = (minutes: number) => Math.round(minutes / STEP) * STEP
const minutesOf = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))
const timeOf = (m: number) => `${String(Math.floor((m % DAY) / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`

/** The part of an event that is on `date`. `whole`: all of it, so it can be moved within the day. */
export function spanOn(date: string, f: Pick<EventForm, "startDate" | "startTime" | "endDate" | "endTime">) {
  const start = f.startDate < date ? 0 : minutesOf(f.startTime)
  const end = f.endDate > date ? DAY : minutesOf(f.endTime)
  return { start, end, whole: f.startDate === date && (f.endDate === date || (f.endDate === addDays(date, 1) && f.endTime === "00:00")) }
}

export const formAt = <F extends object>(form: F, date: string, start: number, end: number) => ({
  ...form,
  startDate: date,
  startTime: timeOf(start),
  endDate: end >= DAY ? addDays(date, 1) : date,
  endTime: timeOf(end),
})

/** Moved by `by` minutes, kept inside the day. */
export function shift({ start, end }: { start: number; end: number }, by: number) {
  const d = Math.min(Math.max(by, -start), DAY - end)
  return { start: start + d, end: end + d }
}
/** The end moved by `by` minutes: at least one step long. */
export const stretch = ({ start, end }: { start: number; end: number }, by: number) => ({ start, end: Math.min(Math.max(end + by, start + STEP), DAY) })

/** Events that overlap share the width: `lane` of `of`. */
export function lanes<T extends { start: number; end: number }>(items: T[]): (T & { lane: number; of: number })[] {
  const out: (T & { lane: number; of: number })[] = []
  let group: (T & { lane: number; of: number })[] = []
  let ends: number[] = []
  const close = () => {
    for (const g of group) g.of = ends.length
    out.push(...group)
    group = []
    ends = []
  }
  for (const i of [...items].sort((a, b) => a.start - b.start || b.end - a.end)) {
    if (group.length && Math.max(...ends) <= i.start) close()
    const free = ends.findIndex((e) => e <= i.start)
    const lane = free < 0 ? ends.length : free
    ends[lane] = i.end
    group.push({ ...i, lane, of: 1 })
  }
  close()
  return out
}
