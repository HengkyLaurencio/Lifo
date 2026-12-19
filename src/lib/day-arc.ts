import { formatTime } from "./dates"

// The sun's path on Today is a timeline from 06:00 to 20:00. x is linear in time; y follows the arc.
export const ARC_START = 6 * 60
export const ARC_END = 20 * 60

/** Minutes since midnight, in the user's time zone. `start` < 0: began before today; `end` > 1440: ends after today. */
export type DayEvent = { id: string; title: string; start: number; end: number }
export type ArcDot = { x: number; y: number; past: boolean }
export type ArcLabel = ArcDot & { id: string; title: string; when: string; more: number; now: boolean }

/** Where a time sits on the arc: x 0–1 from left to right, y 0 (horizon) to 1 (noon); times outside the arc go to its ends. */
export function arcPoint(minutes: number) {
  const x = (Math.min(Math.max(minutes, ARC_START), ARC_END) - ARC_START) / (ARC_END - ARC_START)
  return { x, y: Math.sqrt(1 - (2 * x - 1) ** 2) }
}

// 25 minutes in from each end: lower down the mountains would hide the dot
const eventPoint = (minutes: number) => arcPoint(Math.min(Math.max(minutes, ARC_START + 25), ARC_END - 25))

const clock = (m: number) => formatTime(`${Math.floor((((m % 1440) + 1440) % 1440) / 60)}:${((m % 60) + 60) % 60}`)
const span = (m: number) => (m < 60 ? `${m} min` : m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m / 60} h`)

/** "Now, 36 min left", "7:30 PM, in 24 min", "1:00 PM", "Until 10:00 AM". */
export function eventWhen(e: DayEvent, now: number) {
  if (e.start <= now && now < e.end) return e.start < 0 ? (e.end > 1440 ? "Now" : `Until ${clock(e.end)}`) : `Now, ${span(e.end - now)} left`
  const wait = e.start - now
  return wait > 0 && wait <= 60 ? `${clock(e.start)}, in ${span(wait)}` : clock(e.start)
}

/**
 * Dots for every event and a few labels that never touch: `clash` says whether labels at two x positions would.
 * What is on now comes first, then what is next; past events only fill what is left. Events that clash with a label are counted on it ("Standup +2").
 */
export function layoutDay(events: DayEvent[], now: number, { max, clash, past = true }: { max: number; clash: (a: number, b: number) => boolean; past?: boolean }) {
  const sorted = [...events].sort((a, b) => a.start - b.start || a.end - b.end)
  const isPast = (e: DayEvent) => e.end <= now
  const dots: ArcDot[] = sorted.map((e) => ({ ...eventPoint(e.start), past: isPast(e) }))
  const rank = (e: DayEvent) => (isPast(e) ? 2 : e.start <= now ? 0 : 1)
  const queue = sorted
    .filter((e) => past || !isPast(e))
    .sort((a, b) => rank(a) - rank(b) || (rank(a) === 2 ? b.start - a.start : a.start - b.start))
  const picked: { e: DayEvent; x: number; more: number }[] = []
  for (const e of queue) {
    const { x } = eventPoint(e.start)
    const near = picked.find((p) => clash(p.x, x))
    if (near) near.more++
    else if (picked.length < max) picked.push({ e, x, more: 0 })
  }
  const labels: ArcLabel[] = picked.map(({ e, more }) => ({
    ...eventPoint(e.start),
    id: e.id,
    title: e.title,
    more,
    when: eventWhen(e, now),
    now: e.start <= now && now < e.end,
    past: isPast(e),
  }))
  return { dots, labels }
}

/** The events part of the summary line (TY-02). */
export function eventsSummary(events: { end: number }[], now: number) {
  const n = events.length
  if (!n) return "no events"
  const left = events.filter((e) => e.end > now).length
  if (!left) return n === 1 ? "event done" : "all events done"
  return left === n ? `${n} event${n === 1 ? "" : "s"}` : `${left} event${left === 1 ? "" : "s"} to go`
}
