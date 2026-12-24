import { and, asc, desc, eq, gt, gte, inArray, isNotNull, isNull, lt, lte, or, sql, type SQL } from "drizzle-orm"
import { ListChecksIcon, Trash2Icon } from "lucide-react"
import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { z } from "zod"
import { EmptyState } from "@/components/empty-state"
import { PageHeader, PageTitle } from "@/components/shell/page-header"
import { withUser } from "@/db"
import { labels, taskLabels, taskLists, tasks } from "@/db/schema"
import { addDays, timeIn, todayIn, zonedToUtc } from "@/lib/dates"
import { requireUnlocked } from "@/lib/session"
import { getSettings } from "@/lib/settings"
import { withBlocks, withTaskDetails } from "@/lib/todo-db"
import { BulkTasks } from "./bulk-tasks"
import { ListMenu, MoveToTomorrowButton, SortableTasks, TaskRow, TrashRow, ViewNav, type TaskView } from "./todo-client"
import { TaskComposer } from "./task-composer"

// Every page reads the signed-in user's data on each request, so navigations wait on the server by design.
export const instant = false

export const metadata: Metadata = { title: "Todo · Lifo" }

const VIEWS = {
  today: { label: "Today", empty: "No tasks for today", text: "Add one small task to keep moving." },
  upcoming: { label: "Upcoming", empty: "Nothing in the next 7 days", text: "Tasks with a deadline this week show up here." },
  overdue: { label: "Overdue", empty: "Nothing overdue", text: "You're on top of your deadlines." },
  nodate: { label: "No date", empty: "No undated tasks", text: "Tasks without a deadline land here." },
  done: { label: "Done", empty: "Nothing done yet", text: "Checked-off tasks are kept here." },
  trash: { label: "Trash", empty: "Trash is empty", text: "Deleted tasks stay here for 30 days." },
} as const
type View = keyof typeof VIEWS

