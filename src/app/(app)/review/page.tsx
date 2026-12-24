import { and, asc, desc, eq, gte, isNull, lt, lte, sql } from "drizzle-orm"
import type { Metadata } from "next"
import Link from "next/link"
import { PageHeader, PageTitle } from "@/components/shell/page-header"
import { withUser } from "@/db"
import { labels, subscriptions, taskLists, tasks } from "@/db/schema"
import { wallClock, weekOf } from "@/lib/agenda"
import { occurrencesBetween } from "@/lib/agenda-db"
import { addDays, formatTime, timeIn, todayIn, zonedToUtc } from "@/lib/dates"
import { formatIDR } from "@/lib/finance"
import { weekCount } from "@/lib/habits"
import { habitsWithDays } from "@/lib/habits-db"
import { itemHref } from "@/lib/item-href"
import { isReviewed, reviewTitle, reviewWeek } from "@/lib/review"
import { requireUnlocked } from "@/lib/session"
import { getSettings } from "@/lib/settings"
import { weekNumbers } from "@/lib/today-db"
import { withBlocks, withTaskDetails } from "@/lib/todo-db"
import { BulkTasks } from "../todo/bulk-tasks"
import { TaskComposer } from "../todo/task-composer"
import { TaskRow } from "../todo/todo-client"
import { WeekNumbers } from "../week-numbers"
import { FinishReview } from "./review-client"

// Every page reads the signed-in user's data on each request, so navigations wait on the server by design.
export const instant = false

export const metadata: Metadata = { title: "Weekly review · Lifo" }

const fmt = (d: string, o: Intl.DateTimeFormatOptions) => new Date(`${d}T00:00Z`).toLocaleDateString("en-US", { ...o, timeZone: "UTC" })
const section = "flex min-w-0 flex-col gap-3 rounded-lg bg-surface p-5 shadow-card"
const title = "text-base leading-6 font-bold"
const quiet = "text-[15px] text-ink-muted"

