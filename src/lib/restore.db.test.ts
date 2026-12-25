// AC-29: a real export through the real routes, erased and restored. Only throwaway users. `pnpm test:db`.
import { gzipSync } from "node:zlib"
import { eq, inArray, sql } from "drizzle-orm"
import type { PgTable } from "drizzle-orm/pg-core"
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { db, withUser } from "@/db"
import {
  budgets, calendars, categories, debts, eventExceptions, eventReminders, events, goals, habitChecks, habits, labels, links, noteImages, noteLabels, notes, notifications, payees,
  subscriptionCharges, subscriptions, taskLabels, taskLists, tasks, transactions, transactionSplits, transactionTemplates, users, userSettings, wallets,
} from "@/db/schema"
import { EXPORT_TABLES } from "./export-tables"
import type { Photo, RestoreResult } from "./restore"
import { RESTORED } from "./restore"
import { seedUser } from "./seed"
import { openZip, type Zip } from "./unzip"

const session = vi.hoisted(() => ({ userId: "", state: "unlocked" }))
vi.mock("@/lib/session", () => ({
  getAuthState: async () => ({ user: { id: session.userId }, session: { id: "s" }, state: session.state, deletedAt: null }),
  touch: async () => {},
}))
vi.mock("@/lib/pin-check", () => ({ checkPin: async (_u: string, _s: string, pin: string) => (pin === "135790" ? { ok: true } : { ok: false, error: "Wrong PIN" }) }))
vi.mock("@/lib/send-gate", () => ({ markActive: async () => null }))
const { POST: exportRoute } = await import("@/app/api/export/route")
const { POST: restoreRoute } = await import("@/app/api/restore/route")
const { POST: photoRoute } = await import("@/app/api/restore/photo/route")

let a = ""
let b = ""
const JPG = `data:image/jpeg;base64,${Buffer.from("a photo").toString("base64")}`
const PNG = `data:image/png;base64,${Buffer.from("a drawing").toString("base64")}`
const TABLES = Object.fromEntries(Object.values(EXPORT_TABLES).flatMap((m) => Object.entries(m))) as Record<string, PgTable>
type Data = Record<string, Record<string, Record<string, unknown>[]>> & { version: number }
type Dump = Record<string, Record<string, unknown>[]>

/** Every restored table of a user, in a fixed order. */
const dump = (userId: string) =>
  withUser(userId, async (tx) => {
    const out: Dump = {}
    for (const name of RESTORED) out[name] = ((await tx.select().from(TABLES[name])) as Record<string, unknown>[]).sort((x, y) => (JSON.stringify(x) < JSON.stringify(y) ? -1 : 1))
    return out
  })
const erase = (userId: string) =>
  withUser(userId, async (tx) => {
    for (const t of [transactions, subscriptions, budgets, tasks, taskLists, labels, notes, events, calendars, payees, goals, debts, transactionTemplates, wallets, categories, habits, links, notifications]) await tx.delete(t).where(sql`true`)
  })

async function exported() {
  const res = await exportRoute(new Request("http://x/api/export", { method: "POST", body: JSON.stringify({ pin: "135790" }) }))
  expect(res.status).toBe(200)
  const zip = await openZip(await res.blob())
  return { zip, data: JSON.parse(new TextDecoder().decode((await zip.read("data.json", 10_000_000))!)) as Data }
}
async function send(data: unknown, { dryRun = false, pin = "135790", packed = gzipSync(JSON.stringify(data)) } = {}) {
  const body = new FormData()
  body.set("pin", pin)
  body.set("dryRun", String(dryRun))
  body.set("data", new Blob([packed as BlobPart]))
  const res = await restoreRoute(new Request("http://x/api/restore", { method: "POST", body }))
  return { status: res.status, body: (await res.json()) as RestoreResult & { error?: string } }
}
const sendPhoto = async (photo: unknown, dataUrl: string) => {
  const res = await photoRoute(new Request("http://x/api/restore/photo", { method: "POST", body: JSON.stringify({ photo, dataUrl }) }))
  return { status: res.status, ...((await res.json()) as { added?: boolean }) }
}
async function photoFromZip(zip: Zip, p: Photo) {
  const [path, type] = p.kind === "receipt" ? [`photos/transactions/${p.id}.jpg`, "jpeg"] : [`photos/note_images/${p.id}.png`, "png"]
  return `data:image/${type};base64,${Buffer.from((await zip.read(path, 1000))!).toString("base64")}`
}
const totals = (r: RestoreResult) => Object.values(r.tables).reduce((s, c) => ({ added: s.added + c.added, here: s.here + c.here, skipped: s.skipped + c.skipped }), { added: 0, here: 0, skipped: 0 })

