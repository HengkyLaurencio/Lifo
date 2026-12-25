// XT-02…04: the new tab API. A code opens its owner's tasks and notes only; replays and conflicts lose nothing. `pnpm test:db`.
import { eq, inArray } from "drizzle-orm"
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { db, withUser } from "@/db"
import { allowedEmails, calendars, events, extensionTokens, habitChecks, habits, notes, taskLists, tasks, users, userSettings } from "@/db/schema"
import { addDays, todayIn, zonedToUtc } from "@/lib/dates"
import type { Snapshot } from "@/lib/newtab"

// the marker in memory: the tests never touch the real one in Redis
const marker = vi.hoisted(() => ({ value: "1" as string | null }))
vi.mock("@/lib/send-gate", () => ({
  readActive: async () => marker.value,
  markActive: async () => (marker.value = String(Number(marker.value ?? 0) + 1)),
}))
const { createCode } = await import("@/lib/newtab-db")
const { POST } = await import("./route")

const today = todayIn("Asia/Jakarta")
const people: { id: string; email: string; code: string; list: string }[] = []
const uuid = () => crypto.randomUUID()

async function call(body: object, code: string | null = people[0].code) {
  const res = await POST(new Request("http://x/api/newtab", { method: "POST", headers: code ? { authorization: `Bearer ${code}` } : {}, body: JSON.stringify({ noteIds: [], ...body }) }))
  return { status: res.status, body: (await res.json()) as Snapshot & { unchanged?: true; error?: string } }
}
const sync = (more: object = {}, code?: string | null) => call({ op: "sync", version: null, day: today, timezone: "Asia/Jakarta", ...more }, code)
const addNote = (who: number, body: string) =>
  withUser(people[who].id, (tx) => tx.insert(notes).values({ userId: people[who].id, title: "Ideas", body }).returning()).then(([n]) => ({ id: n.id, base: n.updatedAt.toISOString() }))
const allNotes = () => withUser(people[0].id, (tx) => tx.select().from(notes))

beforeAll(async () => {
  for (const who of ["a", "b"]) {
    const email = `newtab-${who}-${Date.now()}@test.invalid`
    await db.insert(allowedEmails).values({ email })
    const [u] = await db.insert(users).values({ name: `New ${who}`, email, pinHash: "none" }).returning({ id: users.id })
    const list = await withUser(u.id, async (tx) => {
      await tx.insert(userSettings).values({ userId: u.id })
      const [l] = await tx.insert(taskLists).values({ userId: u.id, name: "Inbox", isInbox: true, position: 0 }).returning()
      return l.id
    })
    people.push({ id: u.id, email, code: await createCode(u.id, "Test"), list })
  }
})
afterAll(async () => {
  await db.delete(users).where(inArray(users.id, people.map((p) => p.id)))
  await db.delete(allowedEmails).where(inArray(allowedEmails.email, people.map((p) => p.email)))
})
beforeEach(async () => {
  await withUser(people[0].id, (tx) => tx.delete(notes))
})

describe("the connection code", () => {
  it("is required, and stored only as a hash", async () => {
    expect((await sync({}, null)).status).toBe(401)
    expect((await sync({}, `${people[0].code.slice(0, -1)}!`)).status).toBe(401)
    expect((await sync({}, `lifo_nt_${"x".repeat(43)}`)).status).toBe(401)
    const [row] = await db.select().from(extensionTokens).where(eq(extensionTokens.userId, people[0].id))
    expect(JSON.stringify(row)).not.toContain(people[0].code)
  })

  it("stops working when revoked, off the whitelist, or the account is deleted", async () => {
    const gone = await createCode(people[0].id, "Gone")
    expect((await sync({}, gone)).status).toBe(200)
    await call({ op: "disconnect" }, gone)
    expect((await sync({}, gone)).status).toBe(401)
    const b = people[1]
    await db.update(users).set({ deletedAt: new Date() }).where(eq(users.id, b.id))
    expect((await sync({}, b.code)).status).toBe(401)
    await db.update(users).set({ deletedAt: null }).where(eq(users.id, b.id))
    await db.delete(allowedEmails).where(eq(allowedEmails.email, b.email))
    expect((await sync({}, b.code)).status).toBe(401)
    await db.insert(allowedEmails).values({ email: b.email })
    expect((await sync({}, b.code)).status).toBe(200)
  })

  it("can't reach another user's tasks and notes", async () => {
    const theirs = await addNote(1, "secret")
    const [t] = await withUser(people[1].id, (tx) => tx.insert(tasks).values({ userId: people[1].id, listId: people[1].list, title: "Theirs", dueDate: today, position: 0 }).returning())
    const s = await sync({ noteIds: [theirs.id] })
    expect(JSON.stringify(s.body)).not.toMatch(/secret|Theirs/)
    expect((await call({ op: "set-done", id: t.id, done: true })).status).toBe(400)
    await call({ op: "save-note", ...theirs, copyId: uuid(), title: "Ideas", body: "changed" })
    const [n] = await withUser(people[1].id, (tx) => tx.select().from(notes).where(eq(notes.id, theirs.id)))
    expect(n.body).toBe("secret")
  })
})