/** TY-19: close the week and prepare the next one. Nothing here is stored but the date and an optional note. */
export default async function ReviewPage() {
  const { userId } = await requireUnlocked()
  const { timezone: tz, weekStart, hideBalance, reviewedWeek } = await getSettings(userId)
  const today = todayIn(tz)
  const now = timeIn(tz)
  const week = reviewWeek(today, weekStart)
  const next = addDays(week, 7)
  const end = addDays(next, 7)
  const idr = hideBalance ? () => "IDR ••••" : formatIDR
  const d = await withUser(userId, async (tx) => {
    const live = and(eq(tasks.status, "open"), isNull(tasks.deletedAt), isNull(tasks.parentTaskId), isNull(taskLists.archivedAt))
    // shortcut: at most 200 leftovers, what one bulk change can take; the rest show up once these are moved
    const left = await tx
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
      .where(and(live, lt(tasks.dueDate, next)))
      .orderBy(asc(tasks.dueDate), sql`${tasks.dueTime} asc nulls last`, asc(tasks.position))
      .limit(200)
    const allLabels = await tx.select({ id: labels.id, name: labels.name }).from(labels).orderBy(sql`lower(${labels.name})`)
    return {
      numbers: await weekNumbers(tx, week, tz),
      habits: (await habitsWithDays(tx, week)).map((h) => ({ id: h.id, name: h.name, count: weekCount(h, new Set(h.done), week) })).filter((h) => h.count.total),
      left: await withBlocks(tx, await withTaskDetails(tx, left), tz),
      lists: (await tx.select().from(taskLists).orderBy(desc(taskLists.isInbox), asc(taskLists.position))).map((l) => ({ id: l.id, name: l.name, isInbox: l.isInbox, archived: !!l.archivedAt })),
      labels: allLabels,
      events: await occurrencesBetween(tx, zonedToUtc(next, "00:00", tz), zonedToUtc(end, "00:00", tz), tz),
      tasks: await tx
        .select({ id: tasks.id, title: tasks.title, dueDate: tasks.dueDate, dueTime: tasks.dueTime })
        .from(tasks)
        .innerJoin(taskLists, eq(taskLists.id, tasks.listId))
        .where(and(live, gte(tasks.dueDate, next), lt(tasks.dueDate, end)))
        .orderBy(sql`${tasks.dueTime} asc nulls last`, asc(tasks.position))
        .limit(300),
      bills: await tx
        .select({ id: subscriptions.id, name: subscriptions.name, amount: subscriptions.amount, date: subscriptions.nextBillingDate })
        .from(subscriptions)
        .where(and(eq(subscriptions.status, "active"), eq(subscriptions.kind, "expense"), gte(subscriptions.nextBillingDate, next), lte(subscriptions.nextBillingDate, addDays(end, -1)))),
    }
  })
  const labelNames = d.labels.map((l) => l.name)
  const reviewLabel = d.labels.find((l) => l.name.toLowerCase() === "review")
  const days = Array.from({ length: 7 }, (_, i) => addDays(next, i)).map((date) => ({
    date,
    items: [
      ...d.events
        .filter((o) => wallClock(o.start, tz).date === date)
        .map((o) => ({ key: `${o.eventId}:${o.start.toISOString()}`, title: o.title, at: o.allDay ? "" : wallClock(o.start, tz).time, meta: o.allDay ? "All day" : formatTime(wallClock(o.start, tz).time), href: itemHref("event", o.eventId, o.start) })),
      ...d.tasks.filter((t) => t.dueDate === date).map((t) => ({ key: t.id, title: t.title, at: t.dueTime?.slice(0, 5) ?? "", meta: t.dueTime ? formatTime(t.dueTime) : "Task", href: itemHref("task", t.id) })),
      ...d.bills.filter((b) => b.date === date).map((b) => ({ key: b.id, title: b.name, at: "", meta: idr(b.amount), href: itemHref("subscription", b.id) })),
      // without a time first
    ].sort((a, b) => a.at.localeCompare(b.at)),
  }))

  return (
    <>
      <PageHeader eyebrow="Weekly review">
        <PageTitle>{reviewTitle(week).split(" · ")[1]}</PageTitle>
      </PageHeader>
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
        <section aria-labelledby="back-title" className={section}>
          <h2 id="back-title" className={title}>
            Looking back
          </h2>
          <WeekNumbers idr={idr} {...d.numbers} />
          {d.habits.length > 0 && (
            <ul aria-label="Habits" className="grid border-t border-line pt-2 sm:grid-cols-2 sm:gap-x-6">
              {d.habits.map((h) => (
                <li key={h.id} className="flex min-h-9 items-center gap-3 text-[15px]">
                  <span className="min-w-0 flex-1 truncate font-semibold">{h.name}</span>
                  <span className="text-sm text-ink-muted tabular-nums">
                    {h.count.done} of {h.count.total}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="left-title" className={section}>
          <h2 id="left-title" className={title}>
            Left over
          </h2>
          {d.left.length ? (
            <BulkTasks tasks={d.left} lists={d.lists} today={today}>
              <ul className="flex flex-col" aria-label="Tasks">
                {d.left.map((t) => (
                  <TaskRow key={t.id} task={t} today={today} now={now} showList lists={d.lists} labels={labelNames} />
                ))}
              </ul>
            </BulkTasks>
          ) : (
            <p className={quiet}>Nothing left over.</p>
          )}
        </section>

        <section aria-labelledby="next-title" className={section}>
          <h2 id="next-title" className={title}>
            {next === weekOf(today, weekStart) ? "This week" : "Next week"}
          </h2>
          <ul className="flex flex-col">
            {days.map(({ date, items }) => (
              <li key={date} className="grid gap-1 border-b border-line py-2 last:border-0 sm:grid-cols-[130px_minmax(0,1fr)]">
                <Link href={`/agenda?view=day&date=${date}`} className="flex min-h-11 items-center text-sm font-semibold text-ink-muted hover:underline sm:self-start">
                  {fmt(date, { weekday: "short", month: "short", day: "numeric" })}
                </Link>
                {items.length ? (
                  <ul>
                    {items.map((i) => (
                      <li key={i.key}>
                        <Link href={i.href} className="flex min-h-11 items-center gap-3 rounded-sm text-[15px] hover:[&>b]:underline">
                          <b className="min-w-0 flex-1 truncate font-semibold">{i.title}</b>
                          <span className="flex-none text-sm text-ink-muted tabular-nums">{i.meta}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="flex items-center text-sm text-ink-muted max-sm:hidden">Free</p>
                )}
              </li>
            ))}
          </ul>
          <TaskComposer options={{ lists: d.lists, labels: labelNames, today }} listId={null} defaultDay={null} />
        </section>

        <section aria-labelledby="words-title" className={section}>
          <h2 id="words-title" className={title}>
            A few words
          </h2>
          {isReviewed(week, reviewedWeek) ? (
            <p className={quiet}>
              This week is reviewed.{" "}
              <Link href={reviewLabel ? `/notes?label=${reviewLabel.id}` : "/notes"} className="font-semibold text-ink underline">
                {reviewLabel ? "Your reviews in Notes" : "Open Notes"}
              </Link>
            </p>
          ) : (
            <FinishReview week={week} />
          )}
        </section>
      </div>
    </>
  )
}
