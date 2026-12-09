import { and, asc, desc, eq, gte, isNull, lt, lte, or, sql } from "drizzle-orm"
import {
  ArrowRightIcon,
  CalendarRangeIcon,
  CalendarDaysIcon,
  CrosshairIcon,
  ListChecksIcon,
  ReceiptIcon,
  RepeatIcon,
  TargetIcon,
  WalletIcon,
  type LucideIcon,
} from "lucide-react"
import type { Metadata } from "next"
import Link from "next/link"
import { EmptyState } from "@/components/empty-state"
import { PageHeader } from "@/components/shell/page-header"
import { buttonVariants } from "@/components/ui/button"
import { withUser } from "@/db"
import { budgets, goals, subscriptionCharges, subscriptions, taskLists, tasks, transactions } from "@/db/schema"
import { daysOf, formatDuration, wallClock, weekOf } from "@/lib/agenda"
import { occurrencesBetween } from "@/lib/agenda-db"
import { addDays, formatDue, formatTime, timeIn, todayIn, zonedToUtc } from "@/lib/dates"
import { budgetProgress, formatIDR, formatIDRCompact, monthOf } from "@/lib/finance"
import { goalSaved, spendingByCategory, walletsWithBalance } from "@/lib/finance-db"
import { formatLongDate, greeting, hourIn } from "@/lib/format"
import { requireUnlocked } from "@/lib/session"
import { getSettings } from "@/lib/settings"
import { dueChip, dueOf } from "@/lib/subscriptions"
import { budgetGoal, percentChange, savingsGoal, weekChange, weekGoal } from "@/lib/today"
import { labelNames, withTaskDetails } from "@/lib/todo-db"
import { cn } from "@/lib/utils"
import { Donut } from "./finance/parts"
import { TaskRow } from "./todo/todo-client"
import { TodayCards } from "./today-cards"
import { BalanceCard, GettingStarted } from "./today-client"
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

