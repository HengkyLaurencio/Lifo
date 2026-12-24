// AG-11: reading and writing Google calendars, against a small stand-in for Google. `pnpm test:db`.
import { eq } from "drizzle-orm"
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { db, withUser } from "@/db"
import { calendars, eventReminders, events, googleConnections, notes, taskLists, tasks, users } from "@/db/schema"
import { blockForm, createEvent, deleteEvent, type EventInput, restoreEvent, updateEvent } from "@/app/(app)/agenda/actions"
import { bulkUpdateTasks, setTaskDeleted } from "@/app/(app)/todo/actions"
import { wallClock } from "./agenda"
import { occurrencesBetween } from "./agenda-db"
import { sealed } from "./google-api"
import { newState, validState } from "./google-connect"
import type { GoogleEvent } from "./google-map"
import { pickCalendar, syncGoogleCalendar } from "./google-sync"
import { channelToken, readChannelToken } from "./google-watch"

const tz = "Asia/Jakarta"
let u = ""
let cal = ""
vi.mock("@/lib/session", () => ({ requireUnlocked: async () => ({ userId: u }) }))
vi.mock("@/lib/settings", () => ({ getSettings: async () => ({ timezone: "Asia/Jakarta" }) }))

/** What Google does that Lifo relies on: etags, sync tokens, occurrences with ids of their own. */
const fake = {
  store: new Map<string, GoogleEvent & { rev: number }>(),
  rev: 0,
  tokens: 0,
  fail: null as null | ((method: string, path: string) => number | undefined),
  calls: [] as { method: string; path: string; query: URLSearchParams; body: Record<string, unknown> }[],
  put(g: GoogleEvent) {
    const rev = ++this.rev
    const e = { status: "confirmed", iCalUID: `${g.recurringEventId ?? g.id}@google.com`, organizer: { self: true }, htmlLink: `https://calendar.google.com/${g.id}`, ...g, rev, etag: `"${rev}"` }
    this.store.set(g.id, e)
    return e
  },
}
const json = (body: unknown, status = 200) => new Response(status === 204 ? null : JSON.stringify(body), { status })

async function answer(url: URL, init: RequestInit = {}) {
  if (url.hostname === "oauth2.googleapis.com") return fake.fail?.("TOKEN", "") ? json({ error: "invalid_grant" }, 400) : json({ access_token: `t${++fake.tokens}`, expires_in: 3600 })
  const method = init.method ?? "GET"
  const path = decodeURIComponent(url.pathname.split("/events")[1] ?? "").slice(1)
  const body = init.body ? JSON.parse(String(init.body)) : {}
  fake.calls.push({ method, path, query: url.searchParams, body })
  const status = fake.fail?.(method, path)
  if (status) return json({}, status)
  if (method === "GET" && !path) {
    const token = url.searchParams.get("syncToken")
    if (token === "old") return json({}, 410)
    const uid = url.searchParams.get("iCalUID")
    const items = [...fake.store.values()].filter((e) => e.rev > Number(token ?? 0) && (!uid || e.iCalUID === uid))
    return json({ items, nextSyncToken: String(fake.rev) })
  }
  if (path.endsWith("/instances")) {
    const id = path.replace("/instances", "")
    const start = new Date(url.searchParams.get("originalStart")!)
    const own = `${id}_${start.toISOString().replace(/[-:]|\.\d+/g, "")}`
    const master = fake.store.get(id)!
    return json({ items: [fake.store.get(own) ?? { ...master, recurrence: undefined, id: own, etag: undefined, recurringEventId: id, originalStartTime: { dateTime: start.toISOString() } }] })
  }
  if (method === "POST") return fake.store.has(body.id) ? json({}, 409) : json(fake.put(body))
  const [series, at] = path.split("_")
  const had = fake.store.get(path) ?? (at ? { ...fake.store.get(series)!, recurrence: undefined, id: path, recurringEventId: series, originalStartTime: { dateTime: `${at.slice(0, 4)}-${at.slice(4, 6)}-${at.slice(6, 11)}:${at.slice(11, 13)}:00Z` } } : null)
  if (!had) return json({}, 404)
  if (method === "GET") return json(had)
  const match = new Headers(init.headers).get("if-match")
  if (match && "etag" in had && had.etag !== match) return json({}, 412)
  if (method === "DELETE") return had.status === "cancelled" ? json({}, 410) : (fake.put({ ...had, status: "cancelled" }), json(null, 204))
  return json(fake.put({ ...had, ...body }))
}

