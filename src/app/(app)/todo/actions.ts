"use server"

import { and, asc, eq, gt, inArray, isNotNull, isNull, lt, sql } from "drizzle-orm"
import { refresh } from "@/lib/refresh"
import { z } from "zod"
import { type Tx, withUser } from "@/db"
import { events, taskLabels, taskLists, tasks } from "@/db/schema"
import { type GoogleSteps, putBackEvent, removeBlocks } from "@/lib/agenda-db"
import { readUndo, signUndo } from "@/lib/agenda-undo"
import { addDays, todayIn } from "@/lib/dates"
import { changeEvents } from "@/lib/google-write"
import { labelIds } from "@/lib/labels-db"
import { addQuickTask, markTaskDone, markTasksDone, nextPosition, ownList, syncReminder, syncReminders } from "@/lib/todo-db"
import { requireUnlocked } from "@/lib/session"
import { getSettings } from "@/lib/settings"
import { firstIssue } from "@/lib/result"

type Result = { ok: true } | { ok: false; error: string; field?: string }

async function context() {
  const { userId } = await requireUnlocked()
  const { timezone } = await getSettings(userId)
  return { userId, tz: timezone }
}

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
  const r = await withUser(userId, (tx) => addQuickTask(tx, userId, tz, input, { listId, day, client }))
  if (r.ok) refresh()
  return r
}

/**
 * TD-05, TD-11: finishing a recurring task creates the next one (history is kept);
 * Undo removes that new task again, so the status is exactly as before.
 */
export async function setTaskDone(id: string, done: boolean): Promise<Result> {
  const { userId, tz } = await context()
  const r = await withUser(userId, (tx) => markTaskDone(tx, userId, tz, id, done))
  refresh()
  return r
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
  estimateMinutes: z.number().int().min(5).max(1440).nullish(), // left out: unchanged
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

type Undo = { undo?: string[] }

/** AG-16: tasks that go to Trash take their planned time along; Undo brings back what was signed then. */
async function moveBlocks(tx: Tx, userId: string, tz: string, ids: string[], deleted: boolean, undo: string[] | undefined, steps: GoogleSteps) {
  if (deleted) return (await removeBlocks(tx, userId, ids, tz, steps)).map((u) => signUndo(userId, u))
  for (const token of undo ?? []) {
    const u = readUndo(userId, token)
    if (u?.kind === "all" && ids.includes(u.event.taskId ?? "")) await putBackEvent(tx, userId, u, tz, steps)
  }
}

/** TD-07: soft delete to Trash (purged after 30 days by the cleanup job). `undo`: what the deletion returned. */
export async function setTaskDeleted(id: string, deleted: boolean, undo?: string[]): Promise<Result & Undo> {
  const { userId, tz } = await context()
  return changeEvents<Result & Undo>(userId, tz, async (tx, steps) => {
    const [t] = await tx
      .update(tasks)
      .set({ deletedAt: deleted ? new Date() : null })
      .where(and(eq(tasks.id, id), deleted ? isNull(tasks.deletedAt) : isNotNull(tasks.deletedAt)))
      .returning()
    if (!t) return { ok: false, error: "Task not found" }
    await syncReminder(tx, t, tz)
    const blocks = await moveBlocks(tx, userId, tz, [t.id], deleted, undo, steps)
    refresh()
    return { ok: true, undo: blocks }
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
          back
            ? inArray(tasks.id, back)
            : inArray(tasks.listId, tx.select({ id: taskLists.id }).from(taskLists).where(isNull(taskLists.archivedAt))),
        ),
      )
      .returning()
    await syncReminders(tx, moved, tz)
    refresh()
    return { ok: true, ids: moved.map((t) => t.id) }
  })
}

/** Each task's index in `ids`, so one UPDATE sets every position. */
const positionIn = (ids: string[]) => sql<number>`array_position(array[${sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `)}], ${tasks.id}) - 1`

/** TD-13: manual order within a list (ids in their new order). */
export async function reorderTasks(listId: string, ids: string[]): Promise<Result> {
  const { userId } = await context()
  const v = z.object({ listId: z.uuid(), ids: z.array(z.uuid()).max(1000) }).safeParse({ listId, ids })
  if (!v.success) return { ok: false, error: "List not found" }
  if (v.data.ids.length) await withUser(userId, (tx) => tx.update(tasks).set({ position: positionIn(v.data.ids) }).where(and(inArray(tasks.id, v.data.ids), eq(tasks.listId, v.data.listId))))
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

const bulkInput = z.object({
  ids: z.array(z.uuid()).min(1, "Select at least one task").max(200),
  op: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("done"), done: z.boolean() }),
    z.object({ kind: z.literal("delete"), deleted: z.boolean(), undo: z.array(z.string()).max(1000).optional() }),
    z.object({ kind: z.literal("date"), dueDate: z.iso.date().nullable() }),
    z.object({ kind: z.literal("list"), listId: z.uuid() }),
    z.object({ kind: z.literal("priority"), priority: z.number().int().min(0).max(3) }),
    z.object({ kind: z.literal("label"), name: z.string().trim().min(1).max(30) }),
  ]),
})

/** TD-20: one change for many tasks; done and delete follow the single-task rules (recurrence, reminders, Undo), in one transaction. */
export async function bulkUpdateTasks(input: z.input<typeof bulkInput>): Promise<Result & Undo & { changed?: number; ids?: string[] }> {
  const v = bulkInput.safeParse(input)
  if (!v.success) return { ok: false, error: v.error.issues[0].message }
  const { ids, op } = v.data
  const { userId, tz } = await context()
  return changeEvents<Result & Undo & { changed?: number; ids?: string[] }>(userId, tz, async (tx, steps) => {
    if (op.kind === "done") {
      const changed = await markTasksDone(tx, userId, tz, ids, op.done)
      refresh()
      return { ok: true, changed: changed.length, ids: changed }
    }
    if (op.kind === "delete") {
      const changed = await tx
        .update(tasks)
        .set({ deletedAt: op.deleted ? new Date() : null })
        .where(and(inArray(tasks.id, ids), op.deleted ? isNull(tasks.deletedAt) : isNotNull(tasks.deletedAt)))
        .returning()
      await syncReminders(tx, changed, tz)
      const undo = await moveBlocks(tx, userId, tz, ids, op.deleted, op.undo, steps)
      refresh()
      return { ok: true, changed: changed.length, undo }
    }
    const mine = and(inArray(tasks.id, ids), isNull(tasks.deletedAt))
    if (op.kind === "label") {
      const [labelId] = await labelIds(tx, userId, [op.name])
      const rows = await tx.select({ id: tasks.id }).from(tasks).where(mine)
      if (rows.length) await tx.insert(taskLabels).values(rows.map((r) => ({ taskId: r.id, labelId }))).onConflictDoNothing()
      refresh()
      return { ok: true, changed: rows.length }
    }
    if (op.kind === "list" && !(await ownList(tx, op.listId))) return { ok: false, error: "List not found" }
    const set = op.kind === "date" ? { dueDate: op.dueDate, ...(op.dueDate ? {} : { dueTime: null, reminderMinutes: null, recurrenceRule: null }) } : op.kind === "list" ? { listId: op.listId } : { priority: op.priority }
    const changed = await tx.update(tasks).set(set).where(mine).returning()
    // subtasks live in their parent's list
    if (op.kind === "list") await tx.update(tasks).set({ listId: op.listId }).where(inArray(tasks.parentTaskId, ids))
    if (op.kind === "date") await syncReminders(tx, changed, tz)
    refresh()
    return { ok: true, changed: changed.length }
  })
}
