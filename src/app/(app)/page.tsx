import { and, asc, desc, eq, gte, isNotNull, isNull, lt, lte, or, sql } from "drizzle-orm"
import { CalendarRangeIcon, CalendarClockIcon, CrosshairIcon, ListChecksIcon, TargetIcon, ArrowRightIcon, WalletIcon } from "lucide-react"
import type { Metadata } from "next"
import Link from "next/link"
import { EmptyState } from "@/components/empty-state"
import { PageHeader } from "@/components/shell/page-header"
import { buttonVariants } from "@/components/ui/button"
import { withUser } from "@/db"
import { budgets, debts, goals, subscriptionCharges, subscriptions, taskLists, tasks, transactions } from "@/db/schema"
import { daysOf, formatDuration, wallClock, weekOf } from "@/lib/agenda"
import { occurrencesBetween } from "@/lib/agenda-db"
import { addDays, formatDue, formatTime, timeIn, todayIn, zonedToUtc } from "@/lib/dates"
import { budgetProgress, formatIDR, monthOf } from "@/lib/finance"
import { goalSaved, spendingByCategory, walletsWithBalance } from "@/lib/finance-db"
import { formatLongDate, greeting, hourIn } from "@/lib/format"
import { requireUnlocked } from "@/lib/session"
import { getSettings } from "@/lib/settings"
import { dueChip, dueOf } from "@/lib/subscriptions"
import { budgetGoal, percentChange, savingsGoal, weekChange, weekGoal } from "@/lib/today"
import { labelNames, withTaskDetails } from "@/lib/todo-db"
import { cn } from "@/lib/utils"
import { TaskRow } from "./todo/todo-client"
import { type TodayCard, TodayCards } from "./today-cards"
import { type AttentionItem, GettingStarted, MoneyCard, NeedsAttention, TodayTaskAdd } from "./today-client"
import { setupProgress } from "@/lib/today-db"

// Every page reads the signed-in user's data on each request, so navigations wait on the server by design.
export const instant = false

export const metadata: Metadata = { title: "Today · Lifo" }