const form = (o: Partial<EventInput> = {}): EventInput => ({
  title: "Lab", location: "", description: "", calendarId: cal, allDay: false, startDate: "2027-03-01", startTime: "09:00", endDate: "2027-03-01", endTime: "10:00", freq: "none", days: [], until: "", reminders: [], ...o,
})
const all = () => withUser(u, (tx) => tx.select().from(events))
const days = async () => (await withUser(u, (tx) => occurrencesBetween(tx, new Date("2027-02-25"), new Date("2027-05-01"), tz))).map((o) => `${wallClock(o.start, tz).date.slice(5)} ${wallClock(o.start, tz).time} ${o.title}`)
const sync = () => syncGoogleCalendar(u, cal, tz)
const at = (d: string) => ({ dateTime: `${d}T09:00:00+07:00`, timeZone: tz })
const until = (d: string) => ({ dateTime: `${d}T10:00:00+07:00`, timeZone: tz })
const put = (id: string, o: Partial<GoogleEvent> = {}, day = "2027-03-01") => fake.put({ id, summary: id, start: at(day), end: until(day), ...o })

beforeAll(async () => {
  process.env.BETTER_AUTH_SECRET ??= "test"
  const [row] = await db.insert(users).values({ name: "Google test", email: `google-${Date.now()}@test.invalid` }).returning({ id: users.id })
  u = row.id
  const real = globalThis.fetch
  vi.stubGlobal("fetch", (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input))
    return url.hostname.endsWith("googleapis.com") ? answer(url, init) : real(input, init)
  })
})
beforeEach(async () => {
  Object.assign(fake, { store: new Map(), rev: 0, tokens: 0, fail: null, calls: [] })
  const r = sealed(u, "refresh")
  await withUser(u, async (tx) => {
    await tx.delete(calendars)
    await tx.delete(googleConnections)
    await tx.insert(googleConnections).values({ userId: u, email: "a@test.invalid", refreshToken: r.ciphertext, refreshIv: r.iv })
  })
  cal = (await pickCalendar(u, { id: "work@group", name: "Work", writable: true, primary: false })).id
})
afterAll(async () => {
  vi.unstubAllGlobals()
  if (u) await db.delete(users).where(eq(users.id, u))
})

describe("reading", () => {
  it("brings in events, a series with its exceptions, then only changes", async () => {
    put("class", { recurrence: ["RRULE:FREQ=WEEKLY;BYDAY=MO;COUNT=4"] })
    put("class_20270308T020000Z", { recurringEventId: "class", originalStartTime: at("2027-03-08"), status: "cancelled" })
    put("class_20270315T020000Z", { recurringEventId: "class", originalStartTime: at("2027-03-15"), summary: "Exam" }, "2027-03-16")
    put("lunch")
    put("home", { eventType: "workingLocation" })
    expect(await sync()).toEqual({ ok: true, changed: true })
    expect((await days()).sort()).toEqual(["03-01 09:00 class", "03-01 09:00 lunch", "03-16 09:00 Exam", "03-22 09:00 class"])
    expect(await sync()).toEqual({ ok: true, changed: false })

    put("lunch", { status: "cancelled" })
    put("class_20270322T020000Z", { recurringEventId: "class", originalStartTime: at("2027-03-22"), status: "cancelled" })
    await sync()
    expect((await days()).sort()).toEqual(["03-01 09:00 class", "03-16 09:00 Exam"])
    // the series itself changes: its exceptions are still there
    fake.put({ ...fake.store.get("class")!, summary: "Physics" })
    await sync()
    expect((await days()).sort()).toEqual(["03-01 09:00 Physics", "03-16 09:00 Exam"])
  })

  it("keeps reminders and notes, also when Google forgets the token", async () => {
    put("a")
    put("b")
    await sync()
    const [a] = (await all()).filter((e) => e.title === "a")
    await withUser(u, async (tx) => {
      await tx.insert(eventReminders).values({ userId: u, eventId: a.id, minutesBefore: 15 })
      await tx.insert(notes).values({ userId: u, title: "N", body: "", eventId: a.id })
      await tx.update(calendars).set({ syncToken: "old" }).where(eq(calendars.id, cal))
    })
    fake.store.delete("b")
    put("a", { summary: "A2" })
    await sync()
    expect((await all()).map((e) => [e.id, e.title])).toEqual([[a.id, "A2"]])
    expect(await withUser(u, (tx) => tx.select().from(eventReminders))).toHaveLength(1)
    expect((await withUser(u, (tx) => tx.select().from(notes)))[0].eventId).toBe(a.id)
  })

  it("goes on with a calendar that was imported by its address", async () => {
    const icsUrl = "https://calendar.google.com/calendar/ical/home%40group/private-1/basic.ics"
    const id = await withUser(u, async (tx) => {
      const [c] = await tx.insert(calendars).values({ userId: u, name: "Home", icsUrl }).returning()
      const [e] = await tx.insert(events).values({ userId: u, calendarId: c.id, title: "Old", startsAt: new Date("2027-03-01T02:00Z"), endsAt: new Date("2027-03-01T03:00Z"), externalSource: "ics", externalId: "dinner@google.com" }).returning()
      return { c: c.id, e: e.id }
    })
    put("dinner")
    const c = await pickCalendar(u, { id: "home@group", name: "Home", writable: true, primary: false })
    expect(c.id).toBe(id.c)
    await syncGoogleCalendar(u, c.id, tz)
    expect((await all()).filter((e) => e.calendarId === c.id)).toMatchObject([{ id: id.e, title: "dinner", externalId: "dinner", externalSource: "google" }])
  })

  it("lets one of two syncs at once win", async () => {
    put("a")
    const r = await Promise.all([sync(), sync()])
    expect(r.every((x) => x.ok)).toBe(true)
    expect(await all()).toHaveLength(1)
  })

  it("asks to connect again when the permission is gone", async () => {
    fake.fail = (m) => (m === "TOKEN" ? 400 : undefined)
    expect(await sync()).toMatchObject({ ok: false, error: expect.stringContaining("connected again") })
    expect((await withUser(u, (tx) => tx.select().from(googleConnections)))[0].status).toBe("reconnect")
  })
})

