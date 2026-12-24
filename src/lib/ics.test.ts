import { describe, expect, it } from "vitest"
import { icsUntil, parseRepeat } from "./ics"

it("AG-11 parseRepeat reads the rule, its end and the skipped days", () => {
  const start = { date: "2026-12-09", time: "10:00", tz: "Asia/Jakarta" }
  expect(parseRepeat(start, ["RRULE:FREQ=WEEKLY;BYDAY=WE;UNTIL=20270301T000000Z", "EXDATE;TZID=Asia/Jakarta:20261216T100000,20261223T100000", "RDATE:20270401T030000Z", "nonsense"])).toEqual({
    start,
    rrule: "FREQ=WEEKLY;BYDAY=WE",
    until: { date: "2027-03-01", time: "00:00", tz: "UTC" },
    exdates: [{ date: "2026-12-16", time: "10:00", tz: "Asia/Jakarta" }, { date: "2026-12-23", time: "10:00", tz: "Asia/Jakarta" }],
  })
})

describe("icsUntil (AGD-02): the last local date of a series", () => {
  const jkt = "Asia/Jakarta"
  const until = (date: string, time: string | null, end: string) => icsUntil(parseRepeat({ date, time, tz: time && jkt }, [`RRULE:FREQ=DAILY;UNTIL=${end}`]), jkt)
  it("keeps the last early-morning occurrence", () => {
    // Mar 3, 5:00 in Jakarta is still Mar 2 in UTC
    expect(until("2027-03-01", "05:00", "20270302T220000Z")).toBe("2027-03-03")
  })
  it("doesn't add an occurrence later on the last day", () => {
    expect(until("2027-03-01", "10:00", "20270302T170000Z")).toBe("2027-03-02")
    expect(until("2027-03-01", "10:00", "20270302T165959Z")).toBe("2027-03-02")
  })
  it("takes a plain date as it is", () => expect(until("2027-03-01", null, "20270303")).toBe("2027-03-03"))
  it("is null without an end", () => expect(icsUntil(parseRepeat({ date: "2027-03-01", time: "05:00", tz: "UTC" }, []), jkt)).toBeNull())
})