export default async function TodoPage({ searchParams }: PageProps<"/todo">) {
  const { userId } = await requireUnlocked()
  const { timezone: tz } = await getSettings(userId)
  const sp = await searchParams
  const today = todayIn(tz)
  const now = timeIn(tz)
  // one transaction per request: each one costs extra database round trips
  const [allLists, allLabels] = await withUser(userId, async (tx) => [
    await tx.select().from(taskLists).orderBy(desc(taskLists.isInbox), asc(taskLists.position)),
    await tx.select({ id: labels.id, name: labels.name }).from(labels).orderBy(sql`lower(${labels.name})`),
  ] as const)
  // SRC-01: an item from search, a link or a reminder shows in its own list; a subtask inside its parent
  if (z.uuid().safeParse(sp.open).success && !sp.list) {
    const [t] = await withUser(userId, (tx) =>
      tx.select({ id: tasks.id, parentId: tasks.parentTaskId, listId: tasks.listId }).from(tasks).where(and(eq(tasks.id, sp.open as string), isNull(tasks.deletedAt))),
    )
    if (t) redirect(`/todo?list=${t.listId}&open=${t.parentId ?? t.id}`)
  }
  const list = allLists.find((l) => l.id === sp.list)
  const label = list ? undefined : allLabels.find((l) => l.id === sp.label)
  const view: View = list || label ? "today" : ((Object.keys(VIEWS) as View[]).find((v) => v === sp.view) ?? "today")

  const open = eq(tasks.status, "open")
  const activeList = isNull(taskLists.archivedAt)
  const top = isNull(tasks.parentTaskId) // subtasks show inside their parent
  const filter: SQL | undefined = list
    ? and(eq(tasks.listId, list.id), isNull(tasks.deletedAt))
    : label
      ? and(
          isNull(tasks.deletedAt),
          inArray(tasks.id, sql`(select ${taskLabels.taskId} from ${taskLabels} where ${taskLabels.labelId} = ${label.id})`),
        )
      : {
        // today's open tasks, plus the ones checked off today (shown struck through at the bottom)
        today: and(
          activeList,
          isNull(tasks.deletedAt),
          or(and(open, eq(tasks.dueDate, today)), gte(tasks.completedAt, zonedToUtc(today, "00:00", tz))),
        ),
        upcoming: and(activeList, isNull(tasks.deletedAt), open, gt(tasks.dueDate, today), lte(tasks.dueDate, addDays(today, 7))),
        overdue: and(
          activeList,
          isNull(tasks.deletedAt),
          open,
          or(lt(tasks.dueDate, today), and(eq(tasks.dueDate, today), lt(tasks.dueTime, now))),
        ),
        nodate: and(activeList, isNull(tasks.deletedAt), open, isNull(tasks.dueDate)),
        done: and(activeList, isNull(tasks.deletedAt), eq(tasks.status, "done")),
        trash: and(isNotNull(tasks.deletedAt), gt(tasks.deletedAt, sql`now() - interval '30 days'`)),
      }[view]
  const where = and(top, filter)

  const items: TaskView[] = await withUser(userId, async (tx) => {
    const rows = await tx
      .select({
        id: tasks.id,
        title: tasks.title,
        notes: tasks.notes,
        dueDate: tasks.dueDate,
        dueTime: tasks.dueTime,
        priority: tasks.priority,
        status: tasks.status,
        listId: tasks.listId,
        listName: taskLists.name,
        reminderMinutes: tasks.reminderMinutes,
        recurrenceRule: tasks.recurrenceRule,
        estimateMinutes: tasks.estimateMinutes,
      })
      .from(tasks)
      .innerJoin(taskLists, eq(taskLists.id, tasks.listId))
      .where(where)
      .orderBy(
        ...(view === "trash"
          ? [desc(tasks.deletedAt)]
          : list // TD-13: a list keeps the order the user dragged it into
            ? [sql`${tasks.status} = 'done'`, asc(tasks.position), desc(tasks.completedAt)]
            : [
              sql`${tasks.status} = 'done'`,
              desc(tasks.completedAt),
              sql`${tasks.dueDate} asc nulls last`,
              sql`${tasks.dueTime} asc nulls last`,
              asc(tasks.position),
            ]),
      )
      .limit(view === "done" || view === "trash" ? 100 : 500)
    return withBlocks(tx, await withTaskDetails(tx, rows), tz)
  })

  const meta = VIEWS[view]
  const lists = allLists.map((l) => ({ id: l.id, name: l.name, isInbox: l.isInbox, archived: !!l.archivedAt }))
  const labelNames = allLabels.map((l) => l.name)
  const dueToday = view === "today" && !list && !label && items.some((t) => t.status === "open" && t.dueDate === today)

  return (
    <>
      <PageHeader eyebrow={list ? "List" : label ? "Label" : "Todo"}>
        <div className="flex items-center gap-2">
          <PageTitle>{list?.name ?? (label ? `#${label.name}` : meta.label)}</PageTitle>
          {dueToday && <MoveToTomorrowButton />}
          {list && !list.isInbox && (
            <ListMenu id={list.id} name={list.name} archived={!!list.archivedAt} />
          )}
        </div>
      </PageHeader>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[240px_minmax(0,1fr)] lg:items-start">
        <ViewNav
          views={Object.entries(VIEWS).map(([v, m]) => [v, m.label])}
          lists={lists}
          labels={allLabels}
          current={list ? { list: list.id } : label ? { label: label.id } : { view }}
        />
        <section className="flex min-w-0 flex-col gap-3">
          {view !== "trash" && view !== "done" && !label && (
            <div className="rounded-lg bg-surface p-4 shadow-card">
              <TaskComposer
                options={{ lists, labels: labelNames, today }}
                listId={list?.id ?? null}
                defaultDay={list ? null : view === "today" ? "today" : view === "upcoming" ? "tomorrow" : null}
              />
            </div>
          )}
          {items.length === 0 ? (
            <div className="rounded-lg bg-surface shadow-card">
              <EmptyState
                icon={view === "trash" ? Trash2Icon : ListChecksIcon}
                title={list ? "No tasks in this list" : label ? "No tasks with this label" : meta.empty}
                text={list ? "Add a task above to get started." : label ? "Add a label from a task's details." : meta.text}
              />
            </div>
          ) : view === "trash" ? (
            <ul className="flex flex-col rounded-lg bg-surface px-5 py-1 shadow-card" aria-label="Tasks">
              {items.map((t) => (
                <TrashRow key={t.id} task={t} />
              ))}
            </ul>
          ) : (
            <BulkTasks tasks={items} lists={lists} today={today}>
              {list ? (
                <SortableTasks key={items.map((t) => t.id).join()} listId={list.id} tasks={items} today={today} now={now} lists={lists} labels={labelNames} />
              ) : (
                <ul className="flex flex-col rounded-lg bg-surface px-5 py-1 shadow-card" aria-label="Tasks">
                  {items.map((t) => (
                    <TaskRow key={t.id} task={t} today={today} now={now} showList lists={lists} labels={labelNames} />
                  ))}
                </ul>
              )}
            </BulkTasks>
          )}
        </section>
      </div>
    </>
  )
}
