import { describe, expect, it } from "vitest"
import { buildRule, daysOf, expand, formatDuration, parseRule, weekOf, type Series } from "./agenda"
import { zonedToUtc } from "./dates"

const tz = "Asia/Jakarta"
const at = (date: string, time: string, zone = tz) => zonedToUtc(date, time, zone)

const weekly: Series = {
  id: "e1",
  title: "Algorithms class",
  location: "Room 204",
  startsAt: at("2026-12-08", "09:00"), // a Tuesday
  endsAt: at("2026-12-08", "10:40"),
  allDay: false,
  recurrenceRule: "FREQ=WEEKLY",
  recurrenceUntil: null,
}

describe("expand", () => {
  it("shows a weekly event correctly for the next 52 weeks", () => {
    const occ = expand(weekly, [], at("2026-12-08", "00:00"), at("2027-12-07", "00:00"), tz)
    expect(occ).toHaveLength(52)
    occ.forEach((o, i) => {
      expect(o.start).toEqual(new Date(weekly.startsAt.getTime() + i * 7 * 86_400_000))
      expect(o.end.getTime() - o.start.getTime()).toBe(100 * 60_000)
    })
  })

  it("keeps the wall-clock time across DST changes", () => {
    const ny = { ...weekly, startsAt: at("2027-03-01", "09:00", "America/New_York"), endsAt: at("2027-03-01", "10:00", "America/New_York") }
    const occ = expand(ny, [], at("2027-03-01", "00:00", "America/New_York"), at("2027-03-30", "00:00", "America/New_York"), "America/New_York")
    expect(occ.map((o) => o.start.toISOString().slice(11, 16))).toEqual(["14:00", "14:00", "13:00", "13:00", "13:00"])
  })

  it("honours BYDAY and the end date", () => {
    const s = { ...weekly, recurrenceRule: "FREQ=WEEKLY;BYDAY=TU,TH", recurrenceUntil: "2026-12-17" }
    const occ = expand(s, [], at("2026-12-01", "00:00"), at("2027-01-31", "00:00"), tz)
    expect(occ.map((o) => o.start)).toEqual(
      ["2026-12-08", "2026-12-10", "2026-12-15", "2026-12-17"].map((d) => at(d, "09:00")),
    )
  })

  it("'only this one' changes one occurrence and leaves the rest", () => {
    const original = at("2026-12-15", "09:00")
    const occ = expand(
      weekly,
      [
        { eventId: "e1", originalStart: original, isCancelled: false, newStartsAt: at("2026-12-16", "13:00"), newEndsAt: at("2026-12-16", "14:00"), newTitle: "Make-up class", newLocation: null },
        { eventId: "e1", originalStart: at("2026-12-22", "09:00"), isCancelled: true, newStartsAt: null, newEndsAt: null, newTitle: null, newLocation: null },
      ],
      at("2026-12-07", "00:00"),
      at("2027-01-04", "00:00"),
      tz,
    )
    expect(occ.map((o) => [o.start, o.title])).toEqual([
      [at("2026-12-08", "09:00"), "Algorithms class"],
      [at("2026-12-16", "13:00"), "Make-up class"],
      [at("2026-12-29", "09:00"), "Algorithms class"],
    ])
    expect(occ[1].originalStart).toEqual(original)
  })

  it("includes a recurring occurrence that started the previous day", () => {
    const night = { ...weekly, recurrenceRule: "FREQ=DAILY", startsAt: at("2026-12-08", "22:00"), endsAt: at("2026-12-09", "02:00") }
    const occ = expand(night, [], at("2026-12-10", "00:00"), at("2026-12-11", "00:00"), tz)
    expect(occ.map((o) => o.start)).toEqual([at("2026-12-09", "22:00"), at("2026-12-10", "22:00")])
  })

  it("returns a one-off event only when it overlaps", () => {
    const once = { ...weekly, recurrenceRule: null }
    expect(expand(once, [], at("2026-12-08", "00:00"), at("2026-12-09", "00:00"), tz)).toHaveLength(1)
    expect(expand(once, [], at("2026-12-09", "00:00"), at("2026-12-10", "00:00"), tz)).toHaveLength(0)
  })
})

describe("daysOf", () => {
  it("puts an event that crosses midnight on both days", () => {
    expect(daysOf({ start: at("2026-12-08", "22:00"), end: at("2026-12-09", "01:00") }, tz)).toEqual(["2026-12-08", "2026-12-09"])
  })
  it("treats the end as exclusive", () => {
    expect(daysOf({ start: at("2026-12-08", "00:00"), end: at("2026-12-09", "00:00") }, tz)).toEqual(["2026-12-08"])
  })
})

describe("rules", () => {
  it("builds and parses", () => {
    expect(buildRule("none", [])).toBeNull()
    expect(buildRule("weekly", ["TH", "MO"])).toBe("FREQ=WEEKLY;BYDAY=MO,TH")
    expect(buildRule("monthly", ["MO"])).toBe("FREQ=MONTHLY")
    expect(parseRule("FREQ=WEEKLY;BYDAY=MO,TH", "2026-12-08")).toEqual({ freq: "weekly", days: ["MO", "TH"] })
    expect(parseRule(null, "2026-12-08")).toEqual({ freq: "none", days: ["TU"] })
  })
})

describe("weekOf / formatDuration", () => {
  it("starts the week on the chosen day", () => {
    expect(weekOf("2026-12-08", 1)).toBe("2026-12-07")
    expect(weekOf("2026-12-07", 1)).toBe("2026-12-07")
    expect(weekOf("2026-12-08", 7)).toBe("2026-12-06")
    expect(weekOf("2026-12-13", 1)).toBe("2026-12-07")
  })
  it("formats durations", () => {
    expect(formatDuration(45 * 60_000)).toBe("45 min")
    expect(formatDuration(120 * 60_000)).toBe("2 hr")
    expect(formatDuration(90 * 60_000)).toBe("1 hr 30 min")
  })
})
