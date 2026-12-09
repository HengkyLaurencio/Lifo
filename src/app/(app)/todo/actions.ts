"use server"

import { and, asc, eq, gt, gte, inArray, isNotNull, isNull, lt, sql } from "drizzle-orm"
import { refresh } from "next/cache"
import { z } from "zod"
import { type Tx, withUser } from "@/db"
import { events, notifications, taskLabels, taskLists, tasks } from "@/db/schema"
import { addDays, formatDue, todayIn, zonedToUtc } from "@/lib/dates"
import { labelIds } from "@/lib/labels-db"
import { parseQuickAdd } from "@/lib/quick-add"
import { requireUnlocked } from "@/lib/session"
import { getSettings } from "@/lib/settings"
import { buildTaskRule, nextDue } from "@/lib/todo"
import { firstIssue } from "@/lib/result"

type Result = { ok: true } | { ok: false; error: string; field?: string }
type Task = typeof tasks.$inferSelect

async function context() {
  const { userId } = await requireUnlocked()
  const { timezone } = await getSettings(userId)
  return { userId, tz: timezone }
}

/** TD-08: one pending reminder per task, rescheduled whenever the task changes. */
async function syncReminder(tx: Tx, t: Task, tz: string) {
  await tx
    .delete(notifications)
    .where(and(eq(notifications.sourceType, "tasks"), eq(notifications.sourceId, t.id), isNull(notifications.sentAt)))
  if (t.status !== "open" || t.deletedAt || !t.dueDate || !t.dueTime || t.reminderMinutes == null) return
  const at = new Date(zonedToUtc(t.dueDate, t.dueTime, tz).getTime() - t.reminderMinutes * 60_000)
  if (at.getTime() <= Date.now()) return
  await tx
    .insert(notifications)
    .values({
      userId: t.userId,
      type: "task",
      sourceType: "tasks",
      sourceId: t.id,
      title: t.title,
      body: `Due ${formatDue(t.dueDate, t.dueTime, todayIn(tz, at))}`,
      scheduledFor: at,
    })
    .onConflictDoNothing()
}

/** A list the user owns (RLS hides other users' lists; FK checks alone would not). */
async function ownList(tx: Tx, listId: string) {
  const [l] = await tx.select({ id: taskLists.id }).from(taskLists).where(eq(taskLists.id, listId))
  return l?.id
}

async function nextPosition(tx: Tx, listId: string) {
  const [r] = await tx
    .select({ p: sql<number>`coalesce(max(${tasks.position}), -1) + 1` })
    .from(tasks)
    .where(eq(tasks.listId, listId))
  return Number(r.p)
}

const clientAdd = z.object({ id: z.uuid(), at: z.number().int() })

/**
 * TD-01: one line of text, parsed for date, time, #list and !priority.
 * `client` (id + time typed) makes offline replays idempotent and keeps "today"/"tomorrow" as they were meant.
 */
export async function quickAddTask(
  input: string,
  listId: string | null,
  day: "today" | "tomorrow" | null,
  client?: { id: string; at: number },
): Promise<Result> {
  const { userId, tz } = await context()
  const c = clientAdd.safeParse(client)
  // a typed time in the future (clock skew) counts as now
  const today = todayIn(tz, c.data ? new Date(Math.min(c.data.at, Date.now())) : undefined)
  const p = parseQuickAdd(input.slice(0, 600), today)
  return withUser(userId, async (tx) => {
    let list: string | undefined
    let label: string | null = null
    const title = p.title
    if (p.listName) {
      const [l] = await tx
        .select({ id: taskLists.id })
        .from(taskLists)
        .where(and(sql`lower(${taskLists.name}) = lower(${p.listName})`, isNull(taskLists.archivedAt)))
      list = l?.id
      if (!list) label = p.listName // TD-09: "#thesis" that is not a list is a label
    }
    if (!title) return { ok: false, error: "Add a title" }
    if (title.length > 500) return { ok: false, error: "At most 500 characters" }
    list ??= listId ? await ownList(tx, listId) : undefined
    if (!list) {
      const [inbox] = await tx.select({ id: taskLists.id }).from(taskLists).where(eq(taskLists.isInbox, true))
      list = inbox.id
    }
    const dueDate = p.dueDate ?? (day === "today" ? today : day === "tomorrow" ? addDays(today, 1) : null)
    const [t] = await tx
      .insert(tasks)
      .values({
        id: c.data?.id,
        userId,
        listId: list,
        title,
        dueDate,
        dueTime: p.dueTime,
        priority: p.priority ?? 0,
        recurrenceRule: p.repeat && dueDate ? buildTaskRule(p.repeat, dueDate) : null,
        position: await nextPosition(tx, list),
      })
      .onConflictDoNothing()
      .returning({ id: tasks.id })
    const names = label ? [label, ...p.labels] : p.labels
    if (t && names.length) {
      const ids = await labelIds(tx, userId, names)
      await tx.insert(taskLabels).values(ids.map((labelId) => ({ taskId: t.id, labelId })))
    }
    refresh()
    return { ok: true }
  })
}