/** At least one row in every table that is restored, and a Google calendar that isn't. */
async function fill(userId: string) {
  const old = new Date("2025-03-01T02:03:04.000Z")
  const at = { createdAt: old, updatedAt: old }
  await withUser(userId, async (tx) => {
    const u = { userId, ...at }
    const [food, pay, extra] = await tx.insert(categories).values([{ ...u, name: "Food", kind: "expense" }, { ...u, name: "Salary", kind: "income" }, { ...u, name: "Coffee", kind: "expense" }]).returning()
    const [cash, bank] = await tx.insert(wallets).values([
      { ...u, name: "Cash", type: "cash", openingBalance: -5 },
      { ...u, name: "Bank", type: "bank", statementFormat: { date: "Tanggal", amount: "Jumlah", note: "Ket", type: null, dateFormat: "DD/MM/YYYY", positiveIsSpending: false } },
    ]).returning()
    const [payee] = await tx.insert(payees).values({ ...u, name: "Warung", defaultCategoryId: food.id }).returning()
    const [goal] = await tx.insert(goals).values({ ...u, name: "Trip", targetAmount: 1_000_000, walletId: bank.id }).returning()
    const [debt] = await tx.insert(debts).values({ ...u, direction: "i_owe", person: "Budi", amount: 50_000 }).returning()
    const [split, , bill, trashed] = await tx.insert(transactions).values([
      { ...u, walletId: cash.id, type: "expense", amount: 30_000, categoryId: food.id, payeeId: payee.id, debtId: debt.id, occurredOn: "2026-12-01", receiptUrl: JPG },
      { ...u, walletId: cash.id, toWalletId: bank.id, type: "transfer", amount: 10_000, goalId: goal.id, occurredOn: "2026-12-02" },
      { ...u, walletId: bank.id, type: "expense", amount: 54_990, categoryId: food.id, occurredOn: "2026-12-09", note: "Music" },
      { ...u, walletId: bank.id, type: "expense", amount: 9, categoryId: extra.id, occurredOn: "2026-12-09", deletedAt: new Date() },
      { ...u, walletId: bank.id, type: "income", amount: 9_000_000, categoryId: pay.id, occurredOn: "2026-12-01" },
    ]).returning()
    await tx.insert(transactionSplits).values([{ ...u, transactionId: split.id, categoryId: food.id, amount: 20_000 }, { ...u, transactionId: split.id, categoryId: extra.id, amount: 10_000 }])
    await tx.insert(transactionTemplates).values({ ...u, name: "Coffee", type: "expense", walletId: cash.id, categoryId: extra.id, payeeId: payee.id })
    await tx.insert(budgets).values({ ...u, categoryId: food.id, month: "2026-12-01", amount: 500_000 })
    const [sub] = await tx.insert(subscriptions).values({ ...u, name: "Music", amount: 54_990, cycleUnit: "month", billingAnchorDay: 9, nextBillingDate: "2099-01-09", walletId: bank.id, categoryId: food.id }).returning()
    await tx.insert(subscriptionCharges).values([
      { ...u, subscriptionId: sub.id, dueDate: "2026-12-09", amount: 54_990, status: "paid", transactionId: bill.id, resolvedAt: old },
      { ...u, subscriptionId: sub.id, dueDate: "2026-11-09", amount: 54_990, status: "pending", transactionId: trashed.id },
    ])
    const [label] = await tx.insert(labels).values({ ...u, name: "Home" }).returning()
    const [inbox, work] = await tx.insert(taskLists).values([{ ...u, name: "Inbox", isInbox: true, position: 0 }, { ...u, name: "Work", position: 1 }]).returning()
    const [own, google] = await tx.insert(calendars).values([{ ...u, name: "Personal", isDefault: true }, { ...u, name: "Google", googleId: "g@group", googleSynced: true, syncToken: "t" }]).returning()
    const [task, , done] = await tx.insert(tasks).values([
      { ...u, listId: work.id, title: "Report", dueDate: "2099-01-02", dueTime: "09:30", reminderMinutes: 15, estimateMinutes: 60, recurrenceRule: "FREQ=DAILY", position: 0 },
      { ...u, listId: inbox.id, title: "Milk", position: 0 },
      { ...u, listId: inbox.id, title: "Old", status: "done", completedAt: old, deletedAt: old, position: 1 },
    ]).returning()
    await tx.insert(tasks).values({ ...u, listId: work.id, parentTaskId: task.id, title: "Part one", position: 1 })
    await tx.insert(taskLabels).values({ taskId: task.id, labelId: label.id })
    const event = { ...u, startsAt: new Date("2026-12-07T02:00:00Z"), endsAt: new Date("2026-12-07T03:00:00Z") }
    const [series, meet] = await tx.insert(events).values([
      { ...event, calendarId: own.id, title: "Standup", recurrenceRule: "FREQ=WEEKLY;BYDAY=MO", recurrenceUntil: "2027-12-31", taskId: task.id },
      { ...event, calendarId: google.id, title: "Meet", externalSource: "google", externalId: "x1" },
    ]).returning()
    await tx.update(tasks).set({ eventId: series.id, updatedAt: old }).where(eq(tasks.id, done.id))
    await tx.insert(eventExceptions).values([{ ...u, eventId: series.id, originalStart: new Date("2026-12-14T02:00:00Z"), isCancelled: true }, { ...u, eventId: meet.id, originalStart: old, isCancelled: true }])
    await tx.insert(eventReminders).values([{ ...u, eventId: series.id, minutesBefore: 15 }, { ...u, eventId: meet.id, minutesBefore: 5 }])
    const [note] = await tx.insert(notes).values({ ...u, title: "Ideas", body: "Catatan ☕", eventId: series.id, tone: "peach" }).returning()
    await tx.insert(noteLabels).values({ noteId: note.id, labelId: label.id })
    await tx.insert(noteImages).values({ ...u, noteId: note.id, data: PNG })
    const [habit] = await tx.insert(habits).values({ ...u, name: "Read", days: ["MO", "FR"], startsOn: "2026-12-01", reminderTime: "20:00", position: 0 }).returning()
    await tx.insert(habitChecks).values({ habitId: habit.id, userId, day: "2026-12-04" })
    await tx.insert(links).values([
      { userId, aKind: "note", aId: note.id, bKind: "wallet", bId: cash.id, createdAt: old },
      { userId, aKind: "event", aId: meet.id, bKind: "note", bId: note.id, createdAt: old },
    ])
  })
}

