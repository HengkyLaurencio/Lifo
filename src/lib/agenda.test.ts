import { describe, expect, it } from "vitest"
import { buildRule, daysOf, expand, freeSlot, isReadOnly, keptRule, moveKey, parseRule, restOfRule, ruleText, seriesEdit, shiftRule, weekOf, type Series, nearestOccurrence, parseEventRule, keptRepeat, wallClock } from "./agenda"
import { formatDuration, zonedToUtc } from "./dates"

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

describe("rules the form can't express (AGD-04)", () => {
  const tue = "2026-12-08"
  it.each(["FREQ=WEEKLY;INTERVAL=2;COUNT=5", "FREQ=MONTHLY;BYDAY=1MO", "FREQ=MONTHLY;BYDAY=-1FR", "FREQ=DAILY;COUNT=3", "FREQ=HOURLY", "FREQ=MONTHLY;BYDAY=MO,TU;BYSETPOS=-1"])(
    "%s is custom, with days the form can save",
    (rule) => {
      expect(parseRule(rule, tue)).toEqual({ freq: "custom", days: ["TU"] })
      expect(keptRule(rule, tue, "custom", ["TU"])).toBe(rule)
      expect(keptRule(rule, tue, "weekly", ["MO"])).toBe("FREQ=WEEKLY;BYDAY=MO") // another choice replaces it
      expect(keptRule(rule, tue, "none", [])).toBeNull()
    },
  )

  it("keeps an equal rule exactly as it was written", () => {
    const google = "FREQ=WEEKLY;WKST=SU;BYDAY=TH,MO"
    expect(parseRule(google, tue)).toEqual({ freq: "weekly", days: ["MO", "TH"] })
    expect(keptRule(google, tue, "weekly", ["TH", "MO"])).toBe(google)
    expect(keptRule("FREQ=WEEKLY", tue, "weekly", ["TU"])).toBe("FREQ=WEEKLY")
    expect(keptRule(google, tue, "weekly", ["MO"])).toBe("FREQ=WEEKLY;BYDAY=MO")
    expect(keptRule(null, tue, "daily", ["TU"])).toBe("FREQ=DAILY")
    expect(keptRule(null, tue, "custom", ["TU"])).toBeNull()
  })

  it("says the rule in words", () => {
    expect(ruleText("FREQ=WEEKLY;INTERVAL=2;COUNT=5")).toBe("Every 2 weeks for 5 times")
    expect(ruleText("FREQ=MONTHLY;BYDAY=1MO")).toBe("Every month on the 1st Monday")
    expect(ruleText("FREQ=MONTHLY;BYDAY=MO,TU;BYSETPOS=-1")).toBe("Custom repeat") // the words would be wrong
  })

  it("a series split at an occurrence keeps only the times that are left", () => {
    const s = { startsAt: at(tue, "09:00") }
    expect(restOfRule("FREQ=WEEKLY;INTERVAL=2;COUNT=5", s.startsAt, at("2027-01-05", "09:00"), tz)).toBe("FREQ=WEEKLY;INTERVAL=2;COUNT=3")
    expect(restOfRule("FREQ=WEEKLY;INTERVAL=2", s.startsAt, at("2027-01-05", "09:00"), tz)).toBe("FREQ=WEEKLY;INTERVAL=2")
  })
})

describe("synced events (AGD-03)", () => {
  const url = "https://calendar.google.com/calendar/ical/x/basic.ics"
  it("are the ones a sync overwrites", () => {
    const cal = { icsUrl: url, googleSynced: false, googleWritable: false }
    const e = { externalSource: "ics", googleLocked: false }
    expect(isReadOnly(e, cal)).toBe(true)
    expect(isReadOnly({ ...e, externalSource: null }, cal)).toBe(false) // added in Lifo to an imported calendar: a sync leaves it alone
    expect(isReadOnly(e, { ...cal, icsUrl: null })).toBe(false) // "Stop syncing" keeps the events, now editable
  })

  it("in a connected calendar are the ones Google won't let Lifo change", () => {
    const cal = { icsUrl: null, googleSynced: true, googleWritable: true }
    const e = { externalSource: "google", googleLocked: false }
    expect(isReadOnly(e, cal)).toBe(false)
    expect(isReadOnly({ ...e, googleLocked: true }, cal)).toBe(true)
    expect(isReadOnly(e, { ...cal, googleWritable: false })).toBe(true)
    expect(isReadOnly({ ...e, googleLocked: true }, { ...cal, googleSynced: false })).toBe(false) // disconnected: Lifo's own now
  })
})