/**
 * TD-05, TD-11: finishing a recurring task creates the next one (history is kept);
 * Undo removes that new task again, so the status is exactly as before.
 */
export async function setTaskDone(id: string, done: boolean): Promise<Result> {
  const { userId, tz } = await context()
  return withUser(userId, async (tx) => {
    const [before] = await tx.select().from(tasks).where(and(eq(tasks.id, id), isNull(tasks.deletedAt))).for("update")
    if (!before) return { ok: false, error: "Task not found" }
    if ((before.status === "done") === done) return { ok: true }
    const [t] = await tx
      .update(tasks)
      // now(): the same clock as the next task's created_at, which Undo matches on
      .set({ status: done ? "done" : "open", completedAt: done ? sql`now()` : null })
      .where(eq(tasks.id, id))
      .returning()
    await syncReminder(tx, t, tz)
    if (t.recurrenceRule && t.dueDate) {
      const next = and(
        eq(tasks.listId, t.listId),
        eq(tasks.title, t.title),
        eq(tasks.recurrenceRule, t.recurrenceRule),
        eq(tasks.dueDate, nextDue(t.recurrenceRule, t.dueDate)),
        eq(tasks.status, "open"),
        isNull(tasks.deletedAt),
      )
      if (done) {
        const [exists] = await tx.select({ id: tasks.id }).from(tasks).where(next)
        if (!exists) {
          const [n] = await tx
            .insert(tasks)
            .values({
              userId,
              listId: t.listId,
              eventId: t.eventId,
              title: t.title,
              notes: t.notes,
              dueDate: nextDue(t.recurrenceRule, t.dueDate),
              dueTime: t.dueTime,
              priority: t.priority,
              reminderMinutes: t.reminderMinutes,
              recurrenceRule: t.recurrenceRule,
              position: await nextPosition(tx, t.listId),
            })
            .returning()
          const own = await tx.select({ labelId: taskLabels.labelId }).from(taskLabels).where(eq(taskLabels.taskId, t.id))
          if (own.length) await tx.insert(taskLabels).values(own.map((l) => ({ taskId: n.id, labelId: l.labelId })))
          await syncReminder(tx, n, tz)
        }
      } else if (before.completedAt) {
        const gone = await tx
          .delete(tasks)
          .where(and(next, gte(tasks.createdAt, before.completedAt)))
          .returning({ id: tasks.id })
        if (gone.length)
          await tx
            .delete(notifications)
            .where(and(eq(notifications.sourceType, "tasks"), inArray(notifications.sourceId, gone.map((g) => g.id)), isNull(notifications.sentAt)))
      }
    }
    refresh()
    return { ok: true }
  })
}

const taskFields = z.object({
  title: z.string().trim().min(1, "Add a title").max(500, "At most 500 characters"),
  notes: z.string().max(10_000, "Notes are too long").nullable(),
  dueDate: z.iso.date().nullable(),
  dueTime: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
    .nullable(),
  priority: z.number().int().min(0).max(3),
  listId: z.uuid(),
  reminderMinutes: z.number().int().min(0).max(10_080).nullable(),
  recurrenceRule: z
    .string()
    .regex(/^FREQ=(DAILY(;INTERVAL=\d{1,3})?|WEEKLY;BYDAY=(SU|MO|TU|WE|TH|FR|SA)(,(SU|MO|TU|WE|TH|FR|SA)){0,6}|MONTHLY;BYMONTHDAY=([1-9]|[12]\d|3[01]))$/)
    .nullable(),
  labels: z.array(z.string().trim().min(1).max(30, "Labels have at most 30 characters")).max(10, "At most 10 labels"),
})
type Fields = Pick<z.infer<typeof taskFields>, "dueDate" | "dueTime" | "recurrenceRule" | "reminderMinutes">
const consistent = <T extends z.ZodType<Fields>>(s: T) =>
  s
    .refine((v) => !v.dueTime || v.dueDate, { message: "Pick a date for the time", path: ["dueTime"] })
    .refine((v) => !v.recurrenceRule || v.dueDate, { message: "Pick a date to repeat from", path: ["recurrenceRule"] })
    .refine((v) => v.reminderMinutes == null || v.dueTime, { message: "Reminders need a time", path: ["reminderMinutes"] })

const taskInput = consistent(taskFields)
const newTaskInput = consistent(
  taskFields.extend({
    listId: z.uuid().nullable(),
    subtasks: z.array(z.string().trim().min(1).max(500, "At most 500 characters")).max(50, "At most 50 subtasks"),
  }),
)

