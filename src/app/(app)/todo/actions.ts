"use server"

import { and, asc, eq, gt, isNotNull, isNull, lt, sql } from "drizzle-orm"
import { refresh } from "next/cache"
import { z } from "zod"
import { type Tx, withUser } from "@/db"
import { notifications, taskLists, tasks } from "@/db/schema"
import { addDays, formatDue, todayIn, zonedToUtc } from "@/lib/dates"
import { parseQuickAdd } from "@/lib/quick-add"
import { requireUnlocked } from "@/lib/session"
import { getSettings } from "@/lib/settings"

type Result = { ok: true } | { ok: false; error: string }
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
    let title = p.title
    if (p.listName) {
      const [l] = await tx
        .select({ id: taskLists.id })
        .from(taskLists)
        .where(and(sql`lower(${taskLists.name}) = lower(${p.listName})`, isNull(taskLists.archivedAt)))
      list = l?.id
      if (!list) title = `${title} #${p.listName}`.trim() // unknown list: keep the text
    }
    if (!title) return { ok: false, error: "Add a title" }
    if (title.length > 500) return { ok: false, error: "At most 500 characters" }
    list ??= listId ? await ownList(tx, listId) : undefined
    if (!list) {
      const [inbox] = await tx.select({ id: taskLists.id }).from(taskLists).where(eq(taskLists.isInbox, true))
      list = inbox.id
    }
    const dueDate = p.dueDate ?? (day === "today" ? today : day === "tomorrow" ? addDays(today, 1) : null)
    await tx
      .insert(tasks)
      .values({
        id: c.data?.id,
        userId,
        listId: list,
        title,
        dueDate,
        dueTime: p.dueTime,
        priority: p.priority ?? 0,
        position: await nextPosition(tx, list),
      })
      .onConflictDoNothing()
    refresh()
    return { ok: true }
  })
}

/** TD-05 */
export async function setTaskDone(id: string, done: boolean): Promise<Result> {
  const { userId, tz } = await context()
  return withUser(userId, async (tx) => {
    const [t] = await tx
      .update(tasks)
      .set({ status: done ? "done" : "open", completedAt: done ? new Date() : null })
      .where(and(eq(tasks.id, id), isNull(tasks.deletedAt)))
      .returning()
    if (!t) return { ok: false, error: "Task not found" }
    await syncReminder(tx, t, tz)
    refresh()
    return { ok: true }
  })
}

const taskInput = z
  .object({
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
  })
  .refine((v) => !v.dueTime || v.dueDate, "Pick a date for the time")
  .refine((v) => v.reminderMinutes == null || v.dueTime, "Reminders need a time")

export type TaskInput = z.input<typeof taskInput>

/** TD-02/03/07/08 */
export async function updateTask(id: string, input: TaskInput): Promise<Result> {
  const { userId, tz } = await context()
  const v = taskInput.safeParse(input)
  if (!v.success) return { ok: false, error: v.error.issues[0].message }
  return withUser(userId, async (tx) => {
    if (!(await ownList(tx, v.data.listId))) return { ok: false, error: "List not found" }
    const [t] = await tx
      .update(tasks)
      .set({ ...v.data, notes: v.data.notes?.trim() || null })
      .where(and(eq(tasks.id, id), isNull(tasks.deletedAt)))
      .returning()
    if (!t) return { ok: false, error: "Task not found" }
    await syncReminder(tx, t, tz)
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
  if (!v.success) return { ok: false, error: v.error.issues[0].message }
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
  if (!v.success) return { ok: false, error: v.error.issues[0].message }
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
