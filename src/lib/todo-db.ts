import "server-only"
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm"
import type { Tx } from "@/db"
import { labels, taskLabels, tasks } from "@/db/schema"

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