/** What a restore brings back of a dump: everything but the Google calendar and what is in it. */
function withoutGoogle(d: Dump): Dump {
  const cals = new Set(d.calendars.filter((c) => c.googleId).map((c) => c.id))
  const gone = new Set(d.events.filter((e) => cals.has(e.calendarId)).map((e) => e.id))
  const keep = (r: Record<string, unknown>) => !cals.has(r.id) && !gone.has(r.id) && !gone.has(r.eventId) && !gone.has(r.aId) && !gone.has(r.bId)
  return Object.fromEntries(Object.entries(d).map(([name, rows]) => [name, rows.filter(keep)]))
}

beforeAll(async () => {
  const stamp = Date.now()
  const rows = await db.insert(users).values(["a", "b"].map((n) => ({ name: `Restore ${n}`, email: `restore-${n}-${stamp}@test.invalid` }))).returning({ id: users.id })
  ;[a, b] = rows.map((r) => r.id)
  await withUser(a, (tx) => tx.insert(userSettings).values({ userId: a }))
  await withUser(b, (tx) => tx.insert(userSettings).values({ userId: b }))
  await fill(b)
})
afterAll(async () => {
  for (const u of [a, b].filter(Boolean)) await erase(u)
  await db.delete(users).where(inArray(users.id, [a, b].filter(Boolean)))
})
beforeEach(async () => {
  session.userId = a
  session.state = "unlocked"
  await erase(a)
  await fill(a)
})