describe("sync", () => {
  it("doesn't touch the database while the marker and the day are the same", async () => {
    const { version } = (await sync()).body
    const read = vi.spyOn(db, "select")
    const tx = vi.spyOn(db, "transaction")
    expect((await sync({ version })).body).toEqual({ unchanged: true })
    expect(read).not.toHaveBeenCalled()
    expect(tx).not.toHaveBeenCalled()
    read.mockRestore()
    tx.mockRestore()
    expect((await sync({ version, day: addDays(today, -1) })).body.day).toBe(today)
    expect((await sync({ version, force: true })).body.day).toBe(today)
  })
})

describe("tasks", () => {
  it("adds once on a replay, with Lifo's quick add rules", async () => {
    const add = { op: "add-task", id: uuid(), at: Date.now(), text: "Pay the bill 2pm !3" }
    await call(add)
    const { body } = await call(add)
    expect(body.tasks.filter((t) => t.id === add.id)).toEqual([{ id: add.id, title: "Pay the bill", dueDate: today, dueTime: "14:00:00", priority: 3, done: false }])
    expect((await call({ ...add, id: uuid(), text: " " })).status).toBe(400)
  })

  it("a task from a web page goes to the Inbox once, unread and not among today's (XT-11)", async () => {
    const save = { op: "save-task", id: uuid(), title: "Buy tomorrow #work", notes: "https://example.com/" }
    await call(save)
    const { status, body } = await call(save)
    expect(status).toBe(200)
    expect(body.tasks.some((t) => t.id === save.id)).toBe(false)
    const rows = await withUser(people[0].id, (tx) => tx.select().from(tasks).where(eq(tasks.title, save.title)))
    expect(rows).toMatchObject([{ id: save.id, notes: save.notes, dueDate: null, listId: people[0].list }])
  })

  it("checking off a repeating task creates the next one", async () => {
    const id = uuid()
    await call({ op: "add-task", id, at: Date.now(), text: "Stretch every day" })
    const { body } = await call({ op: "set-done", id, done: true })
    expect(body.tasks.find((t) => t.id === id)?.done).toBe(true)
    const all = await withUser(people[0].id, (tx) => tx.select().from(tasks).where(eq(tasks.title, "Stretch")))
    expect(all.map((t) => t.dueDate).sort()).toEqual([today, addDays(today, 1)])
  })
})

describe("notes", () => {
  it("saves on the version it started from, and answers with the next one", async () => {
    const n = await addNote(0, "one")
    const { body } = await call({ op: "save-note", ...n, copyId: uuid(), title: "Ideas", body: "two", noteIds: [n.id] })
    expect(body.notes[0]).toMatchObject({ id: n.id, body: "two" })
    expect(body.copied).toBe(false)
    expect((await call({ op: "save-note", id: n.id, base: body.notes[0].updatedAt, copyId: uuid(), title: "Ideas", body: "three" })).body.copied).toBe(false)
    expect((await allNotes()).map((x) => x.body)).toEqual(["three"])
  })

  it("keeps both texts when the note changed meanwhile, once", async () => {
    const n = await addNote(0, "one")
    await withUser(people[0].id, (tx) => tx.update(notes).set({ body: "from the phone", updatedAt: new Date(Date.now() + 5) }).where(eq(notes.id, n.id)))
    const save = { op: "save-note", ...n, copyId: uuid(), title: "Ideas", body: "from the new tab" }
    expect((await call(save)).body.copied).toBe(true)
    await call(save)
    expect((await allNotes()).map((x) => [x.title, x.body]).sort()).toEqual([
      ["Ideas (new tab copy)", "from the new tab"],
      ["Ideas", "from the phone"],
    ])
  })

  it("knows its own earlier text when that answer never arrived", async () => {
    const id = uuid()
    await call({ op: "save-note", id, base: null, copyId: uuid(), title: "List ", body: "eggs" })
    const next = { op: "save-note", id, base: null, copyId: uuid(), title: "List", body: "eggs, milk", sent: [{ title: "List ", body: "eggs" }] }
    expect((await call(next)).body.copied).toBe(false)
    expect((await allNotes()).map((n) => n.body)).toEqual(["eggs, milk"])
  })

  it("a replayed save changes nothing; a deleted note comes back as a copy", async () => {
    const n = await addNote(0, "one")
    const save = { op: "save-note", ...n, copyId: uuid(), title: "Ideas", body: "two" }
    await call(save)
    expect((await call(save)).body.copied).toBe(false)
    expect(await allNotes()).toHaveLength(1)
    await withUser(people[0].id, (tx) => tx.update(notes).set({ deletedAt: new Date() }).where(eq(notes.id, n.id)))
    expect((await call({ ...save, body: "three" })).body.copied).toBe(true)
    expect(await allNotes()).toHaveLength(2)
  })

  it("creates a new note, and moves an emptied one to Trash with its text", async () => {
    const id = uuid()
    const { body } = await call({ op: "save-note", id, base: null, copyId: uuid(), title: "", body: "fresh", noteIds: [id] })
    await call({ op: "save-note", id, base: body.notes[0].updatedAt, copyId: uuid(), title: "", body: " " })
    const [n] = await allNotes()
    expect(n.body).toBe("fresh")
    expect(n.deletedAt).not.toBeNull()
  })
})