/** Read-only summary of every module (TY-01…08); writes happen in the source modules. */
export default async function TodayPage({ searchParams }: PageProps<"/">) {
  const { user, userId } = await requireUnlocked()
  const settings = await getSettings(userId)
  const { timezone: tz, weekStart, weeklyTaskTarget, hideBalance, weeklyGoalKind, weeklyGoalRefId, sampleData } = settings
  const focus = (await searchParams).focus === "1"
  const now = new Date()
  const today = todayIn(tz, now)
  const todayStart = zonedToUtc(today, "00:00", tz)
  const week = weekOf(today, weekStart)
  const weekFrom = zonedToUtc(week, "00:00", tz)
  const weekTo = zonedToUtc(addDays(week, 7), "00:00", tz)
  const month = monthOf(today)
  const name = user.nickname ?? user.name.split(" ")[0]

  const live = and(isNull(taskLists.archivedAt), isNull(tasks.deletedAt), isNull(tasks.parentTaskId)) // subtasks count through their parent
  const open = eq(tasks.status, "open")
  // the same set as Todo → Today: open and due today, plus anything checked off today
  const todayView = or(and(open, eq(tasks.dueDate, today)), gte(tasks.completedAt, todayStart))
  const notDeleted = isNull(transactions.deletedAt)

  // TY-12: on the first day of the week, last week next to the week before
  const lastFrom = addDays(week, -7)
  const prevFrom = addDays(week, -14)
  const lastWeek =
  today !== week
    ? null
    : await withUser(userId, async (tx) => {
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
        return {
          done: await done(lastFrom, week),
          donePrev: await done(prevFrom, lastFrom),
          spent: await spent(lastFrom, week),
          spentPrev: await spent(prevFrom, lastFrom),
        }
      })

  const d = await withUser(userId, async (tx) => ({
    lists: await tx.select().from(taskLists).orderBy(desc(taskLists.isInbox), asc(taskLists.position)),
    tasks: await tx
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
      .where(and(live, or(and(open, lte(tasks.dueDate, today)), gte(tasks.completedAt, todayStart))))
      // overdue first, then today by time; checked-off ones last
      .orderBy(sql`${tasks.status} = 'done'`, sql`${tasks.dueDate} asc nulls last`, sql`${tasks.dueTime} asc nulls last`, asc(tasks.position))
      .limit(5)
      .then((rows) => withTaskDetails(tx, rows)),
    labelNames: await labelNames(tx),
    dayTasks: (
      await tx.select({ total: count, done: doneCount }).from(tasks).innerJoin(taskLists, eq(taskLists.id, tasks.listId)).where(and(live, todayView))
    )[0],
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
    spentToday: (
      await tx
        .select({ n: sum(sql`${transactions.amount}`) })
        .from(transactions)
        .where(and(notDeleted, eq(transactions.type, "expense"), eq(transactions.occurredOn, today)))
    )[0].n,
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
    occurrences: await occurrencesBetween(tx, weekFrom, weekTo, tz),
    subs: await tx.select().from(subscriptions).where(eq(subscriptions.status, "active")),
    pending: await tx
      .select({ subscriptionId: subscriptionCharges.subscriptionId, dueDate: subscriptionCharges.dueDate })
      .from(subscriptionCharges)
      .where(eq(subscriptionCharges.status, "pending")),
    savings:
      weeklyGoalKind === "savings" && weeklyGoalRefId
        ? (await tx.select({ name: goals.name, target: goals.targetAmount, saved: goalSaved }).from(goals).where(eq(goals.id, weeklyGoalRefId)))[0]
        : undefined,
    // TY-15: what a new user has set up, sample rows left out
    setup: await setupProgress(tx, sampleData),
  }))

  // TY-04
  const total = d.wallets.reduce((s, w) => s + w.balance, 0)
  // shortcut: opening balances of accounts added this month count as last month's money, fine until balance history exists
  const delta = percentChange(total, total - d.monthNet)

  // TY-08: like Finance → Budgets, only categories with a budget count toward the percent
  const limit = d.budgets.reduce((s, b) => s + b.amount, 0)
  const budgeted = d.byCategory.filter((c) => d.budgets.some((b) => b.categoryId === c.categoryId)).reduce((s, c) => s + c.amount, 0)
  const budget = limit ? budgetProgress(budgeted, limit) : null

  // TY-06
  const busy = new Set(d.occurrences.flatMap((o) => daysOf(o, tz)))
  const dayEnd = zonedToUtc(addDays(today, 1), "00:00", tz)
  const events = d.occurrences
    .filter((o) => o.start < dayEnd && o.end > todayStart)
    .sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start.getTime() - b.start.getTime())
    .map((o) => {
      const s = wallClock(o.start, tz)
      return {
        key: `${o.eventId}:${o.originalStart?.toISOString() ?? ""}`,
        title: o.title,
        tone: o.tone,
        time: o.allDay ? "All day" : s.date < today ? "Cont." : formatTime(s.time),
        meta: [o.location, !o.allDay && formatDuration(o.end.getTime() - o.start.getTime())].filter(Boolean).join(" · "),
        isNow: !o.allDay && o.start <= now && now < o.end,
      }
    })

  // TY-13: the next event that hasn't ended, this week
  const upcoming = d.occurrences.filter((o) => o.end > now && !o.allDay).sort((a, b) => a.start.getTime() - b.start.getTime())[0]
  const nextEvent = upcoming && (() => {
    const s = wallClock(upcoming.start, tz)
    return {
      title: upcoming.title,
      time: upcoming.start <= now ? "Now" : `${formatDue(s.date, null, today)}, ${formatTime(s.time)}`,
      meta: upcoming.location ?? "",
      href: `/agenda?date=${s.date}`,
    }
  })()

  // TY-07: active bills due within 7 days (or late), nearest first
  const due = d.subs
    .map((s) => {
      const date = dueOf(s.nextBillingDate, d.pending.filter((c) => c.subscriptionId === s.id).map((c) => c.dueDate))
      return { ...s, date, chip: dueChip(date, today) }
    })
    .filter((s) => s.chip && s.kind === "expense")
    .sort((a, b) => a.date.localeCompare(b.date))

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
  const lists = d.lists.map((l) => ({ id: l.id, name: l.name, isInbox: l.isInbox, archived: !!l.archivedAt }))
  const tiles: { href: string; icon: LucideIcon; value: string; label: string; peach?: boolean; desktop?: boolean }[] = [
    { href: "/todo", icon: ListChecksIcon, value: `${d.dayTasks.done}/${d.dayTasks.total}`, label: "Tasks done" },
    {
      href: `/finance/transactions?type=expense&from=${today}&to=${today}`,
      icon: ReceiptIcon,
      value: formatIDRCompact(d.spentToday),
      label: "Spent today",
    },
    { href: "/agenda", icon: CalendarDaysIcon, value: String(events.length), label: "Events today" },
    // the mobile mockup has three tiles; bills stay in "Due soon" below
    { href: "/finance/subscriptions", icon: RepeatIcon, value: String(due.length), label: "Bills due", peach: true, desktop: true },
  ]

  return (
    <>
      <PageHeader eyebrow={formatLongDate(now, tz)}>
        <h1 className="mt-1 font-display text-[28px] leading-8 font-bold tracking-[-0.03em] md:text-[40px] md:leading-[44px]">
          {greeting(hourIn(now, tz))},{" "}
          <span className="rounded-full bg-peach px-[.2em] text-on-peach [box-decoration-break:clone]">{name}</span>
        </h1>
      </PageHeader>
      <Link href={focus ? "/" : "/?focus=1"} className={cn(buttonVariants({ variant: focus ? "soft" : "ghost", size: "sm" }), "self-start")} aria-pressed={focus}>
        <CrosshairIcon /> {focus ? "Show everything" : "Focus"}
      </Link>
      {focus ? (
        <FocusView
          task={d.tasks.find((t) => t.status === "open")}
          event={nextEvent}
          taskProps={{ today, now: timeIn(tz, now), lists, labels: d.labelNames }}
        />
      ) : (
      <TodayCards
        saved={settings.todayLayout}
        main={[
          ...(d.setup.done < d.setup.steps.length || sampleData
            ? [{ id: "start", label: "Getting started", wide: true, node: <GettingStarted steps={d.setup.steps} sample={!!sampleData} /> }]
            : []),
          { id: "tiles", label: "At a glance", wide: true, node: (
            <>
            <nav aria-label="Today at a glance" className="grid grid-cols-3 gap-2 md:grid-cols-4 md:gap-3">
              {tiles.map((t) => (
                <Link
                  key={t.label}
                  href={t.href}
                  className={cn(
                    "flex min-w-0 flex-col gap-2 rounded-lg bg-surface p-3 shadow-card transition-shadow duration-150 hover:shadow-pop md:gap-3 md:p-4",
                    t.desktop && "max-md:hidden",
                  )}
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      "grid size-9 place-items-center rounded-full",
                      t.peach ? "bg-peach-soft text-peach-ink" : "bg-brand-soft text-brand-ink",
                    )}
                  >
                    <t.icon className="size-[18px]" strokeWidth={1.75} />
                  </span>
                  <span>
                    <b className="block truncate font-display text-lg leading-6 font-bold tracking-[-0.02em] tabular-nums md:text-[26px] md:leading-[30px]">
                      {t.value}
                    </b>
                    <span className="block truncate text-[13px] leading-[18px] font-medium text-ink-muted">{t.label}</span>
                  </span>
                </Link>
              ))}
            </nav>
            </>
          ) },
          ...(lastWeek
            ? [
                {
                  id: "weekly",
                  label: "Last week",
                  wide: true,
                  node: <WeeklySummary {...lastWeek} />,
                },
              ]
            : []),
          { id: "goal", label: "This week's goal", wide: true, node: (
            <>
            <section aria-label="This week's goal" className="relative overflow-hidden rounded-lg bg-brand p-5 text-on-brand">
              <p className="flex items-center gap-1.5 text-xs leading-4 font-semibold tracking-[.04em] uppercase">
                <TargetIcon className="size-4" strokeWidth={1.75} aria-hidden="true" />
                This week&apos;s goal
              </p>
              <h2 className="mt-2 mb-1 pr-12 font-display text-2xl leading-7 font-bold tracking-[-0.02em]">{goal.title}</h2>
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
                  <span className="block h-full rounded-full bg-on-brand" style={{ width: `${Math.min(goal.pct, 100)}%` }} />
                </div>
                {goal.pct}%
              </div>
              <Link
                href={goalLink.href}
                aria-label={goalLink.label}
                className="absolute top-5 right-5 grid size-10 place-items-center rounded-full bg-on-brand text-brand"
              >
                <ArrowRightIcon className="size-5" strokeWidth={2} />
              </Link>
            </section>
            </>
          ) },
          { id: "tasks", label: "Today's tasks", node: (
            <>
            <section aria-labelledby="tasks-title" className="flex min-w-0 flex-col gap-3">
              <div className="flex items-center justify-between">
                <h2 id="tasks-title" className="text-lg leading-6 font-bold">
                  Today&apos;s tasks
                </h2>
                <Link href="/todo" className={linkCls}>
                  See all
                </Link>
              </div>
              {d.tasks.length ? (
                <ul className="flex flex-col gap-2" aria-label="Tasks">
                  {d.tasks.map((t) => (
                    <TaskRow key={t.id} task={t} today={today} now={timeIn(tz, now)} showList lists={lists} labels={d.labelNames} />
                  ))}
                </ul>
              ) : (
                <div className="rounded-lg bg-surface shadow-card">
                  <EmptyState
                    icon={ListChecksIcon}
                    title="No tasks for today"
                    text="Add one small task."
                    action={
                      <Link href="/todo" className={buttonVariants({ variant: "soft" })}>
                        Add a task
                      </Link>
                    }
                  />
                </div>
              )}
            </section>
            </>
          ) },
          { id: "spending", label: "Spending", node: (
            <>
            <section aria-labelledby="spending-title" className={cn(card, "min-w-0")}>
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 id="spending-title" className="text-base leading-6 font-bold">
                  <Link href="/finance">Spending</Link>
                </h2>
                {budget && (
                  <Link
                    href="/finance/budgets"
                    className={cn(
                      "inline-flex h-7 items-center rounded-full px-3 text-xs font-semibold",
                      budget.over ? "bg-negative text-on-negative" : "bg-brand-soft text-brand-ink",
                    )}
                  >
                    {budget.pct}% of budget
                  </Link>
                )}
              </div>
              <Donut rows={d.byCategory} label="This month's spending by category" />
            </section>
            </>
          ) },
        ]}
        side={[
          { id: "balance", label: "Balance", node: (
            <>
            {d.wallets.length ? (
              <BalanceCard total={total} delta={delta} masked={hideBalance} />
            ) : (
              <section className="rounded-lg bg-surface shadow-card">
                <EmptyState
                  icon={WalletIcon}
                  title="No accounts yet"
                  text="Add your first account to see your balance here."
                  action={
                    <Link href="/finance" className={buttonVariants({ variant: "soft" })}>
                      Add an account
                    </Link>
                  }
                />
              </section>
            )}
            </>
          ) },
          { id: "agenda", label: "Agenda", node: (
            <>
            <section aria-labelledby="agenda-title" className={card}>
              <div className="mb-3 flex items-center justify-between">
                <h2 id="agenda-title" className="text-base leading-6 font-bold">
                  Agenda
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
              {events.length ? (
                <ul aria-label="Today's events" className="flex flex-col">
                  {events.map((ev) => (
                    <li
                      key={ev.key}
                      className="relative pb-4 last:pb-0 [&:not(:last-child)]:before:absolute [&:not(:last-child)]:before:top-[18px] [&:not(:last-child)]:before:bottom-0.5 [&:not(:last-child)]:before:left-[81px] [&:not(:last-child)]:before:w-0.5 [&:not(:last-child)]:before:rounded-full [&:not(:last-child)]:before:bg-line"
                    >
                      <Link
                        href={`/agenda?date=${today}`}
                        className="grid grid-cols-[64px_12px_1fr] gap-x-3 rounded-sm"
                        aria-label={`${ev.title}, ${ev.time}${ev.isNow ? ", happening now" : ""}`}
                      >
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
                          <span className="block truncate text-[15px] leading-5 font-semibold">{ev.title}</span>
                          {ev.meta && <span className="block truncate text-[13px] leading-[18px] text-ink-muted">{ev.meta}</span>}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm leading-5 text-ink-muted">No events today.</p>
              )}
            </section>
            </>
          ) },
          { id: "due", label: "Due soon", node: (
            <>
            <section aria-labelledby="due-title" className={cn(card, "pt-4 pb-1")}>
              <div className="flex items-center justify-between">
                <h2 id="due-title" className="text-base leading-6 font-bold">
                  Due soon
                </h2>
                <Link href="/finance/subscriptions" className={linkCls}>
                  Subscriptions
                </Link>
              </div>
              {due.length ? (
                <ul>
                  {due.slice(0, 3).map((s) => (
                    <li key={s.id} className="flex items-center gap-3 py-3 [&+&]:border-t [&+&]:border-line">
                      <span
                        aria-hidden="true"
                        className={cn(
                          "grid size-10 flex-none place-items-center rounded-md text-base font-bold",
                          s.tone === "peach" ? "bg-peach-soft text-peach-ink" : "bg-brand-soft text-brand-ink",
                        )}
                      >
                        {s.initial ?? s.name[0].toUpperCase()}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[15px] leading-[22px] font-semibold">{s.name}</span>
                        <span className="block truncate text-[13px] leading-[18px] font-medium text-ink-muted">
                          {formatDue(s.date, null, today)}
                        </span>
                      </span>
                      <span className="flex flex-col items-end gap-1">
                        <span className="text-[15px] font-bold whitespace-nowrap tabular-nums">{formatIDR(s.amount)}</span>
                        <span
                          className={cn(
                            "inline-flex h-[22px] items-center rounded-full px-2 text-[11px] font-semibold whitespace-nowrap",
                            s.chip!.tone === "danger" ? "bg-negative text-on-negative" : "bg-peach-soft text-peach-ink",
                          )}
                        >
                          {s.chip!.label}
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="pt-2 pb-4 text-sm leading-5 text-ink-muted">No bills in the next 7 days.</p>
              )}
            </section>
            </>
          ) },
        ]}
      />
      )}
    </>
  )
}

/** TY-13: only what's next. */
function FocusView({
  task,
  event,
  taskProps,
}: {
  task: Parameters<typeof TaskRow>[0]["task"] | undefined
  event: { title: string; time: string; meta: string; href: string } | undefined
  taskProps: Omit<Parameters<typeof TaskRow>[0], "task" | "showList">
}) {
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-6">
      <section aria-labelledby="next-task" className="flex flex-col gap-3">
        <h2 id="next-task" className="text-lg leading-6 font-bold">
          Next task
        </h2>
        {task ? (
          <ul aria-label="Next task">
            <TaskRow task={task} showList {...taskProps} />
          </ul>
        ) : (
          <p className={cn(card, "text-sm text-ink-muted")}>Nothing left for today.</p>
        )}
      </section>
      <section aria-labelledby="next-event" className="flex flex-col gap-3">
        <h2 id="next-event" className="text-lg leading-6 font-bold">
          Next event
        </h2>
        {event ? (
          <div className={cn(card, "flex items-center gap-3")}>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px] leading-[22px] font-semibold">{event.title}</span>
              <span className="block truncate text-[13px] leading-[18px] text-ink-muted">{[event.time, event.meta].filter(Boolean).join(" · ")}</span>
            </span>
            <Link href={event.href} className={buttonVariants({ variant: "soft", size: "sm" })}>
              Open
            </Link>
          </div>
        ) : (
          <p className={cn(card, "text-sm text-ink-muted")}>No more events this week.</p>
        )}
      </section>
    </div>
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
            <dd className="font-display text-[22px] leading-7 font-bold tracking-[-0.02em] tabular-nums">{r.value}</dd>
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
