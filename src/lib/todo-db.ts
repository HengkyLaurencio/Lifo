import "server-only"
import { and, asc, eq, gte, inArray, isNull, sql } from "drizzle-orm"
import type { Tx } from "@/db"
import { labels, notifications, taskLabels, tasks } from "@/db/schema"
import { formatDue, todayIn, zonedToUtc } from "./dates"
import { nextDue } from "./todo"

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

export async function labelNames(tx: Tx) {
  return (await tx.select({ name: labels.name }).from(labels).orderBy(sql`lower(${labels.name})`)).map((l) => l.name)
}

/** TD-08: one pending reminder per task, rescheduled whenever the task changes. */
export async function syncReminder(tx: Tx, t: Task, tz: string) {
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

export async function nextPosition(tx: Tx, listId: string) {
  const [r] = await tx
    .select({ p: sql<number>`coalesce(max(${tasks.position}), -1) + 1` })
    .from(tasks)
    .where(eq(tasks.listId, listId))
  return Number(r.p)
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
    return { ok: true }
  }
}