describe("export, erase, restore", () => {
  it("brings every table back as it was, and nothing twice", async () => {
    const before = await dump(a)
    for (const name of RESTORED) expect(before[name].length, name).toBeGreaterThan(0)
    const { zip, data } = await exported()
    expect(data.version).toBe(1)
    const [s] = await withUser(a, (tx) => tx.select().from(userSettings))
    expect(Date.now() - s.lastExportAt!.getTime()).toBeLessThan(60_000)
    await erase(a)

    const preview = await send(data, { dryRun: true })
    expect(Object.values(await dump(a)).flat()).toEqual([])
    const real = await send(data)
    expect(real.status).toBe(200)
    expect(preview.body).toEqual(real.body)
    expect(totals(real.body)).toMatchObject({ here: 0, skipped: 0 })
    expect(real.body.google).toBe(5) // calendar, event, exception, reminder, link
    expect(real.body.photos.map((p) => p.kind).sort()).toEqual(["note", "receipt"])
    for (const p of real.body.photos) expect(await sendPhoto(p, await photoFromZip(zip, p))).toEqual({ status: 200, added: true })

    expect(await dump(a)).toEqual(withoutGoogle(before))
    const waiting = await withUser(a, (tx) => tx.select().from(notifications))
    expect([...new Set(waiting.map((n) => n.sourceType))]).toEqual(expect.arrayContaining(["tasks", "subscriptions"]))

    const again = await send(data)
    expect(totals(again.body)).toMatchObject({ added: 0, skipped: 0 })
    expect(again.body.photos).toEqual([])
    expect(await dump(a)).toEqual(withoutGoogle(before))
  })

  it("keeps a paid bill paid, and the bill of a transaction in Trash linked", async () => {
    const { data } = await exported()
    await erase(a)
    await send(data)
    const c = await withUser(a, (tx) => tx.select({ due: subscriptionCharges.dueDate, status: subscriptionCharges.status, tx: transactions.amount }).from(subscriptionCharges).innerJoin(transactions, eq(transactions.id, subscriptionCharges.transactionId)).orderBy(subscriptionCharges.dueDate))
    expect(c).toEqual([{ due: "2026-11-09", status: "pending", tx: 9 }, { due: "2026-12-09", status: "paid", tx: 54_990 }])
  })

  it("uses the Inbox, calendar, categories, labels and payees a new account already has", async () => {
    const { data } = await exported()
    await erase(a)
    await seedUser(a)
    await withUser(a, async (tx) => {
      await tx.insert(labels).values({ userId: a, name: "HOME" })
      await tx.insert(payees).values({ userId: a, name: "warung" })
    })
    const r = await send(data)
    expect(totals(r.body).skipped).toBe(0)
    const d = await dump(a)
    expect(d.task_lists.filter((l) => l.isInbox)).toHaveLength(1)
    expect(d.calendars.map((c) => c.name)).toEqual(["Personal"])
    expect(d.categories.filter((c) => c.name === "Food")).toHaveLength(1)
    expect(d.categories.filter((c) => c.name === "Coffee")).toHaveLength(1)
    expect([d.labels.length, d.payees.length]).toEqual([1, 1])
    const food = d.categories.find((c) => c.name === "Food")!.id
    expect(d.budgets[0].categoryId).toBe(food)
    expect(d.transactions.find((t) => t.amount === 54_990)!.categoryId).toBe(food)
    expect(d.transactions.find((t) => t.amount === 30_000)!.payeeId).toBe(d.payees[0].id)
    expect(d.tasks.find((t) => t.title === "Milk")!.listId).toBe(d.task_lists.find((l) => l.isInbox)!.id)
    expect(d.events[0].calendarId).toBe(d.calendars[0].id)
    expect([d.task_labels[0].labelId, d.note_labels[0].labelId]).toEqual([d.labels[0].id, d.labels[0].id])
    expect(d.tasks).toHaveLength(4)
  })

  it("leaves items that changed since the backup alone, their parts too", async () => {
    const { data } = await exported()
    await withUser(a, async (tx) => {
      await tx.update(tasks).set({ title: "Changed" }).where(eq(tasks.title, "Milk"))
      // an edit saves the parts of a split again, with new ids
      const old = await tx.delete(transactionSplits).where(sql`true`).returning()
      await tx.insert(transactionSplits).values(old.map(({ userId, transactionId, categoryId, amount }) => ({ userId, transactionId, categoryId, amount })))
      await tx.delete(eventReminders).where(sql`true`)
      // the bill moved, which drops its unpaid charge
      await tx.delete(subscriptionCharges).where(eq(subscriptionCharges.status, "pending"))
      await tx.delete(notes).where(sql`true`)
    })
    const before = await dump(a)
    const r = await send(data)
    expect(totals(r.body).skipped).toBe(0)
    const after = await dump(a)
    expect(after.notes).toHaveLength(1)
    expect(after.note_labels).toHaveLength(1)
    for (const name of RESTORED.filter((n) => !["notes", "note_labels", "links"].includes(n) && n !== "note_images")) expect(after[name], name).toEqual(before[name])
  })
})