export type TaskInput = z.input<typeof taskInput>
export type NewTaskInput = z.input<typeof newTaskInput>

/**
 * TD-15/16: a task with every field set in the Add task form. `clientId` makes offline replays idempotent.
 * No list = Inbox.
 */
export async function createTask(input: NewTaskInput, clientId?: string): Promise<Result & { id?: string }> {
  const { userId, tz } = await context()
  const v = newTaskInput.safeParse(input)
  if (!v.success) return firstIssue(v.error)
  const id = z.uuid().safeParse(clientId).data
  return withUser(userId, async (tx) => {
    const { labels, subtasks, listId, ...fields } = v.data
    let list = listId ? await ownList(tx, listId) : undefined
    if (listId && !list) return { ok: false, error: "List not found", field: "listId" }
    if (!list) {
      const [inbox] = await tx.select({ id: taskLists.id }).from(taskLists).where(eq(taskLists.isInbox, true))
      list = inbox.id
    }
    let position = await nextPosition(tx, list)
    const [t] = await tx
      .insert(tasks)
      .values({ id, userId, listId: list, ...fields, notes: fields.notes?.trim() || null, position: position++ })
      .onConflictDoNothing()
      .returning()
    if (!t) return { ok: true, id } // already synced
    const ids = await labelIds(tx, userId, labels)
    if (ids.length) await tx.insert(taskLabels).values(ids.map((labelId) => ({ taskId: t.id, labelId })))
    if (subtasks.length)
      await tx.insert(tasks).values(subtasks.map((title) => ({ userId, listId: list, parentTaskId: t.id, title, position: position++ })))
    await syncReminder(tx, t, tz)
    refresh()
    return { ok: true, id: t.id }
  })
}

/** TD-02/03/07/08 */
export async function updateTask(id: string, input: TaskInput): Promise<Result> {
  const { userId, tz } = await context()
  const v = taskInput.safeParse(input)
  if (!v.success) return firstIssue(v.error)
  return withUser(userId, async (tx) => {
    if (!(await ownList(tx, v.data.listId))) return { ok: false, error: "List not found" }
    const { labels, ...fields } = v.data
    const [t] = await tx
      .update(tasks)
      .set({ ...fields, notes: fields.notes?.trim() || null })
      .where(and(eq(tasks.id, id), isNull(tasks.deletedAt)))
      .returning()
    if (!t) return { ok: false, error: "Task not found" }
    await syncReminder(tx, t, tz)
    await tx.update(tasks).set({ listId: t.listId }).where(eq(tasks.parentTaskId, t.id)) // subtasks follow their parent
    await tx.delete(taskLabels).where(eq(taskLabels.taskId, t.id))
    const ids = await labelIds(tx, userId, labels)
    if (ids.length) await tx.insert(taskLabels).values(ids.map((labelId) => ({ taskId: t.id, labelId })))
    refresh()
    return { ok: true }
  })
}

/** TD-07: soft delete to Trash (purged after 30 days by the cleanup job). */
export async function setTaskDeleted(id: string, deleted: boolean): Promise<Result> {
  const { userId, tz } = await context()
  return withUser(userId, async (tx) => {
    const [t] = await tx
      .update(tasks)
      .set({ deletedAt: deleted ? new Date() : null })
      .where(and(eq(tasks.id, id), deleted ? isNull(tasks.deletedAt) : isNotNull(tasks.deletedAt)))
      .returning()
    if (!t) return { ok: false, error: "Task not found" }
    await syncReminder(tx, t, tz)
    refresh()
    return { ok: true }
  })
}

const listName = z.string().trim().min(1, "Add a name").max(50, "At most 50 characters")

/** TD-04 */
export async function createList(name: string): Promise<Result & { id?: string }> {
  const { userId } = await context()
  const v = listName.safeParse(name)
  if (!v.success) return firstIssue(v.error)
  return withUser(userId, async (tx) => {
    const [r] = await tx.select({ p: sql<number>`coalesce(max(${taskLists.position}), 0) + 1` }).from(taskLists)
    const [l] = await tx
      .insert(taskLists)
      .values({ userId, name: v.data, position: Number(r.p) })
      .returning({ id: taskLists.id })
    refresh()
    return { ok: true, id: l.id }
  })
}

export async function renameList(id: string, name: string): Promise<Result> {
  const { userId } = await context()
  const v = listName.safeParse(name)
  if (!v.success) return firstIssue(v.error)
  await withUser(userId, (tx) =>
    tx
      .update(taskLists)
      .set({ name: v.data })
      .where(and(eq(taskLists.id, id), eq(taskLists.isInbox, false))),
  )
  refresh()
  return { ok: true }
}

