import { describe, expect, it } from "vitest"
import { moveEvent } from "./move-event"

const e = { allDay: false, startDate: "2026-12-09", startTime: "10:00", endDate: "2026-12-09", endTime: "11:30" }
const span = (x: typeof e) => `${x.startDate} ${x.startTime} – ${x.endDate} ${x.endTime}`

describe("moveEvent (AI-03)", () => {
  it.each([
    ["a new time keeps the length", e, { startTime: "15:00" }, "2026-12-09 15:00 – 2026-12-09 16:30"],
    ["a new date keeps the time", e, { date: "2026-12-11" }, "2026-12-11 10:00 – 2026-12-11 11:30"],
    ["the length may cross midnight", e, { startTime: "23:00" }, "2026-12-09 23:00 – 2026-12-10 00:30"],
    ["a new end", e, { endTime: "12:00" }, "2026-12-09 10:00 – 2026-12-09 12:00"],
    ["an end past midnight", e, { startTime: "20:00", endTime: "01:00" }, "2026-12-09 20:00 – 2026-12-10 01:00"],
    ["an end before the start stays wrong, so the form's check refuses it", e, { endTime: "09:00" }, "2026-12-09 10:00 – 2026-12-09 09:00"],
    ["a night event moved to the evening", { ...e, startTime: "23:00", endDate: "2026-12-10", endTime: "01:00" }, { startTime: "21:00", endTime: "22:00" }, "2026-12-09 21:00 – 2026-12-09 22:00"],
  ])("%s", (_name, from, to, want) => expect(span(moveEvent(from, to))).toBe(want))

  it("moves all days of an all-day event, and a start time makes it an hour", () => {
    const trip = { ...e, allDay: true, endDate: "2026-12-11" }
    expect(moveEvent(trip, { date: "2026-12-20" })).toMatchObject({ allDay: true, startDate: "2026-12-20", endDate: "2026-12-22" })
    expect(moveEvent(trip, { startTime: "08:00" })).toMatchObject({ allDay: false, startDate: "2026-12-09", endDate: "2026-12-09", endTime: "09:00" })
  })
})