describe("a file that isn't what it says", () => {
  it("changes nothing of another user, and attaches nothing to their rows", async () => {
    session.userId = b
    const theirs = (await exported()).data
    const before = await dump(b)
    session.userId = a
    const mine = (await exported()).data
    await erase(a)

    // B's whole backup restored by A while B still has the rows
    const r = await send(theirs)
    expect(r.status).toBe(200)
    expect(totals(r.body)).toMatchObject({ added: 0, here: 0 })
    expect(r.body.photos).toEqual([])
    expect(Object.values(await dump(a)).flat()).toEqual([])

    // A's own rows, pointed at B's
    const theirId = (name: string) => before[name][0].id as string
    for (const t of mine.finance.transactions) t.walletId = theirId("wallets")
    for (const p of mine.finance.payees) p.defaultCategoryId = theirId("categories")
    for (const c of mine.finance.subscription_charges) c.transactionId = theirId("transactions")
    for (const t of mine.todo.tasks) t.parentTaskId = theirId("tasks")
    for (const t of mine.todo.task_labels) t.labelId = theirId("labels")
    for (const e of mine.agenda.events) e.taskId = theirId("tasks")
    for (const e of mine.agenda.event_reminders) e.eventId = theirId("events")
    for (const n of mine.notes.notes) n.eventId = theirId("events")
    for (const n of mine.notes.note_images) n.noteId = theirId("notes")
    for (const c of mine.habits.habit_checks) c.habitId = theirId("habits")
    for (const l of mine.links.links) l.bId = theirId(l.bKind === "wallet" ? "wallets" : "notes")
    for (const rows of Object.values(mine).flatMap((m) => (m && typeof m === "object" ? Object.values(m) : []))) if (Array.isArray(rows)) for (const row of rows) if (row.userId) row.userId = b
    const s = await send(mine)
    expect(s.status).toBe(200)
    const d = await dump(a)
    for (const empty of ["transactions", "transaction_splits", "task_labels", "event_reminders", "habit_checks", "links", "note_images"]) expect(d[empty], empty).toEqual([])
    expect(d.payees[0].defaultCategoryId).toBeNull()
    expect(d.subscription_charges.map((c) => c.transactionId)).toEqual([null, null])
    expect(d.tasks.map((t) => t.parentTaskId)).toEqual([null, null, null, null])
    expect([d.events[0].taskId, d.notes[0].eventId]).toEqual([null, null])
    expect(s.body.photos).toEqual([])
    expect(JSON.stringify(d)).not.toContain(b)
    expect(await dump(b)).toEqual(before)
  })

  it("rolls everything back for one row the database refuses", async () => {
    const { data } = await exported()
    await erase(a)
    data.finance.transactions[0].amount = -1
    const r = await send(data)
    expect([r.status, r.body.error]).toEqual([400, "Part of this backup can't be read. Nothing was added."])
    expect(Object.values(await dump(a)).flat()).toEqual([])
  })

  it("skips a repeat or time zone that would break the Agenda", async () => {
    const { data } = await exported()
    const [e] = data.agenda.events.filter((x) => x.title === "Standup")
    for (const bad of [{ recurrenceRule: "FREQ=SECONDLY" }, { recurrenceRule: "FREQ=DAILY;BYSECOND=1" }, { recurrenceRule: "nonsense" }, { timeZone: "Mars/Base" }]) {
      await erase(a)
      const r = await send({ ...data, agenda: { ...data.agenda, events: [{ ...e, ...bad }] } })
      expect(r.status).toBe(200)
      expect(r.body.tables.events).toEqual({ added: 0, here: 0, skipped: 1 })
    }
  })

  it("is refused locked, with a wrong PIN, damaged, or when it unpacks too large", async () => {
    const { data } = await exported()
    await erase(a)
    expect((await send(data, { pin: "000000" })).status).toBe(403)
    expect((await send(data, { packed: Buffer.from("not gzip") })).status).toBe(400)
    expect((await send(null, { packed: gzipSync("[") })).status).toBe(400)
    expect((await send(null, { packed: gzipSync(Buffer.alloc(41_000_000, " ")) })).status).toBe(413)
    expect((await send(null, { packed: Buffer.alloc(4_500_000) })).status).toBe(413)
    expect((await send({ ...data, version: 2 })).body.error).toContain("newer version")
    session.state = "locked"
    expect((await send(data)).status).toBe(401)
    expect((await sendPhoto({ kind: "receipt", id: a }, JPG)).status).toBe(401)
    expect(Object.values(await dump(a)).flat()).toEqual([])
  })
})

