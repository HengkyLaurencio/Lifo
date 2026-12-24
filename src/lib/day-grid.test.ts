import { describe, expect, it } from "vitest"
import { formAt, lanes, shift, spanOn, stretch } from "./day-grid"

const at = (startDate: string, startTime: string, endDate: string, endTime: string) => ({ startDate, startTime, endDate, endTime })

describe("the hour grid (AG-17)", () => {
  it("shows the part of an event on the day, and moves only whole ones", () => {
    expect(spanOn("2026-12-22", at("2026-12-22", "09:15", "2026-12-22", "10:00"))).toEqual({ start: 555, end: 600, whole: true })
    expect(spanOn("2026-12-22", at("2026-12-22", "23:00", "2026-12-23", "00:00"))).toEqual({ start: 1380, end: 1440, whole: true })
    expect(spanOn("2026-12-22", at("2026-12-22", "23:00", "2026-12-23", "01:00"))).toEqual({ start: 1380, end: 1440, whole: false })
    expect(spanOn("2026-12-23", at("2026-12-22", "23:00", "2026-12-23", "01:00"))).toEqual({ start: 0, end: 60, whole: false })
  })
  it("goes back to a form, also up to midnight", () => {
    expect(formAt({ title: "A" }, "2026-12-31", 1380, 1440)).toEqual({ title: "A", ...at("2026-12-31", "23:00", "2027-01-01", "00:00") })
  })
  it("stays inside the day and never gets shorter than a step", () => {
    expect(shift({ start: 30, end: 90 }, -60)).toEqual({ start: 0, end: 60 })
    expect(shift({ start: 1320, end: 1410 }, 60)).toEqual({ start: 1350, end: 1440 })
    expect(stretch({ start: 60, end: 120 }, -90)).toEqual({ start: 60, end: 75 })
  })
  it("puts overlapping events side by side, and the next one over the full width again", () => {
    const r = lanes([{ id: "a", start: 0, end: 60 }, { id: "b", start: 30, end: 90 }, { id: "c", start: 60, end: 120 }, { id: "d", start: 120, end: 180 }])
    expect(r.map((x) => [x.id, x.lane, x.of])).toEqual([["a", 0, 2], ["b", 1, 2], ["c", 0, 2], ["d", 0, 1]])
  })
})
