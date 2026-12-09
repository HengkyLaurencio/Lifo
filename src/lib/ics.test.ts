import { describe, expect, it } from "vitest"
import { icsRange, isGoogleIcsUrl, parseIcs } from "./ics"

const FILE = [
  "BEGIN:VCALENDAR",
  "BEGIN:VEVENT",
  "UID:a@google.com",
  "DTSTART;TZID=Asia/Jakarta:20261209T100000",
  "DTEND;TZID=Asia/Jakarta:20261209T103000",
  "SUMMARY:Team sync\\, weekly",
  "LOCATION:Room 1",
  "RRULE:FREQ=WEEKLY;BYDAY=WE;UNTIL=20270301T000000Z",
  "EXDATE;TZID=Asia/Jakarta:20261216T100000",
  "BEGIN:VALARM",
  "SUMMARY:alarm text",
  "END:VALARM",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "UID:b@google.com",
  "DTSTART;VALUE=DATE:20261225",
  "DTEND;VALUE=DATE:20261226",
  "SUMMARY:Holiday with a very long title that is",
  "  folded",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "UID:c@google.com",
  "DTSTART:20261210T020000Z",
  "DURATION:PT2H",
  "SUMMARY:UTC call",
  "STATUS:CANCELLED",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "SUMMARY:no uid, skipped",
  "DTSTART:20261210T020000Z",
  "END:VEVENT",
  "END:VCALENDAR",
].join("\r\n")

describe("AG-11 parseIcs", () => {
  const [a, b, c, ...rest] = parseIcs(FILE)
  it("reads events, skips ones without a UID, ignores alarms", () => {
    expect(rest).toEqual([])
    expect(a).toMatchObject({ uid: "a@google.com", title: "Team sync, weekly", location: "Room 1", rrule: "FREQ=WEEKLY;BYDAY=WE", until: "2027-03-01" })
    expect(a.exdates).toEqual([{ date: "2026-12-16", time: "10:00", tz: "Asia/Jakarta" }])
    expect(b.title).toBe("Holiday with a very long title that is folded")
    expect(c.cancelled).toBe(true)
  })
  it("turns times into instants", () => {
    expect(icsRange(a, "UTC")).toEqual({ allDay: false, startsAt: new Date("2026-12-09T03:00:00Z"), endsAt: new Date("2026-12-09T03:30:00Z") })
    expect(icsRange(b, "Asia/Jakarta")).toEqual({ allDay: true, startsAt: new Date("2026-12-24T17:00:00Z"), endsAt: new Date("2026-12-25T17:00:00Z") })
    expect(icsRange(c, "Asia/Jakarta").endsAt).toEqual(new Date("2026-12-10T04:00:00Z"))
  })
})

describe("isGoogleIcsUrl", () => {
  it("accepts only Google's secret iCal addresses", () => {
    expect(isGoogleIcsUrl("https://calendar.google.com/calendar/ical/me%40gmail.com/private-abc/basic.ics")).toBe(true)
    expect(isGoogleIcsUrl("http://calendar.google.com/calendar/ical/x/basic.ics")).toBe(false)
    expect(isGoogleIcsUrl("https://evil.com/calendar/ical/x/basic.ics")).toBe(false)
    expect(isGoogleIcsUrl("https://calendar.google.com.evil.com/calendar/ical/x/basic.ics")).toBe(false)
    expect(isGoogleIcsUrl("not a url")).toBe(false)
  })
})