/** Swap with the neighbouring active list. Inbox stays first. */
export async function moveList(id: string, direction: -1 | 1): Promise<Result> {
  const { userId } = await context()
  await withUser(userId, async (tx) => {
    const [l] = await tx.select().from(taskLists).where(and(eq(taskLists.id, id), eq(taskLists.isInbox, false)))
    if (!l) return
    const [n] = await tx
      .select()
      .from(taskLists)
      .where(
        and(
          eq(taskLists.isInbox, false),
          isNull(taskLists.archivedAt),
          direction < 0 ? lt(taskLists.position, l.position) : gt(taskLists.position, l.position),
        ),
      )
      .orderBy(direction < 0 ? sql`${taskLists.position} desc` : asc(taskLists.position))
      .limit(1)
    if (!n) return
    await tx.update(taskLists).set({ position: n.position }).where(eq(taskLists.id, l.id))
    await tx.update(taskLists).set({ position: l.position }).where(eq(taskLists.id, n.id))
  })
  refresh()
  return { ok: true }
}

/** Archived lists and their tasks leave the quick views until unarchived. */
export async function setListArchived(id: string, archived: boolean): Promise<Result> {
  const { userId } = await context()
  await withUser(userId, (tx) =>
    tx
      .update(taskLists)
      .set({ archivedAt: archived ? new Date() : null })
      .where(and(eq(taskLists.id, id), eq(taskLists.isInbox, false))),
  )
  refresh()
  return { ok: true }
}

/** TD-10: one level of subtasks; they live in the parent's list and have no date of their own. */
export async function addSubtask(parentId: string, title: string): Promise<Result> {
  const { userId } = await context()
  const v = z.string().trim().min(1, "Add a title").max(500, "At most 500 characters").safeParse(title)
  if (!v.success) return firstIssue(v.error)
  return withUser(userId, async (tx) => {
    const [p] = await tx
      .select()
      .from(tasks)
      .where(and(eq(tasks.id, parentId), isNull(tasks.parentTaskId), isNull(tasks.deletedAt)))
    if (!p) return { ok: false, error: "Task not found" }
    await tx.insert(tasks).values({ userId, listId: p.listId, parentTaskId: p.id, title: v.data, position: await nextPosition(tx, p.listId) })
    refresh()
    return { ok: true }
  })
}

/**
 * TD-12: move today's unfinished tasks to tomorrow (`back`: the given ones return to today, for Undo).
 * Returns the moved ids.
 */
export async function moveToTomorrow(back?: string[]): Promise<Result & { ids?: string[] }> {
  const { userId, tz } = await context()
  const today = todayIn(tz)
  const tomorrow = addDays(today, 1)
  if (back && !z.array(z.uuid()).min(1).max(1000).safeParse(back).success) return { ok: false, error: "Tasks not found" }
  return withUser(userId, async (tx) => {
    const moved = await tx
      .update(tasks)
      .set({ dueDate: back ? today : tomorrow })
      .where(
        and(
          eq(tasks.status, "open"),
          isNull(tasks.deletedAt),
          isNull(tasks.parentTaskId),
          eq(tasks.dueDate, back ? tomorrow : today),
          back ? inArray(tasks.id, back) : undefined,
        ),
      )
      .returning()
    for (const t of moved) await syncReminder(tx, t, tz)
    refresh()
    return { ok: true, ids: moved.map((t) => t.id) }
  })
}

/** TD-13: manual order within a list (ids in their new order). */
export async function reorderTasks(listId: string, ids: string[]): Promise<Result> {
  const { userId } = await context()
  const v = z.object({ listId: z.uuid(), ids: z.array(z.uuid()).max(1000) }).safeParse({ listId, ids })
  if (!v.success) return { ok: false, error: "List not found" }
  await withUser(userId, async (tx) => {
    for (const [i, id] of v.data.ids.entries())
      await tx.update(tasks).set({ position: i }).where(and(eq(tasks.id, id), eq(tasks.listId, v.data.listId)))
  })
  refresh()
  return { ok: true }
}

/** TD-14: a prep task in the Inbox, linked to the event and due on the occurrence's day. */
export async function createEventTask(eventId: string, date: string): Promise<Result> {
  const { userId } = await requireUnlocked()
  if (!z.uuid().safeParse(eventId).success || !z.iso.date().safeParse(date).success) return { ok: false, error: "Event not found" }
  return withUser(userId, async (tx) => {
    const [e] = await tx.select({ title: events.title }).from(events).where(eq(events.id, eventId))
    if (!e) return { ok: false, error: "Event not found" }
    const [inbox] = await tx.select({ id: taskLists.id }).from(taskLists).where(eq(taskLists.isInbox, true))
    await tx.insert(tasks).values({
      userId,
      listId: inbox.id,
      eventId,
      title: `Prepare: ${e.title}`.slice(0, 500),
      dueDate: date,
      position: await nextPosition(tx, inbox.id),
    })
    refresh()
    return { ok: true }
  })
}
