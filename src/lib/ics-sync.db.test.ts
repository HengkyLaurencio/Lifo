// AGD-01: a repeating event from another time zone lands on the right days after an import. `pnpm test:db`.
import { eq } from "drizzle-orm"
import { afterAll, expect, it, vi } from "vitest"
import { db, withUser } from "@/db"
import { calendars, events, users } from "@/db/schema"
import { wallClock } from "./agenda"
import { occurrencesBetween, removeEvent } from "./agenda-db"
import { zonedToUtc } from "./dates"
import { syncIcsCalendar } from "./ics-sync"

const tz = "Asia/Jakarta"
const ny = "America/New_York"
const vevent = (lines: string[]) => ["BEGIN:VEVENT", ...lines, "END:VEVENT"]
const FILE = [
  "BEGIN:VCALENDAR",
  ...vevent(["UID:call", "SUMMARY:Call", `DTSTART;TZID=${ny}:20270104T200000`, `DTEND;TZID=${ny}:20270104T210000`, "RRULE:FREQ=WEEKLY;BYDAY=MO;UNTIL=20270202T045959Z", `EXDATE;TZID=${ny}:20270118T200000`]),
  ...vevent(["UID:lunch", "SUMMARY:Lunch", `DTSTART;TZID=${ny}:20270104T120000`, `DTEND;TZID=${ny}:20270104T130000`]),
  ...vevent(["UID:holiday", "SUMMARY:Holiday", "DTSTART;VALUE=DATE:20270105", "DTEND;VALUE=DATE:20270106", "RRULE:FREQ=YEARLY"]),
  "END:VCALENDAR",
].join("\r\n")

let u = ""
afterAll(async () => {
  vi.unstubAllGlobals()
  if (u) await db.delete(users).where(eq(users.id, u))
})

it("imports and ends a New York series on Jakarta's Tuesdays", async () => {
  const [row] = await db.insert(users).values({ name: "Import test", email: `ics-${Date.now()}@test.invalid` }).returning({ id: users.id })
  u = row.id
  const [cal] = await withUser(u, (tx) =>
    tx.insert(calendars).values({ userId: u, name: "Work", icsUrl: "https://calendar.google.com/calendar/ical/x/private-x/basic.ics" }).returning(),
  )
  const realFetch = globalThis.fetch
  vi.stubGlobal("fetch", (url: string | URL | Request, init?: RequestInit) => (String(url).includes("calendar.google.com") ? Promise.resolve(new Response(FILE)) : realFetch(url, init)))
  expect(await syncIcsCalendar(u, cal.id, tz)).toEqual({ ok: true, count: 3 })

  const zones = await withUser(u, (tx) => tx.select({ title: events.title, timeZone: events.timeZone }).from(events).orderBy(events.title))
  expect(zones).toEqual([{ title: "Call", timeZone: ny }, { title: "Holiday", timeZone: null }, { title: "Lunch", timeZone: null }])

  const calls = async () => {
    const all = await withUser(u, (tx) => occurrencesBetween(tx, zonedToUtc("2027-01-01", "00:00", tz), zonedToUtc("2027-03-01", "00:00", tz), tz))
    return all.filter((o) => o.title === "Call")
  }
  const before = await calls()
  expect(before.map((o) => wallClock(o.start, tz))).toEqual(["2027-01-05", "2027-01-12", "2027-01-26", "2027-02-02"].map((date) => ({ date, time: "08:00" })))

  // no longer synced: delete "this and following" from Jan 26 on
  await withUser(u, async (tx) => {
    await tx.update(calendars).set({ icsUrl: null })
    await removeEvent(tx, u, before[2].eventId, "following", before[2].originalStart!.toISOString(), tz, [])
  })
  expect((await calls()).map((o) => wallClock(o.start, tz).date)).toEqual(["2027-01-05", "2027-01-12"])
})
