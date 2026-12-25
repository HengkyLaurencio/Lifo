// Finishing tasks on a throwaway user: the next occurrence, its subtasks, Undo, and many tasks at once. `pnpm test:db`.
import { and, asc, eq, isNull } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { db, withUser } from "@/db"
import { labels, notifications, taskLists, tasks, users } from "@/db/schema"
import { addDays, todayIn } from "./dates"
import { purgeUser } from "./jobs"
import { addPlainTask, markTasksDone, markTaskDone, syncReminders } from "./todo-db"

const tz = "Asia/Jakarta"
const today = todayIn(tz)
let u = ""
let list = ""

beforeAll(async () => {
  const [row] = await db.insert(users).values({ name: "Todo test", email: `todo-${Date.now()}@test.invalid` }).returning({ id: users.id })
  u = row.id
  await withUser(u, async (tx) => {
    const [l] = await tx.insert(taskLists).values({ userId: u, name: "Inbox", isInbox: true, position: 0 }).returning()
    list = l.id
  })
})

afterAll(async () => {
  if (u) await purgeUser(u).catch(() => {})
})

const open = () => withUser(u, (tx) => tx.select().from(tasks).where(and(eq(tasks.status, "open"), isNull(tasks.parentTaskId))).orderBy(asc(tasks.title)))

it("text from a web page stays text: no date, label, list or priority, and once on a replay (XT-11)", async () => {
  const task = { id: crypto.randomUUID(), title: "Pay tomorrow 2pm #work !3 every day", notes: "https://example.com/" }
  for (let i = 0; i < 2; i++) await withUser(u, (tx) => addPlainTask(tx, u, task))
  const all = await open()
  expect(all).toHaveLength(1)
  expect(all[0]).toMatchObject({ ...task, listId: list, dueDate: null, dueTime: null, priority: 0, recurrenceRule: null })
  expect(await withUser(u, (tx) => tx.select().from(labels))).toEqual([])
  await withUser(u, (tx) => tx.delete(tasks).where(eq(tasks.id, task.id)))
})

describe("finishing tasks", () => {
  it("a late repeating task goes to the first date after today with its subtasks; Undo removes both", async () => {
    const id = await withUser(u, async (tx) => {
      const [t] = await tx.insert(tasks).values({ userId: u, listId: list, title: "Clean", dueDate: addDays(today, -10), recurrenceRule: "FREQ=DAILY", position: 0 }).returning()
      await tx.insert(tasks).values(["Trash", "Dishes"].map((title, i) => ({ userId: u, listId: list, parentTaskId: t.id, title, status: "done" as const, position: i + 1 })))
      return t.id
    })
    await withUser(u, (tx) => markTaskDone(tx, u, tz, id, true))
    const [next] = await open()
    expect(next.dueDate).toBe(addDays(today, 1))
    const subs = () => withUser(u, (tx) => tx.select().from(tasks).where(eq(tasks.parentTaskId, next.id)).orderBy(asc(tasks.position)))
    expect((await subs()).map((s) => [s.title, s.status])).toEqual([["Trash", "open"], ["Dishes", "open"]])

    await withUser(u, (tx) => markTaskDone(tx, u, tz, id, false))
    expect((await open()).map((t) => t.id)).toEqual([id])
    expect(await subs()).toEqual([])
    await withUser(u, (tx) => tx.delete(tasks).where(eq(tasks.id, id)))
  })

  it("many at once: repeats, reminders and Undo stay per task", async () => {
    const soon = addDays(today, 2)
    const ids = await withUser(u, async (tx) => {
      const rows = await tx
        .insert(tasks)
        .values([
          { userId: u, listId: list, title: "A plain", dueDate: soon, dueTime: "09:00", reminderMinutes: 0, position: 0 },
          { userId: u, listId: list, title: "B weekly", dueDate: soon, dueTime: "09:00", reminderMinutes: 0, recurrenceRule: "FREQ=DAILY;INTERVAL=7", position: 1 },
        ])
        .returning()
      await syncReminders(tx, rows, tz)
      return rows.map((r) => r.id)
    })
    const reminders = async () => (await withUser(u, (tx) => tx.select().from(notifications))).map((n) => n.title).sort()
    expect(await reminders()).toEqual(["A plain", "B weekly"])

    expect((await withUser(u, (tx) => markTasksDone(tx, u, tz, ids, true))).sort()).toEqual([...ids].sort())
    expect(await withUser(u, (tx) => markTasksDone(tx, u, tz, ids, true))).toEqual([]) // already done: nothing for Undo to reopen
    expect((await open()).map((t) => [t.title, t.dueDate])).toEqual([["B weekly", addDays(soon, 7)]])
    expect(await reminders()).toEqual(["B weekly"]) // the next occurrence's

    await withUser(u, (tx) => markTasksDone(tx, u, tz, ids, false))
    expect((await open()).map((t) => t.id).sort()).toEqual([...ids].sort())
    expect(await reminders()).toEqual(["A plain", "B weekly"])
  })
})
