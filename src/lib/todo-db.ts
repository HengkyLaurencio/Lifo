import "server-only"
import { and, asc, eq, gte, inArray, isNull, sql } from "drizzle-orm"
import { z } from "zod"
import type { Tx } from "@/db"
import { events, labels, notifications, taskLabels, taskLists, tasks } from "@/db/schema"
import { wallClock } from "./agenda"
import { addDays, formatDue, formatTime, todayIn, zonedToUtc } from "./dates"
import { labelIds } from "./labels-db"
import { parseQuickAdd } from "./quick-add"
import { buildTaskRule, copySubtasks, nextDue } from "./todo"

type Task = typeof tasks.$inferSelect


/** Labels (TD-09) and subtasks (TD-10) for the task rows on screen. */
export async function withTaskDetails<T extends { id: string }>(tx: Tx, rows: T[]) {
  const ids = rows.map((r) => r.id)
  const [tags, subs] = ids.length
    ? [
        await tx
          .select({ taskId: taskLabels.taskId, name: labels.name })
          .from(taskLabels)
          .innerJoin(labels, eq(labels.id, taskLabels.labelId))
          .where(inArray(taskLabels.taskId, ids))
          .orderBy(sql`lower(${labels.name})`),
        await tx
          .select({ id: tasks.id, parentId: tasks.parentTaskId, title: tasks.title, status: tasks.status })
          .from(tasks)
          .where(and(inArray(tasks.parentTaskId, ids), isNull(tasks.deletedAt)))
          .orderBy(asc(tasks.position)),
      ]
    : [[], []]
  return rows.map((r) => ({
    ...r,
    labels: tags.filter((l) => l.taskId === r.id).map((l) => l.name),
    subtasks: subs.filter((t) => t.parentId === r.id).map((t) => ({ id: t.id, title: t.title, done: t.status === "done" })),
  }))
}

/** AG-16: the time still ahead that is planned for each task on screen. */
export async function withBlocks<T extends { id: string }>(tx: Tx, rows: T[], tz: string) {
  const blocks = rows.length
    ? await tx
        .select({ id: events.id, taskId: events.taskId, startsAt: events.startsAt, endsAt: events.endsAt, allDay: events.allDay })
        .from(events)
        .where(and(inArray(events.taskId, rows.map((r) => r.id)), gte(events.endsAt, new Date())))
        .orderBy(asc(events.startsAt))
    : []
  const today = todayIn(tz)
  return rows.map((r) => ({
    ...r,
    blocks: blocks
      .filter((b) => b.taskId === r.id)
      .map((b) => {
        const s = wallClock(b.startsAt, tz)
        const day = formatDue(s.date, null, today)
        return { id: b.id, label: b.allDay ? day : `${day}, ${formatTime(s.time)} – ${formatTime(wallClock(b.endsAt, tz).time)}` }
      }),
  }))
}

export async function labelNames(tx: Tx) {
  return (await tx.select({ name: labels.name }).from(labels).orderBy(sql`lower(${labels.name})`)).map((l) => l.name)
}

/** TD-08: one pending reminder per task, rescheduled whenever the task changes. Two statements for any number of tasks. */
export async function syncReminders(tx: Tx, changed: Task[], tz: string) {
  if (!changed.length) return
  await tx.delete(notifications).where(
    and(
      eq(notifications.sourceType, "tasks"),
      inArray(notifications.sourceId, changed.map((t) => t.id)),
      isNull(notifications.sentAt),
    ),
  )
  const rows = changed.flatMap((t) => {
    if (t.status !== "open" || t.deletedAt || !t.dueDate || !t.dueTime || t.reminderMinutes == null) return []
    const at = new Date(zonedToUtc(t.dueDate, t.dueTime, tz).getTime() - t.reminderMinutes * 60_000)
    if (at.getTime() <= Date.now()) return []
    return {
      userId: t.userId,
      type: "task" as const,
      sourceType: "tasks",
      sourceId: t.id,
      title: t.title,
      body: `Due ${formatDue(t.dueDate, t.dueTime, todayIn(tz, at))}`,
      scheduledFor: at,
    }
  })
  if (rows.length) await tx.insert(notifications).values(rows).onConflictDoNothing()
}

export const syncReminder = (tx: Tx, t: Task, tz: string) => syncReminders(tx, [t], tz)

export async function nextPosition(tx: Tx, listId: string) {
  const [r] = await tx
    .select({ p: sql<number>`coalesce(max(${tasks.position}), -1) + 1` })
    .from(tasks)
    .where(eq(tasks.listId, listId))
  return Number(r.p)
}

/** A list the user owns (RLS hides other users' lists; FK checks alone would not). */
export async function ownList(tx: Tx, listId: string) {
  const [l] = await tx.select({ id: taskLists.id }).from(taskLists).where(eq(taskLists.id, listId))
  return l?.id
}

