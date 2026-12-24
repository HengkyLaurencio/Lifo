import { describe, expect, it } from "vitest"
import { expand, wallClock } from "./agenda"
import { type EventRow, exceptionOfGoogle, googleChanges, googleOfRow, rowOfGoogle } from "./google-map"

const tz = "Asia/Jakarta"
const ny = "America/New_York"
const self = { organizer: { self: true } }
const timed = (o = {}) => ({ id: "a", summary: "Call", start: { dateTime: "2027-01-04T20:00:00-05:00", timeZone: ny }, end: { dateTime: "2027-01-04T21:00:00-05:00", timeZone: ny }, ...self, ...o })
const row = (o: Partial<EventRow> = {}): EventRow => ({
  title: "Class", location: null, description: null, startsAt: new Date("2027-01-04T02:00:00Z"), endsAt: new Date("2027-01-04T03:00:00Z"),
  allDay: false, recurrenceRule: null, recurrenceUntil: null, timeZone: null, ...o,
})

describe("from Google", () => {
  it("reads a timed and an all-day event", () => {
    expect(rowOfGoogle(timed(), tz)!.row).toMatchObject({ title: "Call", allDay: false, timeZone: null, googleLocked: false, startsAt: new Date("2027-01-05T01:00:00Z") })
    const day = rowOfGoogle({ id: "b", start: { date: "2027-01-05" }, end: { date: "2027-01-07" } }, tz)!.row
    expect(day).toMatchObject({ title: "(No title)", allDay: true, startsAt: new Date("2027-01-04T17:00:00Z"), endsAt: new Date("2027-01-06T17:00:00Z") })
  })

  it("keeps the zone, end and skipped days of a series", () => {
    const { row: r, skipped } = rowOfGoogle(timed({ recurrence: ["RRULE:FREQ=WEEKLY;BYDAY=MO;UNTIL=20270202T045959Z", `EXDATE;TZID=${ny}:20270118T200000`] }), tz)!
    expect(r).toMatchObject({ recurrenceRule: "FREQ=WEEKLY;BYDAY=MO", recurrenceUntil: "2027-02-01", timeZone: ny })
    const ex = skipped.map((originalStart) => ({ eventId: "x", originalStart, isCancelled: true, newStartsAt: null, newEndsAt: null, newTitle: null, newLocation: null }))
    const days = expand({ id: "x", ...r }, ex, new Date("2027-01-01"), new Date("2027-03-01"), tz).map((o) => wallClock(o.start, tz).date)
    expect(days).toEqual(["2027-01-05", "2027-01-12", "2027-01-26", "2027-02-02"])
  })

  it.each([
    ["guests", { attendees: [{ self: true }, {}] }],
    ["someone else's event", { organizer: {} }],
    ["focus time", { eventType: "focusTime" }],
    ["extra dates", { recurrence: ["RRULE:FREQ=DAILY", "RDATE:20270110T010000Z"] }],
    ["two rules", { recurrence: ["RRULE:FREQ=DAILY", "RRULE:FREQ=WEEKLY"] }],
  ])("locks %s", (_, o) => expect(rowOfGoogle(timed(o), tz)!.row.googleLocked).toBe(true))

  it("reads a moved and a cancelled occurrence", () => {
    const originalStartTime = { dateTime: "2027-01-11T20:00:00-05:00" }
    expect(exceptionOfGoogle(timed({ originalStartTime }), tz)).toMatchObject({ isCancelled: false, originalStart: new Date("2027-01-12T01:00:00Z"), newStartsAt: new Date("2027-01-05T01:00:00Z"), newTitle: "Call" })
    expect(exceptionOfGoogle({ id: "c", status: "cancelled", originalStartTime }, tz)).toMatchObject({ isCancelled: true, newStartsAt: null })
  })
})

describe("to Google", () => {
  it("writes days for an all-day event and clears the time", () => {
    expect(googleOfRow(row({ allDay: true, startsAt: new Date("2027-01-04T17:00:00Z"), endsAt: new Date("2027-01-05T17:00:00Z") }), tz)).toMatchObject({
      start: { date: "2027-01-05", dateTime: null }, end: { date: "2027-01-06", dateTime: null }, recurrence: [],
    })
  })

  it.each([
    ["Jakarta", row({ recurrenceRule: "FREQ=WEEKLY;BYDAY=MO", recurrenceUntil: "2027-02-01" })],
    ["New York", row({ recurrenceRule: "FREQ=WEEKLY;BYDAY=SU", recurrenceUntil: "2027-04-04", timeZone: ny })],
    ["all day", row({ allDay: true, startsAt: new Date("2027-01-04T17:00:00Z"), endsAt: new Date("2027-01-05T17:00:00Z"), recurrenceRule: "FREQ=YEARLY", recurrenceUntil: "2030-01-05" })],
  ])("a series survives the round trip: %s", (_, r) => {
    const g = googleOfRow(r, tz)
    expect(rowOfGoogle({ id: "a", ...g }, tz)!.row).toMatchObject({ recurrenceRule: r.recurrenceRule, recurrenceUntil: r.recurrenceUntil, startsAt: r.startsAt, endsAt: r.endsAt, allDay: r.allDay })
  })

  it("never sends COUNT together with UNTIL", () => {
    const five = { recurrenceRule: "FREQ=DAILY;COUNT=5" }
    expect(googleOfRow(row({ ...five, recurrenceUntil: "2027-01-05" }), tz).recurrence).toEqual(["RRULE:FREQ=DAILY;UNTIL=20270105T165959Z"])
    expect(googleOfRow(row({ ...five, recurrenceUntil: "2027-02-05" }), tz).recurrence).toEqual(["RRULE:FREQ=DAILY;COUNT=5"])
  })

  it("sends only what changed", () => {
    expect(googleChanges(row(), row({ title: "Lab" }), tz)).toEqual({ summary: "Lab" })
    expect(Object.keys(googleChanges(row(), row({ endsAt: new Date("2027-01-04T04:00:00Z") }), tz))).toEqual(["end"])
  })
})