describe("photos", () => {
  it("go only to a row of this user that has none", async () => {
    const mine = await dump(a)
    const theirs = await dump(b)
    const receipt = (d: Dump, has: boolean) => ({ kind: "receipt", id: d.transactions.find((t) => !!t.receiptUrl === has)!.id })
    expect((await sendPhoto(receipt(mine, true), PNG)).added).toBe(false)
    expect((await sendPhoto(receipt(theirs, false), PNG)).added).toBe(false)
    expect((await sendPhoto(receipt(mine, false), "data:text/html;base64,aGk=")).status).toBe(400)
    expect((await sendPhoto({ kind: "note", id: crypto.randomUUID(), noteId: theirs.notes[0].id }, PNG)).added).toBe(false)
    expect((await sendPhoto({ kind: "note", id: theirs.note_images[0].id, noteId: mine.notes[0].id }, PNG)).added).toBe(false)
    expect(await dump(a)).toEqual(mine)
    expect(await dump(b)).toEqual(theirs)
    expect((await sendPhoto(receipt(mine, false), PNG)).added).toBe(true)
    const [t] = await withUser(a, (tx) => tx.select().from(transactions).where(eq(transactions.id, receipt(mine, false).id as string)))
    expect([t.receiptUrl, t.updatedAt.toISOString()]).toEqual([PNG, "2025-03-01T02:03:04.000Z"])
  })
})
