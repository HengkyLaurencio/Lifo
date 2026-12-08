import { and, asc, desc, eq, gt, gte, isNotNull, isNull, lt, lte, or, sql, type SQL } from "drizzle-orm"
import { ListChecksIcon, Trash2Icon } from "lucide-react"
import type { Metadata } from "next"
import { EmptyState } from "@/components/empty-state"
import { PageHeader, PageTitle } from "@/components/shell/page-header"
import { withUser } from "@/db"
import { taskLists, tasks } from "@/db/schema"
import { addDays, timeIn, todayIn, zonedToUtc } from "@/lib/dates"
import { requireUnlocked } from "@/lib/session"
import { getSettings } from "@/lib/settings"
import { ListMenu, QuickAddTask, TaskRow, TrashRow, ViewNav, type TaskView } from "./todo-client"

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
  const allLists = await withUser(userId, (tx) =>
    tx.select().from(taskLists).orderBy(desc(taskLists.isInbox), asc(taskLists.position)),
  )
  const list = allLists.find((l) => l.id === sp.list)
  const view: View = list ? "today" : ((Object.keys(VIEWS) as View[]).find((v) => v === sp.view) ?? "today")

  const open = eq(tasks.status, "open")
  const activeList = isNull(taskLists.archivedAt)
  const where: SQL | undefined = list
    ? and(eq(tasks.listId, list.id), isNull(tasks.deletedAt))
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

  const rows = await withUser(userId, (tx) =>
    tx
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
      })
      .from(tasks)
      .innerJoin(taskLists, eq(taskLists.id, tasks.listId))
      .where(where)
      .orderBy(
        ...(view === "trash"
          ? [desc(tasks.deletedAt)]
          : [
              sql`${tasks.status} = 'done'`,
              desc(tasks.completedAt),
              sql`${tasks.dueDate} asc nulls last`,
              sql`${tasks.dueTime} asc nulls last`,
              asc(tasks.position),
            ]),
      )
      .limit(view === "done" || view === "trash" ? 100 : 500),
  )

  const meta = VIEWS[view]
  const lists = allLists.map((l) => ({ id: l.id, name: l.name, isInbox: l.isInbox, archived: !!l.archivedAt }))
  const items: TaskView[] = rows

  return (
    <>
      <PageHeader eyebrow={list ? "List" : "Todo"}>
        <div className="flex items-center gap-2">
          <PageTitle>{list?.name ?? meta.label}</PageTitle>
          {list && !list.isInbox && (
            <ListMenu id={list.id} name={list.name} archived={!!list.archivedAt} />
          )}
        </div>
      </PageHeader>
      <div className="grid gap-4 lg:grid-cols-[240px_1fr] lg:items-start">
        <ViewNav
          views={Object.entries(VIEWS).map(([v, m]) => [v, m.label])}
          lists={lists}
          current={list ? { list: list.id } : { view }}
        />
        <section className="flex min-w-0 flex-col gap-3">
          {view !== "trash" && view !== "done" && (
            <QuickAddTask listId={list?.id ?? null} defaultDay={!list && view === "today" ? "today" : null} />
          )}
          {items.length === 0 ? (
            <div className="rounded-lg bg-surface shadow-card">
              <EmptyState
                icon={view === "trash" ? Trash2Icon : ListChecksIcon}
                title={list ? "No tasks in this list" : meta.empty}
                text={list ? "Add a task above to get started." : meta.text}
              />
            </div>
          ) : (
            <ul className="flex flex-col gap-2" aria-label="Tasks">
              {items.map((t) =>
                view === "trash" ? (
                  <TrashRow key={t.id} task={t} />
                ) : (
                  <TaskRow key={t.id} task={t} today={today} now={now} showList={!list} lists={lists} />
                ),
              )}
            </ul>
          )}
        </section>
      </div>
    </>
  )
}