describe("changing all events of a series (AGD-06)", () => {
  // opened on Dec 22, two weeks after the first one
  const shown = { title: weekly.title, location: weekly.location, start: at("2026-12-22", "09:00"), end: at("2026-12-22", "10:40") }
  const row = (patch: object) => ({ title: shown.title, location: shown.location, allDay: false, startsAt: shown.start, endsAt: shown.end, recurrenceRule: "FREQ=WEEKLY;BYDAY=TU", recurrenceUntil: "2027-01-05", ...patch })
  const tuesdays = { ...weekly, recurrenceRule: "FREQ=WEEKLY;BYDAY=TU", recurrenceUntil: "2027-01-05" }

  it("keeps the first date when only the title or time changes", () => {
    expect(seriesEdit(tuesdays, shown, row({ title: "Algebra" }), tz)).toMatchObject({ shift: 0, row: { title: "Algebra", startsAt: weekly.startsAt, endsAt: weekly.endsAt } })
    expect(seriesEdit(tuesdays, shown, row({ startsAt: at("2026-12-22", "13:00"), endsAt: at("2026-12-22", "14:00") }), tz)).toMatchObject({
      shift: 0,
      row: { startsAt: at("2026-12-08", "13:00"), endsAt: at("2026-12-08", "14:00"), recurrenceRule: "FREQ=WEEKLY;BYDAY=TU", recurrenceUntil: "2027-01-05" },
    })
  })

  it("moves every event by as many days as this one", () => {
    expect(seriesEdit(tuesdays, shown, row({ startsAt: at("2026-12-24", "09:00"), endsAt: at("2026-12-24", "10:40") }), tz)).toMatchObject({
      shift: 2,
      row: { startsAt: at("2026-12-10", "09:00"), endsAt: at("2026-12-10", "10:40"), recurrenceRule: "FREQ=WEEKLY;BYDAY=TH", recurrenceUntil: "2027-01-07" },
    })
  })

  it("a cancelled event stays cancelled after the series moves", () => {
    const edit = seriesEdit(tuesdays, shown, row({ startsAt: at("2026-12-24", "13:00"), endsAt: at("2026-12-24", "14:00") }), tz)!
    const cancelled = { eventId: "e1", originalStart: moveKey(at("2026-12-15", "09:00"), edit.shift, edit.row.startsAt, tz), isCancelled: true, newStartsAt: null, newEndsAt: null, newTitle: null, newLocation: null }
    const occ = expand({ ...tuesdays, ...edit.row }, [cancelled], at("2026-12-01", "00:00"), at("2027-01-31", "00:00"), tz)
    expect(occ.map((o) => o.start)).toEqual(["2026-12-10", "2026-12-24", "2026-12-31", "2027-01-07"].map((d) => at(d, "13:00")))
  })

  it("all day, and days picked by hand", () => {
    const r = seriesEdit(tuesdays, shown, row({ allDay: true, startsAt: at("2026-12-22", "00:00"), endsAt: at("2026-12-23", "00:00"), recurrenceRule: "FREQ=WEEKLY;BYDAY=TU,FR" }), tz)
    expect(r?.row).toMatchObject({ startsAt: at("2026-12-08", "00:00"), endsAt: at("2026-12-09", "00:00"), recurrenceRule: "FREQ=WEEKLY;BYDAY=TU,FR" })
  })

  it("a changed occurrence passes on only what was edited now", () => {
    const makeUp = { title: "Make-up class", location: "Lab", start: at("2026-12-23", "13:00"), end: at("2026-12-23", "14:00") }
    const same = { title: makeUp.title, location: makeUp.location, startsAt: makeUp.start, endsAt: makeUp.end }
    expect(seriesEdit(tuesdays, makeUp, row(same), tz)?.row).toMatchObject({ title: weekly.title, location: "Room 204", startsAt: weekly.startsAt, endsAt: weekly.endsAt })
    expect(seriesEdit(tuesdays, makeUp, row({ ...same, location: "Room 1" }), tz)?.row).toMatchObject({ title: weekly.title, location: "Room 1" })
  })

  it("an event that stops repeating stays on the date it was opened on", () => {
    expect(seriesEdit(tuesdays, shown, row({ recurrenceRule: null, recurrenceUntil: null }), tz)?.row).toMatchObject({ startsAt: shown.start, recurrenceRule: null })
  })

  it("shifts a rule by days, or says it can't", () => {
    expect(shiftRule("FREQ=WEEKLY;BYDAY=FR,SA", 2)).toBe("FREQ=WEEKLY;BYDAY=SU,MO")
    expect(shiftRule("FREQ=WEEKLY;BYDAY=MO", -8)).toBe("FREQ=WEEKLY;BYDAY=SU")
    expect(shiftRule("FREQ=DAILY;INTERVAL=3;COUNT=4", 1)).toBe("FREQ=DAILY;INTERVAL=3;COUNT=4")
    expect(shiftRule("FREQ=WEEKLY;INTERVAL=2;BYDAY=MO", 1)).toBe("FREQ=WEEKLY;INTERVAL=2;BYDAY=TU")
    expect(shiftRule("FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,SU", 1)).toBeNull() // a day would change weeks
    expect(shiftRule("FREQ=MONTHLY;BYDAY=1MO", 1)).toBeNull()
    expect(shiftRule("FREQ=MONTHLY;BYMONTHDAY=15", 1)).toBeNull()
    const firstMonday = { ...weekly, recurrenceRule: "FREQ=MONTHLY;BYDAY=1MO" }
    const moved = { startsAt: at("2026-12-23", "09:00"), endsAt: at("2026-12-23", "10:00"), recurrenceRule: firstMonday.recurrenceRule }
    expect(seriesEdit(firstMonday, shown, row(moved), tz)).toBeNull()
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

describe("nearestOccurrence (SRC-01): the day a search result or reminder opens", () => {
  const s = (o: object) => ({ id: "e", title: "Gym", location: null, startsAt: new Date("2024-01-01T02:00:00Z"), endsAt: new Date("2024-01-01T03:00:00Z"), allDay: false, recurrenceRule: null, recurrenceUntil: null, ...o })
  const from = new Date("2026-12-08T04:00:00Z")
  const at = (o: object, ex: Parameters<typeof nearestOccurrence>[1] = []) => nearestOccurrence(s(o), ex, from, "Asia/Jakarta").toISOString().slice(0, 10)
  it("is the event itself when it doesn't repeat", () => expect(at({})).toBe("2024-01-01"))
  it("is the next one of a series, not its first", () => {
    expect(at({ recurrenceRule: "FREQ=WEEKLY;BYDAY=MO" })).toBe("2026-12-14")
    expect(at({ recurrenceRule: "FREQ=YEARLY" })).toBe("2027-01-01")
  })
  it("skips a cancelled one", () => {
    const originalStart = new Date("2026-12-14T02:00:00Z")
    expect(at({ recurrenceRule: "FREQ=WEEKLY;BYDAY=MO" }, [{ eventId: "e", originalStart, isCancelled: true, newStartsAt: null, newEndsAt: null, newTitle: null, newLocation: null }])).toBe("2026-12-21")
  })
  it("is the last one of a series that ended", () => expect(at({ recurrenceRule: "FREQ=DAILY", recurrenceUntil: "2024-03-05" })).toBe("2024-03-05"))
})

describe("a series from another time zone (AGD-01)", () => {
  const ny = "America/New_York"
  // Mondays 8:00 PM in New York: Tuesday morning in Jakarta
  const call: Series = {
    ...weekly,
    startsAt: at("2026-10-19", "20:00", ny),
    endsAt: at("2026-10-19", "21:00", ny),
    recurrenceRule: "FREQ=WEEKLY;BYDAY=MO",
    recurrenceUntil: "2026-11-09",
    timeZone: ny,
  }
  const starts = (s: Series) => expand(s, [], at("2026-10-01", "00:00"), at("2026-12-31", "00:00"), tz).map((o) => wallClock(o.start, tz))

  it("falls on the right days, and follows that zone's clock change", () =>
    expect(starts(call)).toEqual([
      { date: "2026-10-20", time: "07:00" },
      { date: "2026-10-27", time: "07:00" },
      { date: "2026-11-03", time: "08:00" },
      { date: "2026-11-10", time: "08:00" },
    ]))

  it("shows its rule as it was written, and keeps it unless Repeat changes", () => {
    expect(parseEventRule(call, tz).freq).toBe("custom")
    expect(parseEventRule({ ...call, timeZone: tz }, tz)).toEqual({ freq: "weekly", days: ["MO"] })
    expect(keptRepeat(call, tz, "custom", ["TU"])).toEqual({ recurrenceRule: call.recurrenceRule, timeZone: ny })
    // Mondays, but now the user's own
    expect(keptRepeat(call, tz, "weekly", ["MO"])).toEqual({ recurrenceRule: "FREQ=WEEKLY;BYDAY=MO", timeZone: null })
    expect(keptRepeat({ ...weekly, timeZone: null }, tz, "weekly", ["TU"])).toEqual({ recurrenceRule: "FREQ=WEEKLY", timeZone: null })
  })

  it("moves with its own weekday when all events move to another time", () => {
    // Tuesday 7:00 AM → 1:00 PM in Jakarta: Monday 8:00 PM → Tuesday 2:00 AM in New York
    const shown = { title: call.title, location: call.location, start: call.startsAt, end: call.endsAt }
    const edit = seriesEdit(call, shown, { ...call, startsAt: at("2026-10-20", "13:00"), endsAt: at("2026-10-20", "14:00") }, ny)!
    expect(edit.row.recurrenceRule).toBe("FREQ=WEEKLY;BYDAY=TU")
    expect(starts(edit.row)[0]).toEqual({ date: "2026-10-20", time: "13:00" })
  })
})

describe("the first free slot for a task (AG-16)", () => {
  const day = "2026-12-22"
  const early = at(day, "06:00")
  const e = (a: string, b: string, allDay = false) => ({ start: at(day, a), end: at(day, b), allDay })
  const slot = (busy: ReturnType<typeof e>[], minutes = 60, now = early) => {
    const s = freeSlot(busy, minutes, day, now, tz)
    return s && Object.values(wallClock(s, tz)).join(" ")
  }
  it("starts at 8, or at the next quarter hour today", () => {
    expect(slot([])).toBe("2026-12-22 08:00")
    expect(slot([], 60, at(day, "10:07"))).toBe("2026-12-22 10:15")
  })
  it("fits between events, also overlapping ones; all-day ones don't count", () => {
    expect(slot([e("08:00", "09:10"), e("08:30", "09:00"), e("10:00", "11:00"), e("00:00", "23:59", true)])).toBe("2026-12-22 11:00")
    expect(slot([e("08:00", "09:10"), e("10:00", "11:00")], 45)).toBe("2026-12-22 09:15")
  })
  it("goes on to the next day when it is full, late, or an event runs past midnight", () => {
    expect(slot([e("08:00", "19:30")])).toBe("2026-12-23 08:00")
    expect(slot([], 60, at(day, "19:01"))).toBe("2026-12-23 08:00")
    expect(slot([{ start: at(day, "07:00"), end: at("2026-12-23", "08:20"), allDay: false }])).toBe("2026-12-23 08:30")
  })
  it("gives up after a week", () => {
    expect(slot([{ start: early, end: at("2027-01-05", "00:00"), allDay: false }])).toBeNull()
    expect(slot([], 1440)).toBeNull()
  })
})
