// Deleting and undoing events on a throwaway user (AGD-03, AGD-05). `pnpm test:db`.
import { eq } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { db, withUser } from "@/db"
import { calendars, eventExceptions, eventReminders, events, notes, notifications, users } from "@/db/schema"
import { putBackEvent, removeEvent, type Scope, syncEventReminders } from "./agenda-db"
import { readUndo, signUndo } from "./agenda-undo"
import { addDays, todayIn, zonedToUtc } from "./dates"
import { purgeUser } from "./jobs"

const tz = "Asia/Jakarta"
const first = addDays(todayIn(tz), 1)
const start = (i: number) => zonedToUtc(addDays(first, i), "09:00", tz)
const makeUp = zonedToUtc(addDays(first, 6), "11:00", tz) // not at another occurrence's time: reminders are unique per time
let u = ""
let cal = ""
let id = ""

/** Everything about the event, without the ids and times a rebuilt notification gets anew. */
const state = () =>
  withUser(u, async (tx) => ({
    events: await tx.select().from(events),
    exceptions: await tx.select().from(eventExceptions).orderBy(eventExceptions.originalStart),
    reminders: await tx.select().from(eventReminders),
    notes: await tx.select({ id: notes.id, eventId: notes.eventId, updatedAt: notes.updatedAt }).from(notes),
    pending: (await tx.select().from(notifications)).map((n) => [n.title, n.scheduledFor.getTime()] as const).sort((a, b) => a[1] - b[1]),
  }))

beforeAll(async () => {
  process.env.BETTER_AUTH_SECRET ??= "test"
  const [row] = await db.insert(users).values({ name: "Agenda test", email: `agenda-${Date.now()}@test.invalid` }).returning({ id: users.id })
  u = row.id
  await withUser(u, async (tx) => {
    const [c] = await tx.insert(calendars).values({ userId: u, name: "Personal" }).returning()
    cal = c.id
    const [e] = await tx.insert(events).values({ userId: u, calendarId: cal, title: "Class", startsAt: start(0), endsAt: new Date(start(0).getTime() + 3_600_000), recurrenceRule: "FREQ=DAILY", recurrenceUntil: addDays(first, 9) }).returning()
    id = e.id
    await tx.insert(eventReminders).values({ userId: u, eventId: id, minutesBefore: 15 })
    await tx.insert(eventExceptions).values([
      { userId: u, eventId: id, originalStart: start(1), isCancelled: true },
      { userId: u, eventId: id, originalStart: start(5), newStartsAt: makeUp, newEndsAt: new Date(makeUp.getTime() + 3_600_000), newTitle: "Make-up class" },
    ])
    await tx.insert(notes).values({ userId: u, title: "Notes", body: "", eventId: id })
    await syncEventReminders(tx, id, tz)
  })
})

afterAll(async () => {
  if (u) await purgeUser(u).catch(() => {})
})

describe("undo of a deleted event", () => {
  it.each<[Scope, number]>([
    ["this", 3],
    ["this", 5], // a changed occurrence
    ["following", 4],
    ["all", 4],
  ])("%s, occurrence %i: everything is back", async (scope, i) => {
    const before = await state()
    const r = await withUser(u, (tx) => removeEvent(tx, u, id, scope, start(i).toISOString(), tz, []))
    expect((await state()).pending.length).toBeLessThan(before.pending.length)
    const undo = readUndo(u, signUndo(u, r.undo!))!
    expect(await withUser(u, (tx) => putBackEvent(tx, u, undo, tz, []))).toEqual({ ok: true })
    const strip = (s: typeof before) => ({ ...s, events: s.events.map((e) => ({ ...e, updatedAt: null })) })
    expect(strip(await state())).toEqual(strip(before))
    // a second Undo changes nothing
    expect(await withUser(u, (tx) => putBackEvent(tx, u, undo, tz, []))).toMatchObject({ ok: false })
    expect(strip(await state())).toEqual(strip(before))
  })

  it("refuses an event that is synced from Google", async () => {
    await withUser(u, async (tx) => {
      await tx.update(calendars).set({ icsUrl: "https://calendar.google.com/calendar/ical/x/basic.ics" }).where(eq(calendars.id, cal))
      await tx.update(events).set({ externalSource: "ics", externalId: "x" }).where(eq(events.id, id))
    })
    expect(await withUser(u, (tx) => removeEvent(tx, u, id, "all", null, tz, []))).toMatchObject({ error: expect.stringContaining("Google") })
  })
})