describe("writing", () => {
  it("adds, changes, deletes and brings back an event in both places", async () => {
    const r = await createEvent(form({ reminders: [15] }))
    expect(r.ok).toBe(true)
    const id = r.id!
    const gid = id.replaceAll("-", "")
    expect(fake.store.get(gid)).toMatchObject({ summary: "Lab", reminders: { useDefault: false } })
    expect(fake.calls.every((c) => c.method === "GET" || c.query.get("sendUpdates") === "none")).toBe(true)
    expect((await all())[0]).toMatchObject({ id, externalId: gid, externalSource: "google" })

    fake.put({ ...fake.store.get(gid)!, conferenceData: "meet" } as never)
    await sync()
    expect(await updateEvent(id, form({ title: "Lab 2" }), "all", null)).toEqual({ ok: true })
    expect(fake.calls.at(-1)).toMatchObject({ method: "PATCH", body: { summary: "Lab 2" } })
    expect(Object.keys(fake.calls.at(-1)!.body)).toEqual(["summary"])
    expect(fake.store.get(gid)).toMatchObject({ summary: "Lab 2", conferenceData: "meet" })

    const d = await deleteEvent(id, "all", null)
    expect(fake.store.get(gid)!.status).toBe("cancelled")
    expect(await all()).toHaveLength(0)
    expect(await restoreEvent(d.undo!)).toEqual({ ok: true })
    expect(fake.store.get(gid)!.status).toBe("confirmed")
    await sync()
    expect((await all()).map((e) => [e.id, e.title])).toEqual([[id, "Lab 2"]])
  })

  it.each([
    ["Google is down", 503, "didn't answer"],
    ["Google refuses", 400, "didn't accept"],
  ])("changes nothing when %s", async (_, status, text) => {
    const { id } = await createEvent(form())
    const before = await all()
    fake.fail = (m) => (m === "GET" ? undefined : status)
    expect(await createEvent(form())).toMatchObject({ ok: false, error: expect.stringContaining(text) })
    expect(await updateEvent(id!, form({ title: "X" }), "all", null)).toMatchObject({ ok: false })
    expect(await deleteEvent(id!, "all", null)).toMatchObject({ ok: false })
    expect(await all()).toEqual(before)
  })

  it("doesn't overwrite a change made in Google, and shows it", async () => {
    const { id } = await createEvent(form())
    const gid = id!.replaceAll("-", "")
    fake.put({ ...fake.store.get(gid)!, summary: "From Google" })
    expect(await updateEvent(id!, form({ title: "Mine" }), "all", null)).toMatchObject({ ok: false, error: expect.stringContaining("changed in Google") })
    expect(fake.store.get(gid)!.summary).toBe("From Google")
    expect((await all())[0].title).toBe("From Google")
    expect(await updateEvent(id!, form({ title: "Mine" }), "all", null)).toEqual({ ok: true })
  })

  it("asks for a new token once when one is refused", async () => {
    await createEvent(form())
    let refused = false
    fake.fail = () => (refused ? undefined : ((refused = true), 401))
    expect(await createEvent(form())).toMatchObject({ ok: true })
    expect(fake.tokens).toBe(2)
  })

  it("leaves events with guests and calendars that are view only alone", async () => {
    put("party", { attendees: [{ self: true }, {}] })
    await sync()
    const [e] = await all()
    expect(await updateEvent(e.id, form(), "all", null)).toMatchObject({ ok: false, error: expect.stringContaining("Google") })
    await withUser(u, (tx) => tx.update(calendars).set({ googleWritable: false }))
    expect(await createEvent(form())).toMatchObject({ ok: false, field: "calendarId" })
  })
})