async function inboxOf(tx: Tx) {
  const [inbox] = await tx.select({ id: taskLists.id }).from(taskLists).where(eq(taskLists.isInbox, true))
  return inbox.id
}

/** XT-11: a task saved from a web page. Its text is never read as quick add, so a page can't set a date or make a label. */
export async function addPlainTask(tx: Tx, userId: string, { id, title, notes }: { id: string; title: string; notes: string }) {
  const listId = await inboxOf(tx)
  await tx
    .insert(tasks)
    .values({ id, userId, listId, title, notes: notes || null, position: await nextPosition(tx, listId) })
    .onConflictDoNothing()
}

const clientAdd = z.object({ id: z.uuid(), at: z.number().int() })

/** TD-01 core, shared by the Todo action and the new tab (XT-03). */
export async function addQuickTask(
  tx: Tx,
  userId: string,
  tz: string,
  input: string,
  { listId, day, client }: { listId: string | null; day: "today" | "tomorrow" | null; client?: { id: string; at: number } },
): Promise<{ ok: true } | { ok: false; error: string }> {
  const c = clientAdd.safeParse(client)
  // a typed time in the future (clock skew) counts as now
  const today = todayIn(tz, c.data ? new Date(Math.min(c.data.at, Date.now())) : undefined)
  const p = parseQuickAdd(input.slice(0, 600), today)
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
  list ??= await inboxOf(tx)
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
  return { ok: true }
}

/**
 * TD-05/TD-11 core, shared by the Todo action and push actions (AC-22).
 */
export async function markTaskDone(tx: Tx, userId: string, tz: string, id: string, done: boolean): Promise<{ ok: true } | { ok: false; error: string }> {
  {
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
    const finished = done ? t.completedAt : before.completedAt
    if (t.recurrenceRule && t.dueDate && finished) {
      // from the day it was finished, so Undo finds the same date on a later day too
      const dueDate = nextDue(t.recurrenceRule, t.dueDate, todayIn(tz, finished))
      const next = and(
        eq(tasks.listId, t.listId),
        eq(tasks.title, t.title),
        eq(tasks.recurrenceRule, t.recurrenceRule),
        eq(tasks.dueDate, dueDate),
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
              dueDate,
              dueTime: t.dueTime,
              priority: t.priority,
              reminderMinutes: t.reminderMinutes,
              estimateMinutes: t.estimateMinutes,
              recurrenceRule: t.recurrenceRule,
              position: await nextPosition(tx, t.listId),
            })
            .returning()
          const own = await tx.select({ labelId: taskLabels.labelId }).from(taskLabels).where(eq(taskLabels.taskId, t.id))
          if (own.length) await tx.insert(taskLabels).values(own.map((l) => ({ taskId: n.id, labelId: l.labelId })))
          const subtasks = await tx
            .select({ title: tasks.title, notes: tasks.notes, priority: tasks.priority })
            .from(tasks)
            .where(and(eq(tasks.parentTaskId, t.id), isNull(tasks.deletedAt)))
            .orderBy(asc(tasks.position))
          if (subtasks.length) await tx.insert(tasks).values(copySubtasks(subtasks, n))
          await syncReminder(tx, n, tz)
        }
      } else {
        // its copied subtasks go with it (parent_task_id cascades)
        const gone = await tx
          .delete(tasks)
          .where(and(next, gte(tasks.createdAt, finished)))
          .returning({ id: tasks.id })
        if (gone.length)
          await tx
            .delete(notifications)
            .where(and(eq(notifications.sourceType, "tasks"), inArray(notifications.sourceId, gone.map((g) => g.id)), isNull(notifications.sentAt)))
      }
    }
    return { ok: true }
  }
}

const idsOf = (rows: { id: string }[]) => rows.map((r) => r.id)

/** TD-20: many tasks at once. Only repeating ones need their own steps (the next occurrence). Returns the ones that changed, so Undo leaves the rest alone (AI-5). */
export async function markTasksDone(tx: Tx, userId: string, tz: string, ids: string[], done: boolean) {
  const rows = await tx
    .select({ id: tasks.id, status: tasks.status, repeats: sql<boolean>`${tasks.recurrenceRule} is not null and ${tasks.dueDate} is not null` })
    .from(tasks)
    .where(and(inArray(tasks.id, ids), isNull(tasks.deletedAt)))
    .orderBy(asc(tasks.dueDate), asc(tasks.id))
    .for("update")
  const target = done ? "done" : "open"
  const changed = rows.filter((r) => r.status !== target)
  const plain = idsOf(changed.filter((r) => !r.repeats))
  if (plain.length)
    await syncReminders(
      tx,
      await tx
        .update(tasks)
        .set({ status: target, completedAt: done ? sql`now()` : null })
        .where(inArray(tasks.id, plain))
        .returning(),
      tz,
    )
  for (const r of changed) if (r.repeats) await markTaskDone(tx, userId, tz, r.id, done)
  return idsOf(changed)
}
