import { expect, test } from "vitest"
import { arcPoint, type DayEvent, eventsSummary, eventWhen, layoutDay } from "./day-arc"

const at = (h: number, m = 0) => h * 60 + m
const ev = (title: string, start: number, minutes = 60): DayEvent => ({ id: title, title, start, end: start + minutes })
const apart = (gap: number) => (a: number, b: number) => Math.abs(a - b) < gap
const wide = { max: 3, clash: apart(0.17) }

test("the arc runs from 06:00 to 20:00 with noon of the day at 13:00", () => {
  expect(arcPoint(at(6))).toEqual({ x: 0, y: 0 })
  expect(arcPoint(at(13))).toEqual({ x: 0.5, y: 1 })
  expect(arcPoint(at(20))).toEqual({ x: 1, y: 0 })
  // outside the arc: its ends
  expect(arcPoint(at(4))).toEqual(arcPoint(at(6)))
  expect(arcPoint(at(22))).toEqual(arcPoint(at(20)))
})

test("event times read like a person would say them, in en-US", () => {
  const now = at(10, 24)
  expect(eventWhen(ev("Dentist", at(10)), now)).toBe("Now, 36 min left")
  expect(eventWhen(ev("Lunch", at(13)), now)).toBe("1:00 PM")
  expect(eventWhen(ev("Call", at(10, 48)), now)).toBe("10:48 AM, in 24 min")
  expect(eventWhen(ev("Late show", at(21, 5)), now)).toBe("9:05 PM")
  expect(eventWhen({ id: "t", title: "Night train", start: -120, end: at(11) }, now)).toBe("Until 11:00 AM")
  expect(eventWhen(ev("Offsite", at(9), 270), now)).toBe("Now, 3 h 6 min left")
})

test("a normal day labels every event", () => {
  const { dots, labels } = layoutDay([ev("Movie", at(19, 30)), ev("Dentist", at(10)), ev("Lunch", at(13))], at(10, 24), wide)
  expect(dots).toHaveLength(3)
  expect(labels.map((l) => l.title)).toEqual(["Dentist", "Lunch", "Movie"])
})

test("close events share one label, and labels are never closer than the gap", () => {
  const { labels } = layoutDay([ev("Standup", at(9), 15), ev("Review", at(9, 30), 30), ev("Sync", at(10), 30), ev("Lunch", at(13))], at(8), wide)
  expect(labels.map((l) => [l.title, l.more])).toEqual([["Standup", 2], ["Lunch", 0]])
})

test("a busy day keeps all dots but at most `max` labels: now, next, then past", () => {
  const events = [7, 9, 11, 13, 15, 17, 19].map((h) => ev(`E${h}`, at(h), 30))
  const { dots, labels } = layoutDay(events, at(13, 10), { max: 3, clash: apart(0.1) })
  expect(dots).toHaveLength(7)
  expect(labels.map((l) => l.title)).toEqual(["E13", "E15", "E17"])
  for (const a of labels) for (const b of labels) if (a !== b) expect(Math.abs(a.x - b.x)).toBeGreaterThanOrEqual(0.1)
})

test("at night only what is still to come is labelled", () => {
  const { dots, labels } = layoutDay([ev("Lunch", at(13)), ev("Late show", at(22))], at(21), { ...wide, past: false })
  expect(dots).toHaveLength(2)
  expect(labels.map((l) => l.title)).toEqual(["Late show"])
  // at the end of the path, just above the mountains
  expect(labels[0].x).toBeCloseTo(0.97, 2)
})

test("no events: nothing to draw", () => {
  expect(layoutDay([], at(9), wide)).toEqual({ dots: [], labels: [] })
})

test("the summary counts what is left", () => {
  const day = [ev("A", at(9)), ev("B", at(13))]
  expect([eventsSummary([], 0), eventsSummary(day, at(8)), eventsSummary(day, at(11)), eventsSummary(day, at(15))]).toEqual([
    "no events",
    "2 events",
    "1 event to go",
    "all events done",
  ])
})