describe("repeating events", () => {
  const start = (d: string) => new Date(`${d}T02:00:00Z`).toISOString()
  const weekly = () => form({ title: "Class", freq: "weekly", days: ["MO"], until: "2027-03-29" })
  /** The same days whether they come from the change itself or from reading Google again. */
  const agree = async (want: string[]) => {
    expect((await days()).sort()).toEqual(want)
    await withUser(u, (tx) => tx.update(calendars).set({ syncToken: null }))
    expect(await sync()).toMatchObject({ ok: true })
    expect((await days()).sort()).toEqual(want)
  }

  it("changes and deletes only this one, and undoes it", async () => {
    const { id } = await createEvent(weekly())
    expect(await updateEvent(id!, { ...weekly(), title: "Quiz", startDate: "2027-03-09", endDate: "2027-03-09" }, "this", start("2027-03-08"))).toEqual({ ok: true })
    const d = await deleteEvent(id!, "this", start("2027-03-15"))
    await agree(["03-01 09:00 Class", "03-09 09:00 Quiz", "03-22 09:00 Class", "03-29 09:00 Class"])
    expect(await restoreEvent(d.undo!)).toEqual({ ok: true })
    await agree(["03-01 09:00 Class", "03-09 09:00 Quiz", "03-15 09:00 Class", "03-22 09:00 Class", "03-29 09:00 Class"])
  })

  it("changes this and following, as a new series", async () => {
    const { id } = await createEvent(weekly())
    expect(await updateEvent(id!, { ...weekly(), title: "Lab", startDate: "2027-03-15", endDate: "2027-03-15", startTime: "13:00", endTime: "14:00" }, "following", start("2027-03-15"))).toEqual({ ok: true })
    await agree(["03-01 09:00 Class", "03-08 09:00 Class", "03-15 13:00 Lab", "03-22 13:00 Lab", "03-29 13:00 Lab"])
    expect(await all()).toHaveLength(2)
  })

  it("takes the new series back when the old one can't be ended", async () => {
    const { id } = await createEvent(weekly())
    fake.fail = (m) => (m === "PATCH" ? 503 : undefined)
    expect(await updateEvent(id!, { ...weekly(), title: "Lab", startDate: "2027-03-15", endDate: "2027-03-15" }, "following", start("2027-03-15"))).toMatchObject({ ok: false })
    fake.fail = null
    await agree(["03-01 09:00 Class", "03-08 09:00 Class", "03-15 09:00 Class", "03-22 09:00 Class", "03-29 09:00 Class"])
  })

  it("deletes this and following, and undoes it", async () => {
    const { id } = await createEvent(weekly())
    const d = await deleteEvent(id!, "following", start("2027-03-15"))
    await agree(["03-01 09:00 Class", "03-08 09:00 Class"])
    expect(await restoreEvent(d.undo!)).toEqual({ ok: true })
    await agree(["03-01 09:00 Class", "03-08 09:00 Class", "03-15 09:00 Class", "03-22 09:00 Class", "03-29 09:00 Class"])
  })

  it("changes all events", async () => {
    const { id } = await createEvent(weekly())
    expect(await updateEvent(id!, { ...weekly(), title: "Physics", startDate: "2027-03-08", endDate: "2027-03-08", startTime: "11:00", endTime: "12:00" }, "all", start("2027-03-08"))).toEqual({ ok: true })
    await agree(["03-01 11:00 Physics", "03-08 11:00 Physics", "03-15 11:00 Physics", "03-22 11:00 Physics", "03-29 11:00 Physics"])
  })
})

