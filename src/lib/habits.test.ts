import { describe, expect, it } from "vitest"
import { canTick, dayState, streak, weekCount } from "./habits"
import { WEEKDAYS } from "./repeat"

const daily = { days: [...WEEKDAYS], startsOn: "2026-12-01" }
const weekdays = { days: ["MO" as const, "TU" as const, "WE" as const, "TH" as const, "FR" as const], startsOn: "2026-12-01" }
const set = (...d: string[]) => new Set(d.map((x) => (x.length > 5 ? x : `2026-${x}`)))

describe("the streak", () => {
  // Dec 21, 2026 is a Monday
  it("skips days off, and today doesn't break it before it is done", () => {
    const done = set("12-17", "12-18")
    expect(streak(weekdays, done, "2026-12-21")).toBe(2)
    expect(streak(weekdays, set("12-17", "12-18", "12-21"), "2026-12-21")).toBe(3)
  })
  it("ends at a missed day; a tick on a day off doesn't help", () => {
    expect(streak(daily, set("12-18", "12-20", "12-21"), "2026-12-21")).toBe(2)
    expect(streak(weekdays, set("12-19", "12-20"), "2026-12-21")).toBe(0)
  })
  it("stops at the start, and goes on across the year", () => {
    expect(streak({ ...daily, startsOn: "2026-12-20" }, set("12-20", "12-21"), "2026-12-21")).toBe(2)
    expect(streak(daily, set("12-30", "12-31", "2027-01-01", "2027-01-02"), "2027-01-02")).toBe(4)
  })
})

describe("the week's count", () => {
  it("counts the scheduled days, for a week from Monday or Sunday", () => {
    const done = set("12-20", "12-21", "12-22")
    expect(weekCount(weekdays, done, "2026-12-21")).toEqual({ done: 2, total: 5 })
    expect(weekCount(daily, done, "2026-12-20")).toEqual({ done: 3, total: 7 })
  })
  it("leaves out days before the start", () => {
    expect(weekCount({ ...daily, startsOn: "2026-12-24" }, set("12-22", "12-24"), "2026-12-21")).toEqual({ done: 1, total: 4 })
  })
})

it("a day is done, missed, open, ahead or off", () => {
  const s = (d: string) => dayState(weekdays, set("12-19"), `2026-12-${d}`, "2026-12-21")
  expect(["18", "19", "20", "21", "22"].map(s)).toEqual(["missed", "done", "off", "open", "ahead"])
})

it("only today and the 7 days before can be ticked, from the start on", () => {
  const can = (d: string) => canTick({ startsOn: "2026-12-10" }, `2026-12-${d}`, "2026-12-21")
  expect(["13", "14", "21", "22"].map(can)).toEqual([false, true, true, false])
  expect(canTick({ startsOn: "2026-12-20" }, "2026-12-19", "2026-12-21")).toBe(false)
})