const fmt = (date: string, o: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-US", { ...o, timeZone: "UTC" }).format(new Date(date + "T00:00:00Z"))
const count = sql<number>`count(*)`.mapWith(Number)
const doneCount = sql<number>`count(*) filter (where ${tasks.status} = 'done')`.mapWith(Number)
const sum = (expr: ReturnType<typeof sql>) => sql<number>`coalesce(sum(${expr}), 0)`.mapWith(Number)
const linkCls = "text-[13px] font-semibold underline decoration-orange decoration-[3px] underline-offset-4"
const card = "rounded-lg bg-surface p-5 shadow-card"
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`

type Line = { key: string; time: string; title: string; meta: string; href: string; tone: "brand" | "peach"; isNow?: boolean; done?: boolean }

/** Read-only summary of every module (TY-01…17); writes happen in the source modules or through their actions. */
export default async function TodayPage({ searchParams }: PageProps<"/">) {
  const { user, userId } = await requireUnlocked()
  const settings = await getSettings(userId)
  const { timezone: tz, weekStart, weeklyTaskTarget, hideBalance, weeklyGoalKind, weeklyGoalRefId, sampleData } = settings
  const focus = (await searchParams).focus === "1"
  const now = new Date()
  const today = todayIn(tz, now)
  const nowTime = timeIn(tz, now)
  const todayStart = zonedToUtc(today, "00:00", tz)
  const week = weekOf(today, weekStart)
  const weekFrom = zonedToUtc(week, "00:00", tz)
  const weekTo = zonedToUtc(addDays(week, 7), "00:00", tz)
  const horizon = addDays(today, 7) // TY-17
  const occTo = zonedToUtc([addDays(week, 7), addDays(today, 8)].sort()[1], "00:00", tz)
  const month = monthOf(today)
  const name = user.nickname ?? user.name.split(" ")[0]

  const live = and(isNull(taskLists.archivedAt), isNull(tasks.deletedAt), isNull(tasks.parentTaskId)) // subtasks count through their parent
  const open = eq(tasks.status, "open")
  const notDeleted = isNull(transactions.deletedAt)

  // TY-12: on the first day of the week, last week next to the week before
  const lastFrom = addDays(week, -7)
  const prevFrom = addDays(week, -14)

  // one transaction for the whole page: each extra one costs database round trips
  const d = await withUser(userId, async (tx) => {
    const done = (from: string, to: string) =>
      tx
        .select({ n: count })
        .from(tasks)
        .where(and(isNull(tasks.deletedAt), isNull(tasks.parentTaskId), gte(tasks.completedAt, zonedToUtc(from, "00:00", tz)), lt(tasks.completedAt, zonedToUtc(to, "00:00", tz))))
        .then((r) => r[0].n)
    const spent = (from: string, to: string) =>
      tx
        .select({ n: sql<number>`coalesce(sum(${transactions.amount}), 0)`.mapWith(Number) })
        .from(transactions)
        .where(and(isNull(transactions.deletedAt), eq(transactions.type, "expense"), gte(transactions.occurredOn, from), lt(transactions.occurredOn, to)))
        .then((r) => r[0].n)
    // open tasks up to a week ahead (overdue, today, coming up) and the ones checked off today
    // shortcut: capped at 300 rows; a backlog bigger than that leaves the farthest ones out of Coming up
    const taskRows = await tx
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
      })
      .from(tasks)
      .innerJoin(taskLists, eq(taskLists.id, tasks.listId))
      .where(and(live, or(and(open, lte(tasks.dueDate, horizon)), gte(tasks.completedAt, todayStart))))
      .orderBy(sql`${tasks.status} = 'done'`, sql`${tasks.dueDate} asc nulls last`, sql`${tasks.dueTime} asc nulls last`, asc(tasks.position))
      .limit(300)
    const timed = (t: (typeof taskRows)[number]) => t.dueDate === today && !!t.dueTime
    const cardRows = taskRows.filter((t) => !timed(t) && (t.status === "done" || (t.dueDate && t.dueDate <= today)))
    return {
      lastWeek:
        today !== week
          ? null
          : { done: await done(lastFrom, week), donePrev: await done(prevFrom, lastFrom), spent: await spent(lastFrom, week), spentPrev: await spent(prevFrom, lastFrom) },
      lists: await tx.select().from(taskLists).orderBy(desc(taskLists.isInbox), asc(taskLists.position)),
      taskRows,
      cardTasks: await withTaskDetails(tx, cardRows),
      labelNames: await labelNames(tx),
      weekTasks: (
        await tx
          .select({ total: count, done: doneCount })
          .from(tasks)
          .innerJoin(taskLists, eq(taskLists.id, tasks.listId))
          .where(
            and(
              live,
              or(
                and(gte(tasks.dueDate, week), lte(tasks.dueDate, addDays(week, 6))),
                and(isNull(tasks.dueDate), gte(tasks.completedAt, weekFrom), lt(tasks.completedAt, weekTo)),
              ),
            ),
          )
      )[0],
      // income − expenses since the 1st; transfers move money between accounts and leave the total alone
      monthNet: (
        await tx
          .select({
            n: sum(sql`case ${transactions.type} when 'income' then ${transactions.amount} when 'expense' then -${transactions.amount} else 0 end`),
          })
          .from(transactions)
          .where(and(notDeleted, gte(transactions.occurredOn, month)))
      )[0].n,
      wallets: await walletsWithBalance(tx),
      byCategory: await spendingByCategory(tx, month),
      budgets: await tx.select({ categoryId: budgets.categoryId, amount: budgets.amount }).from(budgets).where(eq(budgets.month, month)),
      occurrences: await occurrencesBetween(tx, weekFrom, occTo, tz),
      subs: await tx.select().from(subscriptions).where(eq(subscriptions.status, "active")),
      pending: await tx
        .select({ subscriptionId: subscriptionCharges.subscriptionId, dueDate: subscriptionCharges.dueDate })
        .from(subscriptionCharges)
        .where(eq(subscriptionCharges.status, "pending")),
      debts: await tx
        .select({ id: debts.id, person: debts.person, amount: debts.amount, direction: debts.direction, dueDate: debts.dueDate })
        .from(debts)
        .where(and(isNull(debts.settledAt), isNotNull(debts.dueDate), lte(debts.dueDate, horizon)))
        .orderBy(asc(debts.dueDate)),
      savings:
        weeklyGoalKind === "savings" && weeklyGoalRefId
          ? (await tx.select({ name: goals.name, target: goals.targetAmount, saved: goalSaved }).from(goals).where(eq(goals.id, weeklyGoalRefId)))[0]
          : undefined,
      // TY-15: what a new user has set up, sample rows left out
      setup: await setupProgress(tx, sampleData),
    }
  })

  const lists = d.lists.map((l) => ({ id: l.id, name: l.name, isInbox: l.isInbox, archived: !!l.archivedAt }))
  const openRows = d.taskRows.filter((t) => t.status === "open")
  const overdue = openRows.filter((t) => t.dueDate! < today || (t.dueDate === today && t.dueTime && t.dueTime.slice(0, 5) < nowTime.slice(0, 5)))

  // bills: active expenses due within 7 days or late, nearest first (TY-04, TY-16, TY-17)
  const due = d.subs
    .map((s) => {
      const date = dueOf(s.nextBillingDate, d.pending.filter((c) => c.subscriptionId === s.id).map((c) => c.dueDate))
      return { ...s, date, chip: dueChip(date, today) }
    })
    .filter((s) => s.chip && s.kind === "expense")
    .sort((a, b) => a.date.localeCompare(b.date))

  // TY-04
  const total = d.wallets.reduce((s, w) => s + w.balance, 0)
  // shortcut: opening balances of accounts added this month count as last month's money, fine until balance history exists
  const delta = percentChange(total, total - d.monthNet)
  // like Finance → Budgets, only categories with a budget count toward the percent
  const limit = d.budgets.reduce((s, b) => s + b.amount, 0)
  const budgeted = d.byCategory.filter((c) => d.budgets.some((b) => b.categoryId === c.categoryId)).reduce((s, c) => s + c.amount, 0)
  const budget = limit ? budgetProgress(budgeted, limit) : null
  const money = {
    total,
    delta,
    spent: d.byCategory.reduce((s, c) => s + c.amount, 0),
    budget: budget && { pct: budget.pct, over: budget.over },
    top: [...d.byCategory].sort((a, b) => b.amount - a.amount).slice(0, 3).map((c) => ({ name: c.name, amount: c.amount })),
    bill: due[0] ? { name: due[0].name, amount: due[0].amount, chip: due[0].chip! } : null,
  }

  // TY-16, in the spec's order
  const attention: AttentionItem[] = [
    ...overdue.map((t) => ({
      key: `task:${t.id}:${t.dueDate}`,
      kind: "task" as const,
      id: t.id,
      title: t.title,
      meta: `Overdue · ${formatDue(t.dueDate!, t.dueTime, today)}`,
      href: "/todo?view=overdue",
      due: t.dueDate!,
    })),
    ...due
      .filter((s) => s.chip!.tone === "danger")
      .map((s) => ({ key: `bill:${s.id}:${s.date}`, kind: "bill" as const, id: s.id, title: s.name, meta: `${formatIDR(s.amount)} · ${s.chip!.label}`, href: "/finance/subscriptions", due: s.date })),
    ...d.budgets.flatMap((b) => {
      const c = d.byCategory.find((x) => x.categoryId === b.categoryId)
      return c && c.amount > b.amount
        ? [{ key: `budget:${b.categoryId}:${month}`, kind: "budget" as const, id: b.categoryId, title: `${c.name} over budget`, meta: `${formatIDR(c.amount)} of ${formatIDR(b.amount)}`, href: "/finance/budgets" }]
        : []
    }),
    ...d.debts.map((x) => ({
      key: `debt:${x.id}:${x.dueDate}`,
      kind: "debt" as const,
      id: x.id,
      title: x.direction === "i_owe" ? `You owe ${x.person}` : `${x.person} owes you`,
      meta: `${formatIDR(x.amount)} · ${formatDue(x.dueDate!, null, today)}`,
      href: "/finance/debts",
    })),
  ]

  // TY-06: one timeline for today: events, timed tasks and bills
  const busy = new Set(d.occurrences.flatMap((o) => daysOf(o, tz)))
  const dayEnd = zonedToUtc(addDays(today, 1), "00:00", tz)
  const todays = d.occurrences.filter((o) => o.start < dayEnd && o.end > todayStart)
  const schedule: (Line & { sort: string })[] = [
    ...due
      .filter((s) => s.date === today)
      .map((s) => ({ key: `bill:${s.id}`, sort: "00:00", time: "Bill", title: s.name, meta: formatIDR(s.amount), href: "/finance/subscriptions", tone: "peach" as const })),
    ...todays.map((o) => {
      const s = wallClock(o.start, tz)
      return {
        key: `${o.eventId}:${o.originalStart?.toISOString() ?? ""}`,
        sort: o.allDay || s.date < today ? "00:01" : s.time,
        time: o.allDay ? "All day" : s.date < today ? "Cont." : formatTime(s.time),
        title: o.title,
        meta: [o.location, !o.allDay && formatDuration(o.end.getTime() - o.start.getTime())].filter(Boolean).join(" · "),
        href: `/agenda?date=${today}`,
        tone: o.tone,
        isNow: !o.allDay && o.start <= now && now < o.end,
      }
    }),
    ...d.taskRows
      .filter((t) => t.dueDate === today && t.dueTime)
      .map((t) => ({
        key: `task:${t.id}`,
        sort: t.dueTime!.slice(0, 5),
        time: formatTime(t.dueTime!),
        title: t.title,
        meta: [t.status === "done" ? "Done" : "Task", t.listName].join(" · "),
        href: "/todo",
        tone: "brand" as const,
        done: t.status === "done",
      })),
  ].sort((a, b) => a.sort.localeCompare(b.sort))

  // TY-17: the next 7 days, grouped by day
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i + 1))
  const comingUp = days
    .map((day) => {
      const items: Line[] = [
        ...d.occurrences
          .filter((o) => wallClock(o.start, tz).date === day)
          .map((o) => ({
            key: `${o.eventId}:${o.start.toISOString()}`,
            time: o.allDay ? "All day" : formatTime(wallClock(o.start, tz).time),
            title: o.title,
            meta: "Event",
            href: `/agenda?date=${day}`,
            tone: o.tone,
          })),
        ...openRows
          .filter((t) => t.dueDate === day)
          .map((t) => ({ key: `task:${t.id}`, time: t.dueTime ? formatTime(t.dueTime) : "", title: t.title, meta: "Task", href: "/todo?view=upcoming", tone: "brand" as const })),
        ...due
          .filter((s) => s.date === day)
          .map((s) => ({ key: `bill:${s.id}`, time: "", title: s.name, meta: `Bill · ${formatIDR(s.amount)}`, href: "/finance/subscriptions", tone: "peach" as const })),
        ...d.debts
          .filter((x) => x.dueDate === day)
          .map((x) => ({ key: `debt:${x.id}`, time: "", title: x.person, meta: `Debt · ${formatIDR(x.amount)}`, href: "/finance/debts", tone: "peach" as const })),
      ]
      return { day, items }
    })
    .filter((g) => g.items.length)

  // TY-14: tasks (default), the monthly budget, or a savings goal; a deleted goal falls back to tasks
  const goalKind = weeklyGoalKind === "savings" && !d.savings ? "tasks" : weeklyGoalKind
  const goal =
    goalKind === "budget"
      ? budgetGoal(budgeted, limit, name, formatIDR)
      : goalKind === "savings" && d.savings
        ? savingsGoal(d.savings.saved, d.savings.target, d.savings.name, name, formatIDR)
        : weekGoal(d.weekTasks.done, d.weekTasks.total, name, weeklyTaskTarget)
  const goalLink = {
    tasks: { href: "/todo?view=upcoming", label: "View this week's tasks", bar: "Tasks done this week" },
    budget: { href: "/finance/budgets", label: "View budgets", bar: "Share of this month's budget used" },
    savings: { href: "/finance/goals", label: "View goals", bar: "Saved toward the goal" },
  }[goalKind]

  // TY-02
  const tasksLeft = openRows.filter((t) => t.dueDate === today).length
  const billsToday = due.filter((s) => s.date === today).length
  const summary = [
    { href: "/todo", text: tasksLeft ? `${plural(tasksLeft, "task")} left` : "No tasks left" },
    { href: "/agenda", text: plural(todays.length, "event") },
    { href: "/finance/subscriptions", text: `${plural(billsToday, "bill")} due` },
  ]

  const cardDone = d.cardTasks.filter((t) => t.status === "done").length
  const cards: Record<string, TodayCard> = {
    attn: { id: "attn", label: "Needs attention", wide: true, order: 1, node: <NeedsAttention items={attention} today={today} /> },
    plan: {
      id: "plan",
      label: "Schedule",
      order: 3,
      node: (
        <section aria-labelledby="plan-title" className={card}>
          <div className="mb-3 flex items-center justify-between">
            <h2 id="plan-title" className="flex items-center gap-1.5 text-base leading-6 font-bold">
              <CalendarClockIcon className="size-5 text-brand-ink" strokeWidth={1.75} aria-hidden="true" />
              Schedule
            </h2>
            <Link href="/agenda" className={linkCls}>
              {fmt(today, { month: "long" })}
            </Link>
          </div>
          <nav aria-label="This week" className="mb-4 grid grid-cols-7 gap-1">
            {Array.from({ length: 7 }, (_, i) => addDays(week, i)).map((day) => (
              <Link
                key={day}
                href={`/agenda?date=${day}`}
                aria-current={day === today ? "date" : undefined}
                aria-label={`${fmt(day, { weekday: "long", month: "long", day: "numeric" })}${busy.has(day) ? ", has events" : ""}`}
                className="flex flex-col items-center gap-0.5 rounded-md py-2 text-xs leading-4 font-semibold text-ink-muted transition-colors duration-150 hover:bg-sunken aria-[current=date]:bg-action aria-[current=date]:text-on-action"
              >
                {fmt(day, { weekday: "short" })}
                <b className={day === today ? "text-base leading-[22px]" : "text-base leading-[22px] text-ink"}>{Number(day.slice(8))}</b>
                <span
                  aria-hidden="true"
                  className={busy.has(day) ? (day === today ? "size-1 rounded-full bg-on-action" : "size-1 rounded-full bg-brand-ink") : "size-1"}
                />
              </Link>
            ))}
          </nav>
          {schedule.length ? <Timeline lines={schedule} label="Today's schedule" /> : <p className="text-sm leading-5 text-ink-muted">Nothing scheduled today.</p>}
        </section>
      ),
    },
    tasks: {
      id: "tasks",
      label: "Tasks",
      order: 4,
      node: (
        <section aria-labelledby="tasks-title" className="flex min-w-0 flex-col gap-3">
          <div className="flex items-center justify-between">
            <h2 id="tasks-title" className="text-lg leading-6 font-bold">
              Tasks
            </h2>
            <Link href="/todo" className={linkCls}>
              See all
            </Link>
          </div>
          {d.cardTasks.length > 0 && (
            <div className="flex items-center gap-3 text-[13px] font-semibold text-ink-muted tabular-nums">
              <div
                role="progressbar"
                aria-label="Tasks done today"
                aria-valuenow={Math.round((cardDone / d.cardTasks.length) * 100)}
                aria-valuemin={0}
                aria-valuemax={100}
                className="h-2 flex-1 overflow-hidden rounded-full bg-sunken"
              >
                <span className="block h-full rounded-full transition-[width] duration-500 ease-out bg-action" style={{ width: `${(cardDone / d.cardTasks.length) * 100}%` }} />
              </div>
              {cardDone} of {d.cardTasks.length} done
            </div>
          )}
          {d.cardTasks.length ? (
            <ul className="flex flex-col gap-2" aria-label="Tasks">
              {d.cardTasks.map((t) => (
                <TaskRow key={t.id} task={t} today={today} now={nowTime} showList lists={lists} labels={d.labelNames} />
              ))}
            </ul>
          ) : (
            <div className="rounded-lg bg-surface shadow-card">
              <EmptyState icon={ListChecksIcon} title="No tasks for today" text="Add one small task." />
            </div>
          )}
          <TodayTaskAdd />
        </section>
      ),
    },
    money: {
      id: "money",
      label: "Money",
      order: 2,
      node: d.wallets.length ? (
        <MoneyCard m={money} masked={hideBalance} />
      ) : (
        <section className="rounded-lg bg-surface shadow-card">
          <EmptyState
            icon={WalletIcon}
            title="No accounts yet"
            text="Add your first account to see your money here."
            action={
              <Link href="/finance" className={buttonVariants({ variant: "soft" })}>
                Open Finance
              </Link>
            }
          />
        </section>
      ),
    },
    goal: {
      id: "goal",
      label: "This week's goal",
      order: 5,
      node: (
        <section aria-label="This week's goal" className="relative overflow-hidden rounded-lg bg-brand p-5 text-on-brand">
          <p className="flex items-center gap-1.5 text-xs leading-4 font-semibold tracking-[.04em] uppercase">
            <TargetIcon className="size-4" strokeWidth={1.75} aria-hidden="true" />
            This week&apos;s goal
          </p>
          <h2 className="mt-2 mb-1 pr-12 font-display text-xl leading-7 font-light tracking-[-0.02em]">{goal.title}</h2>
          <p className="text-sm leading-5">{goal.sub}</p>
          <div className="mt-4 flex items-center gap-3 text-[13px] font-bold tabular-nums">
            <div
              role="progressbar"
              aria-valuenow={Math.min(goal.pct, 100)}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={goalLink.bar}
              className="h-2 flex-1 overflow-hidden rounded-full bg-on-brand/16"
            >
              <span className="block h-full rounded-full transition-[width] duration-500 ease-out bg-on-brand" style={{ width: `${Math.min(goal.pct, 100)}%` }} />
            </div>
            {goal.pct}%
          </div>
          <Link href={goalLink.href} aria-label={goalLink.label} className="absolute top-5 right-5 grid size-10 place-items-center rounded-full bg-on-brand text-brand">
            <ArrowRightIcon className="size-5" strokeWidth={2} />
          </Link>
        </section>
      ),
    },
    upcoming: {
      id: "upcoming",
      label: "Coming up",
      order: 6,
      node: (
        <section aria-labelledby="upcoming-title" className={card}>
          <h2 id="upcoming-title" className="mb-3 text-base leading-6 font-bold">
            Coming up
          </h2>
          {comingUp.length ? (
            <div className="flex flex-col gap-4">
              {comingUp.map((g) => (
                <div key={g.day}>
                  <h3 className="mb-1 text-xs leading-4 font-semibold tracking-[.04em] text-ink-muted uppercase">{formatDue(g.day, null, today)}</h3>
                  <ul className="flex flex-col">
                    {g.items.map((i) => (
                      <li key={i.key}>
                        <Link href={i.href} className="flex min-h-11 items-center gap-3 rounded-sm text-sm">
                          <span aria-hidden="true" className={cn("size-2 flex-none rounded-full", i.tone === "peach" ? "bg-peach-ink" : "bg-brand-ink")} />
                          <span className="min-w-0 flex-1 truncate font-semibold">{i.title}</span>
                          <span className="flex-none text-[13px] text-ink-muted">{[i.time, i.meta].filter(Boolean).join(" · ")}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm leading-5 text-ink-muted">Nothing in the next 7 days.</p>
          )}
        </section>
      ),
    },
  }
  const extra: TodayCard[] = [
    ...(d.setup.done < d.setup.steps.length || sampleData
      ? [{ id: "start", label: "Getting started", wide: true, dismissible: true, order: 0, node: <GettingStarted steps={d.setup.steps} sample={!!sampleData} /> }]
      : []),
    ...(d.lastWeek ? [{ id: "weekly", label: "Last week", wide: true, order: 7, node: <WeeklySummary {...d.lastWeek} /> }] : []),
  ]

  return (
    <>
      <PageHeader eyebrow={formatLongDate(now, tz)}>
        <h1 className="mt-0.5 font-display text-[24px] leading-[30px] font-light tracking-[-0.03em] md:text-[40px] md:leading-[44px]">
          {greeting(hourIn(now, tz))},{" "}
          <span className="rounded-full bg-peach px-[.2em] text-on-peach [box-decoration-break:clone]">{name}</span>
        </h1>
        <p className="mt-1 text-[13px] leading-5 font-medium text-ink-muted md:mt-2 md:text-sm">
          {summary.map((p, i) => (
            <span key={p.href}>
              {i > 0 && " · "}
              <Link href={p.href} className="hover:text-ink hover:underline">
                {p.text}
              </Link>
            </span>
          ))}
        </p>
      </PageHeader>
      <Link href={focus ? "/" : "/?focus=1"} className={cn(buttonVariants({ variant: focus ? "soft" : "ghost", size: "sm" }), "self-start")} aria-pressed={focus}>
        <CrosshairIcon /> {focus ? "Show everything" : "Focus"}
      </Link>
      {focus ? (
        // TY-13: only what needs doing today
        <div className="grid grid-cols-1 gap-4 md:gap-6 lg:grid-cols-2">
          <div className="lg:col-span-2">{cards.attn.node}</div>
          {cards.plan.node}
          {cards.tasks.node}
        </div>
      ) : (
        <TodayCards
          saved={settings.todayLayout}
          main={[...extra.filter((c) => c.id === "start"), cards.attn, cards.plan, cards.tasks, ...extra.filter((c) => c.id === "weekly")]}
          side={[cards.money, cards.goal, cards.upcoming]}
        />
      )}
    </>
  )
}

/** TY-06 timeline rows (events, timed tasks, bills). */
function Timeline({ lines, label }: { lines: Line[]; label: string }) {
  return (
    <ul aria-label={label} className="flex flex-col">
      {lines.map((ev) => (
        <li
          key={ev.key}
          className="relative pb-4 last:pb-0 [&:not(:last-child)]:before:absolute [&:not(:last-child)]:before:top-[18px] [&:not(:last-child)]:before:bottom-0.5 [&:not(:last-child)]:before:left-[81px] [&:not(:last-child)]:before:w-0.5 [&:not(:last-child)]:before:rounded-full [&:not(:last-child)]:before:bg-line"
        >
          <Link href={ev.href} className="grid grid-cols-[64px_12px_1fr] gap-x-3 rounded-sm" aria-label={`${ev.title}, ${ev.time}${ev.isNow ? ", happening now" : ""}`}>
            <span className="text-[13px] leading-5 font-semibold text-ink-muted tabular-nums">{ev.time}</span>
            <span
              aria-hidden="true"
              className={cn(
                "mt-1 size-3 rounded-full border-[3px]",
                ev.tone === "peach" ? "border-peach-ink" : "border-brand-ink",
                ev.isNow && (ev.tone === "peach" ? "bg-peach-ink" : "bg-brand-ink"),
              )}
            />
            <span className="min-w-0">
              <span className={cn("block truncate text-[15px] leading-5 font-semibold", ev.done && "text-ink-muted line-through")}>{ev.title}</span>
              {ev.meta && <span className="block truncate text-[13px] leading-[18px] text-ink-muted">{ev.meta}</span>}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}

/** TY-12: last week's finished tasks and spending, each against the week before. */
function WeeklySummary({ done, donePrev, spent, spentPrev }: { done: number; donePrev: number; spent: number; spentPrev: number }) {
  const rows = [
    { label: "Tasks finished", value: String(done), change: weekChange(done, donePrev), good: (n: number) => n >= 0 },
    { label: "Spent", value: formatIDR(spent), change: weekChange(spent, spentPrev), good: (n: number) => n <= 0 },
  ]
  return (
    <section aria-labelledby="weekly-title" className={card}>
      <h2 id="weekly-title" className="mb-3 flex items-center gap-1.5 text-base leading-6 font-bold">
        <CalendarRangeIcon className="size-5 text-brand-ink" strokeWidth={1.75} aria-hidden="true" />
        Last week
      </h2>
      <dl className="grid grid-cols-2 gap-3">
        {rows.map((r) => (
          <div key={r.label} className="flex flex-col gap-1">
            <dt className="text-[13px] leading-[18px] font-medium text-ink-muted">{r.label}</dt>
            <dd className="font-display text-[22px] leading-7 font-light tracking-[-0.02em] tabular-nums">{r.value}</dd>
            <dd className="text-[13px] text-ink-muted">
              {r.change ? (
                <span
                  className={cn(
                    "inline-flex h-6 items-center rounded-full px-2.5 font-semibold",
                    r.good(r.change.diff) ? "bg-brand-soft text-brand-ink" : "bg-peach-soft text-peach-ink",
                  )}
                >
                  {r.change.pct > 0 ? "+" : ""}
                  {r.change.pct}% vs the week before
                </span>
              ) : (
                "Nothing to compare yet"
              )}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