describe("time planned for a task (AG-16)", () => {
  const block = async (o: Partial<EventInput> = {}) => {
    const id = await withUser(u, async (tx) => {
      const [l] = await tx.insert(taskLists).values({ userId: u, name: "Inbox", position: 0 }).returning()
      return (await tx.insert(tasks).values({ userId: u, listId: l.id, title: "Essay", position: 0 }).returning())[0].id
    })
    const r = await createEvent(form({ title: "Essay", ...o }), undefined, id)
    expect(r.ok).toBe(true)
    return { task: id, event: r.id!, gid: r.id!.replaceAll("-", "") }
  }
  const past = { startDate: "2026-01-05", endDate: "2026-01-05" }
  const taskRow = async (id: string) => (await withUser(u, (tx) => tx.select().from(tasks).where(eq(tasks.id, id))))[0]

  it("goes and comes back with the task, in Google too; what has passed stays", async () => {
    const b = await block()
    expect(await createEvent(form(past), undefined, b.task)).toMatchObject({ ok: true })
    const d = await setTaskDeleted(b.task, true)
    expect(d).toMatchObject({ ok: true, undo: [expect.any(String)] })
    expect((await all()).map((e) => e.id)).not.toContain(b.event)
    expect(await all()).toHaveLength(1)
    expect(fake.store.get(b.gid)!.status).toBe("cancelled")
    expect(await setTaskDeleted(b.task, false, d.undo)).toMatchObject({ ok: true })
    expect((await all()).find((e) => e.id === b.event)).toMatchObject({ taskId: b.task })
    expect(fake.store.get(b.gid)!.status).toBe("confirmed")

    const many = await bulkUpdateTasks({ ids: [b.task], op: { kind: "delete", deleted: true } })
    expect(await all()).toHaveLength(1)
    await bulkUpdateTasks({ ids: [b.task], op: { kind: "delete", deleted: false, undo: many.undo } })
    expect(await all()).toHaveLength(2)
  })

  it("keeps the task when Google can't delete the block", async () => {
    const b = await block()
    fake.fail = (m) => (m === "DELETE" ? 503 : undefined)
    expect(await setTaskDeleted(b.task, true)).toMatchObject({ ok: false })
    expect((await taskRow(b.task)).deletedAt).toBeNull()
    expect(await all()).toHaveLength(1)
  })

  it("only for the user's own open tasks", async () => {
    const [b] = await db.insert(users).values({ name: "B", email: `block-${Date.now()}@test.invalid` }).returning({ id: users.id })
    const other = await withUser(b.id, async (tx) => {
      const [l] = await tx.insert(taskLists).values({ userId: b.id, name: "Inbox", position: 0 }).returning()
      return (await tx.insert(tasks).values({ userId: b.id, listId: l.id, title: "Theirs", position: 0 }).returning())[0].id
    })
    expect(await createEvent(form(), undefined, other)).toEqual({ ok: false, error: "Task not found" })
    await db.delete(users).where(eq(users.id, b.id))
  })

  it("opens the form with the task's title and length in a free slot", async () => {
    const { task } = await block()
    await withUser(u, (tx) => tx.update(tasks).set({ estimateMinutes: 90 }))
    const r = await blockForm(task, "2027-03-01")
    expect(r).toMatchObject({ ok: true, form: { title: "Essay", startDate: "2027-03-01", startTime: "10:00", endTime: "11:30" } })
  })
})

it("another user can't see the connection", async () => {
  const [b] = await db.insert(users).values({ name: "B", email: `google-b-${Date.now()}@test.invalid` }).returning({ id: users.id })
  expect(await withUser(b.id, (tx) => tx.select().from(googleConnections))).toEqual([])
  await db.delete(users).where(eq(users.id, b.id))
})

it("the state and the channel token only fit who they were made for", () => {
  const s = newState("session")
  expect(validState(s, s, "session")).toBe(true)
  expect(validState(s, s, "other")).toBe(false)
  expect(validState(s, undefined, "session")).toBe(false)
  const t = channelToken(u, cal)
  expect(readChannelToken(t)).toEqual({ userId: u, calendarId: cal })
  expect(readChannelToken(t.replace(cal, u))).toBeNull()
  expect(readChannelToken(null)).toBeNull()
})