describe("events and habits (XT-13)", () => {
  let allowed = ""
  const habitId = uuid()
  const at = (day: string, time: string) => zonedToUtc(day, time, "Asia/Jakarta")
  const checks = () => withUser(people[0].id, (tx) => tx.select().from(habitChecks))

  beforeAll(async () => {
    const userId = people[0].id
    allowed = await createCode(userId, "Agenda", true)
    await withUser(userId, async (tx) => {
      const [shown, hidden] = await tx
        .insert(calendars)
        .values([{ userId, name: "Mine" }, { userId, name: "Hidden", isVisible: false }])
        .returning()
      const event = (title: string, startsAt: Date, endsAt: Date, more: object = {}) => ({ userId, calendarId: shown.id, title, startsAt, endsAt, ...more })
      await tx.insert(events).values([
        event("Night shift", at(addDays(today, -1), "22:00"), at(today, "02:00")),
        event("Party", at(today, "23:00"), at(addDays(today, 1), "01:00"), { location: "Secret place" }),
        event("Yesterday", at(addDays(today, -1), "08:00"), at(addDays(today, -1), "09:00")),
        event("Until midnight", at(addDays(today, -1), "20:00"), at(today, "00:00")),
        event("Tomorrow", at(addDays(today, 1), "08:00"), at(addDays(today, 1), "09:00")),
        event("Hidden", at(today, "08:00"), at(today, "09:00"), { calendarId: hidden.id }),
      ])
      await tx.insert(habits).values([
        { id: habitId, userId, name: "Read", days: ["SU", "MO", "TU", "WE", "TH", "FR", "SA"], startsOn: addDays(today, -3), position: 0 },
        { userId, name: "Not yet", days: ["SU", "MO", "TU", "WE", "TH", "FR", "SA"], startsOn: addDays(today, 1), position: 1 },
      ])
    })
  })

  it("an old extension gets the answer it knows", async () => {
    for (const code of [people[0].code, allowed]) expect(Object.keys((await sync({}, code)).body).sort()).toEqual(["day", "name", "notes", "tasks", "timezone", "version"])
  })

  it("without permission nothing is read or ticked, and the answer says so", async () => {
    const { status, body } = await sync({ agenda: true })
    expect([status, body.agenda]).toEqual([200, null])
    expect(JSON.stringify(body)).not.toMatch(/Party|Read/)
    const tick = await call({ op: "set-habit", id: habitId, day: today, done: true, agenda: true })
    expect(tick.status).toBe(400)
    expect(tick.body.error).toContain("doesn't include habits")
    expect(await checks()).toEqual([])
  })

  it("shows today's events, also over midnight, without places, hidden calendars or habits of other days", async () => {
    const { body } = await sync({ agenda: true }, allowed)
    expect(body.agenda).toEqual({
      events: [
        { title: "Night shift", start: at(addDays(today, -1), "22:00").toISOString(), end: at(today, "02:00").toISOString(), allDay: false },
        { title: "Party", start: at(today, "23:00").toISOString(), end: at(addDays(today, 1), "01:00").toISOString(), allDay: false },
      ],
      habits: [{ id: habitId, name: "Read", done: false }],
    })
  })

  it("a tick sent twice counts once and can be undone; another user's habit is out of reach", async () => {
    const tick = { op: "set-habit", id: habitId, day: today, done: true, agenda: true }
    await call(tick, allowed)
    expect((await call(tick, allowed)).body.agenda?.habits).toEqual([{ id: habitId, name: "Read", done: true }])
    expect(await checks()).toHaveLength(1)
    expect((await call({ ...tick, done: false }, allowed)).body.agenda?.habits[0].done).toBe(false)
    expect(await checks()).toEqual([])
    expect((await call({ ...tick, day: addDays(today, 1) }, allowed)).status).toBe(400)
    const other = await createCode(people[1].id, "B", true)
    expect((await call(tick, other)).status).toBe(400)
  })
})
