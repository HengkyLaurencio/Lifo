import { and, asc, desc, eq, getTableColumns, gte, isNotNull, isNull, lt, lte, or, sql } from "drizzle-orm"
import { CrosshairIcon, WalletIcon } from "lucide-react"
import type { Metadata } from "next"
import Link from "next/link"
import { EmptyState } from "@/components/empty-state"
import { GoogleSync } from "@/components/google-sync"
import { PhoneActions } from "@/components/shell/page-header"
import { buttonVariants } from "@/components/ui/button"
import { withUser } from "@/db"
import { budgets, debts, goals, googleConnections, habits, subscriptionCharges, subscriptions, taskLists, tasks, transactions } from "@/db/schema"
import { daysOf, wallClock, weekOf } from "@/lib/agenda"
import { occurrencesBetween, tasksOf } from "@/lib/agenda-db"
import { addDays, formatDue, formatDuration, formatTime, timeIn, todayIn, zonedToUtc } from "@/lib/dates"
import { budgetProgress, formatIDR, monthOf } from "@/lib/finance"
import { debtPaid, goalSaved, spendingByCategory, walletsWithBalance } from "@/lib/finance-db"
import { eventsSummary, eventWhen } from "@/lib/day-arc"
import { greeting, hourIn } from "@/lib/format"
import { scheduledOn, weekCount } from "@/lib/habits"
import { habitsWithDays } from "@/lib/habits-db"
import { requireUnlocked } from "@/lib/session"
import { getSettings } from "@/lib/settings"
import { dueChip, dueOf } from "@/lib/subscriptions"
import { budgetGoal, percentChange, savingsGoal, weekGoal } from "@/lib/today"
import { labelNames, withBlocks, withTaskDetails } from "@/lib/todo-db"
import { cn } from "@/lib/utils"
import { FirstHabitCard, HabitsCard } from "./habits/habits-client"
import { TaskRow } from "./todo/todo-client"
import { ShowMore } from "./show-more"
import { type TodayCard, TodayCards } from "./today-cards"
import { type AttentionItem, GettingStarted, MoneyCard, NeedsAttention, ScheduleCheck, TodayTaskAdd } from "./today-client"
import { TodayScene } from "./today-scene"
import { card, cardGrid, cardHead, cardMeta, cardTitle, onGround } from "./today-styles"
import { reviewWeek, showReview } from "@/lib/review"
import { setupProgress, weekNumbers } from "@/lib/today-db"
import { WeekNumbers } from "./week-numbers"

// Every page reads the signed-in user's data on each request, so navigations wait on the server by design.
export const instant = false

export const metadata: Metadata = { title: "Today · Lifo" }

const fmt = (date: string, o: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-US", { ...o, timeZone: "UTC" }).format(new Date(date + "T00:00:00Z"))
const count = sql<number>`count(*)`.mapWith(Number)
const doneCount = sql<number>`count(*) filter (where ${tasks.status} = 'done')`.mapWith(Number)
const sum = (expr: ReturnType<typeof sql>) => sql<number>`coalesce(sum(${expr}), 0)`.mapWith(Number)
const linkCls = "tap relative text-sm leading-5 text-ink-muted hover:text-ink hover:underline"
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`

type Line = { key: string; time: string; title: string; meta: string; href: string; tone: "brand" | "peach"; isNow?: boolean; done?: boolean; taskId?: string }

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

  // TY-12/19: from the last day of a week until it is reviewed, at most through the second day of the next one
  const reviewing = showReview(today, weekStart, settings.reviewedWeek) ? reviewWeek(today, weekStart) : null

  // one transaction for the whole page: each extra one costs database round trips
  const d = await withUser(userId, async (tx) => {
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
        estimateMinutes: tasks.estimateMinutes,
      })
      .from(tasks)
      .innerJoin(taskLists, eq(taskLists.id, tasks.listId))
      .where(and(live, or(and(open, lte(tasks.dueDate, horizon)), gte(tasks.completedAt, todayStart))))
      .orderBy(sql`${tasks.status} = 'done'`, sql`${tasks.dueDate} asc nulls last`, sql`${tasks.dueTime} asc nulls last`, asc(tasks.position))
      .limit(300)
    const timed = (t: (typeof taskRows)[number]) => t.dueDate === today && !!t.dueTime
    const cardRows = taskRows.filter((t) => !timed(t) && (t.status === "done" || (t.dueDate && t.dueDate <= today)))
    const occurrences = await occurrencesBetween(tx, weekFrom, occTo, tz)
    return {
      lastWeek: reviewing ? await weekNumbers(tx, reviewing, tz) : null,
      lists: await tx.select().from(taskLists).orderBy(desc(taskLists.isInbox), asc(taskLists.position)),
      taskRows,
      cardTasks: await withBlocks(tx, await withTaskDetails(tx, cardRows), tz),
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
      occurrences,
      planned: await tasksOf(tx, occurrences),
      habits: (await habitsWithDays(tx, week)).filter((h) => scheduledOn(h, today)),
      noHabits: !(await tx.select({ id: habits.id }).from(habits).limit(1)).length,
      // with each bill's oldest unpaid charge
      subs: await tx
        .select({ ...getTableColumns(subscriptions), pending: sql<string | null>`min(${subscriptionCharges.dueDate})` })
        .from(subscriptions)
        .leftJoin(subscriptionCharges, and(eq(subscriptionCharges.subscriptionId, subscriptions.id), eq(subscriptionCharges.status, "pending")))
        .where(eq(subscriptions.status, "active"))
        .groupBy(subscriptions.id),
      debts: await tx
        .select({ id: debts.id, person: debts.person, amount: debts.amount, paid: debtPaid, direction: debts.direction, dueDate: debts.dueDate })
        .from(debts)
        .where(and(isNull(debts.settledAt), isNotNull(debts.dueDate), lte(debts.dueDate, horizon)))
        .orderBy(asc(debts.dueDate)),
      savings:
        weeklyGoalKind === "savings" && weeklyGoalRefId
          ? (await tx.select({ name: goals.name, target: goals.targetAmount, saved: goalSaved }).from(goals).where(eq(goals.id, weeklyGoalRefId)))[0]
          : undefined,
      google: (await tx.select({ status: googleConnections.status }).from(googleConnections))[0]?.status === "active",
      // TY-15: what a new user has set up, sample rows left out
      setup: await setupProgress(tx, sampleData),
    }
  })

  // AC-17: the setting hides every amount here; the Money card has its own eye to show them
  const idr = hideBalance ? () => "IDR ••••" : formatIDR
  const lists = d.lists.map((l) => ({ id: l.id, name: l.name, isInbox: l.isInbox, archived: !!l.archivedAt }))
  const openRows = d.taskRows.filter((t) => t.status === "open")
  const overdue = openRows.filter((t) => t.dueDate! < today || (t.dueDate === today && t.dueTime && t.dueTime.slice(0, 5) < nowTime.slice(0, 5)))

  const openDebts = d.debts.map((x) => ({ ...x, left: Math.max(x.amount - x.paid, 0) }))

  // bills: active expenses due within 7 days or late, nearest first (TY-04, TY-16, TY-17)
  const due = d.subs
    .map((s) => {
      const date = dueOf(s.nextBillingDate, s.pending ? [s.pending] : [])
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
      .map((s) => ({ key: `bill:${s.id}:${s.date}`, kind: "bill" as const, id: s.id, title: `${s.name}, ${idr(s.amount)}`, name: s.name, meta: `Due ${s.chip!.label.toLowerCase()}`.replace("Due overdue", "Overdue"), href: "/finance/subscriptions", due: s.date })),
    ...d.budgets.flatMap((b) => {
      const c = d.byCategory.find((x) => x.categoryId === b.categoryId)
      return c && c.amount > b.amount
        ? [{ key: `budget:${b.categoryId}:${month}`, kind: "budget" as const, id: b.categoryId, title: `${c.name} is over budget`, meta: `${idr(c.amount - b.amount)} over`, href: "/finance/budgets" }]
        : []
    }),
    ...openDebts.map((x) => ({
      key: `debt:${x.id}:${x.dueDate}`,
      kind: "debt" as const,
      id: x.id,
      title: x.direction === "i_owe" ? `You owe ${x.person}` : `${x.person} owes you`,
      meta: `${idr(x.left)} · ${formatDue(x.dueDate!, null, today)}`,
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
      .map((s) => ({ key: `bill:${s.id}`, sort: "00:00", time: "Bill", title: s.name, meta: idr(s.amount), href: "/finance/subscriptions", tone: "peach" as const })),
    ...todays.map((o) => {
      const s = wallClock(o.start, tz)
      const task = d.planned.get(o.event.taskId ?? "")
      return {
        key: `${o.eventId}:${o.originalStart?.toISOString() ?? ""}`,
        sort: o.allDay || s.date < today ? "00:01" : s.time,
        time: o.allDay ? "All day" : s.date < today ? "Cont." : formatTime(s.time),
        title: o.title,
        meta: [o.location, !o.allDay && formatDuration(o.end.getTime() - o.start.getTime())].filter(Boolean).join(" · "),
        href: `/agenda?date=${today}`,
        tone: o.tone,
        isNow: !o.allDay && o.start <= now && now < o.end,
        done: task?.done,
        taskId: task?.id,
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
        taskId: t.id,
      })),
  ].sort((a, b) => a.sort.localeCompare(b.sort))

  // TY-17: the next 7 days, nearest first
  const comingUp = Array.from({ length: 7 }, (_, i) => addDays(today, i + 1)).flatMap((date) => {
    const day = `${fmt(date, { weekday: "short" })} ${Number(date.slice(8))}`
    return [
      ...d.occurrences
        .filter((o) => wallClock(o.start, tz).date === date)
        .map((o) => ({ key: `${o.eventId}:${o.start.toISOString()}`, title: o.title, meta: o.allDay ? "All day" : formatTime(wallClock(o.start, tz).time), href: `/agenda?date=${date}` })),
      ...openRows.filter((t) => t.dueDate === date).map((t) => ({ key: `task:${t.id}`, title: t.title, meta: t.dueTime ? formatTime(t.dueTime) : "Task", href: "/todo?view=upcoming" })),
      ...due.filter((s) => s.date === date).map((s) => ({ key: `bill:${s.id}`, title: s.name, meta: idr(s.amount), href: "/finance/subscriptions" })),
      ...openDebts.filter((x) => x.dueDate === date).map((x) => ({ key: `debt:${x.id}`, title: `${x.person} (debt)`, meta: idr(x.left), href: "/finance/debts" })),
    ].map((i) => ({ ...i, day }))
  })

  // TY-14: tasks (default), the monthly budget, or a savings goal; a deleted goal falls back to tasks
  const goalKind = weeklyGoalKind === "savings" && !d.savings ? "tasks" : weeklyGoalKind
  const goal =
    goalKind === "budget"
      ? budgetGoal(budgeted, limit, name, idr)
      : goalKind === "savings" && d.savings
        ? savingsGoal(d.savings.saved, d.savings.target, d.savings.name, name, idr)
        : weekGoal(d.weekTasks.done, d.weekTasks.total, name, weeklyTaskTarget)
  const goalLink = {
    tasks: { href: "/todo?view=upcoming", label: "View this week's tasks", bar: "Tasks done this week" },
    budget: { href: "/finance/budgets", label: "View budgets", bar: "Share of this month's budget used" },
    savings: { href: "/finance/goals", label: "View goals", bar: "Saved toward the goal" },
  }[goalKind]

  // TY-02
  const tasksLeft = openRows.filter((t) => t.dueDate === today).length
  const billsToday = due.filter((s) => s.date === today).length
  const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5))
  const nowMinutes = minutes(nowTime)
  // TY-18: what the sun passes today; all-day events have no place on its path, they get their own line
  const arcEvents = todays
    .filter((o) => !o.allDay)
    .map((o) => {
      const s = wallClock(o.start, tz)
      const e = wallClock(o.end, tz)
      return {
        id: `${o.eventId}:${o.start.toISOString()}`,
        title: o.title,
        start: s.date < today ? -1 : minutes(s.time),
        end: e.date > today ? (o.end.getTime() === dayEnd.getTime() ? 1440 : 1441) : minutes(e.time),
      }
    })
  const allDay = todays.filter((o) => o.allDay).map((o) => o.title)
  const summary = [
    { href: "/todo", text: tasksLeft ? `${plural(tasksLeft, "task")} left` : "No tasks left" },
    { href: "/agenda", text: arcEvents.length ? eventsSummary(arcEvents, nowMinutes) : allDay.length ? plural(allDay.length, "event") : "no events" },
    { href: "/finance/subscriptions", text: `${plural(billsToday, "bill")} due` },
  ]

  const cardDone = d.cardTasks.filter((t) => t.status === "done").length
  const cards: Record<string, TodayCard> = {
    attn: { id: "attn", label: "Needs attention", order: 1, node: <NeedsAttention items={attention} today={today} /> },
    plan: {
      id: "plan",
      label: "Schedule",
      span: 3,
      order: 4,
      node: (
        <section aria-labelledby="plan-title" className={card}>
          <div className={cardHead}>
            <h2 id="plan-title" className={cardTitle}>
              Schedule
            </h2>
            <Link href="/agenda" className={linkCls}>
              {fmt(today, { month: "long" })}
            </Link>
          </div>
          <div className="grid gap-4 pt-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:gap-10">
          <nav aria-label="This week" className="grid grid-cols-7 gap-1 self-start">
            {Array.from({ length: 7 }, (_, i) => addDays(week, i)).map((day) => (
              <Link
                key={day}
                href={`/agenda?date=${day}`}
                aria-current={day === today ? "date" : undefined}
                aria-label={`${fmt(day, { weekday: "long", month: "long", day: "numeric" })}${busy.has(day) ? ", has events" : ""}`}
                className="flex flex-col items-center gap-0.5 rounded-md py-2 text-xs leading-4 font-semibold text-ink-muted transition-colors duration-150 hover:bg-sunken aria-[current=date]:bg-orange aria-[current=date]:text-on-orange"
              >
                {fmt(day, { weekday: "short" })}
                <b className={day === today ? "text-base leading-[22px]" : "text-base leading-[22px] text-ink"}>{Number(day.slice(8))}</b>
                <span
                  aria-hidden="true"
                  className={busy.has(day) ? (day === today ? "size-1 rounded-full bg-on-orange" : "size-1 rounded-full bg-brand-ink") : "size-1"}
                />
              </Link>
            ))}
          </nav>
          {schedule.length ? <Timeline lines={schedule} label="Today's schedule" /> : <p className="text-sm leading-5 text-ink-muted">Nothing scheduled today.</p>}
          </div>
        </section>
      ),
    },
    tasks: {
      id: "tasks",
      label: "Tasks",
      order: 3,
      node: (
        <section aria-labelledby="tasks-title" className={card}>
          <div className={cardHead}>
            <h2 id="tasks-title" className={cardTitle}>
              Tasks
            </h2>
            <Link href="/todo" className={linkCls}>
              {d.cardTasks.length ? `${cardDone} of ${d.cardTasks.length} done` : "See all"}
            </Link>
          </div>
          {d.cardTasks.length ? (
            <ShowMore max={6} label="Tasks" className="flex flex-col *:border-b!">
              {d.cardTasks.map((t) => (
                <TaskRow key={t.id} task={t} today={today} now={nowTime} showList compact lists={lists} labels={d.labelNames} />
              ))}
            </ShowMore>
          ) : (
            <p className="py-4 text-[15px] text-ink-muted">No tasks for today. Add one small task.</p>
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
        <section className={cn(card, "justify-center")}>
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
        <section aria-labelledby="goal-title" className={cn(card, "relative hover:[&_h2]:underline")}>
          <div className="flex min-h-8 items-center justify-between gap-3">
            <h2 id="goal-title" className={cardTitle}>
              This week
            </h2>
            <span className={cardMeta}>{goal.pct}%</span>
          </div>
          <div
            role="progressbar"
            aria-valuenow={Math.min(goal.pct, 100)}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={goalLink.bar}
            className="mt-2 mb-3 h-1 flex-none overflow-hidden rounded-full bg-line"
          >
            <span className="block h-full rounded-full bg-orange transition-[width] duration-500 ease-out" style={{ width: `${Math.min(goal.pct, 100)}%` }} />
          </div>
          <p className="text-[15px] leading-[22px] font-semibold">{goal.title}</p>
          <p className="text-[15px] leading-[22px] text-ink-muted">{goal.sub}</p>
          {/* the whole card is the link */}
          <Link href={goalLink.href} aria-label={goalLink.label} className="absolute inset-0 rounded-lg" />
        </section>
      ),
    },
    upcoming: {
      id: "upcoming",
      label: "Coming up",
      span: 2,
      order: 6,
      node: (
        <section aria-labelledby="upcoming-title" className={card}>
          <div className={cardHead}>
            <h2 id="upcoming-title" className={cardTitle}>
              Coming up
            </h2>
            <span className={cardMeta}>Next 7 days</span>
          </div>
          {comingUp.length ? (
            <ShowMore max={8} label="Coming up" className="grid md:grid-cols-2 md:gap-x-6 md:pt-1 lg:grid-cols-4">
              {comingUp.map((i) => (
                <li key={i.key} className="border-b border-line last:border-0 md:border-0">
                  <Link href={i.href} className="flex min-h-11 items-center gap-3 rounded-sm py-1.5 text-[15px] leading-5 hover:[&>b]:underline md:flex-col md:items-stretch md:justify-center md:gap-0">
                    <span className="w-14 flex-none text-sm text-ink-muted md:hidden">{i.day}</span>
                    <b className="min-w-0 flex-1 truncate font-semibold md:flex-none">{i.title}</b>
                    <span className="flex-none text-sm text-ink-muted md:hidden">{i.meta}</span>
                    <span className="truncate text-sm text-ink-muted max-md:hidden">
                      {i.day}, {i.meta}
                    </span>
                  </Link>
                </li>
              ))}
            </ShowMore>
          ) : (
            <p className="pt-4 text-[15px] text-ink-muted">Nothing in the next 7 days.</p>
          )}
        </section>
      ),
    },
  }
  // HB-02: hidden on days without one; before the first habit, a way in. Its own id, so hiding it never hides the real card
  const habitCards: TodayCard[] = d.habits.length
    ? [
        {
          id: "habits",
          label: "Habits",
          span: 3,
          order: 3,
          node: (
            <HabitsCard today={today} habits={d.habits.map((h) => ({ id: h.id, name: h.name, tone: h.tone, done: h.done.includes(today), week: weekCount(h, new Set(h.done), week) }))} />
          ),
        },
      ]
    : d.noHabits
      ? [{ id: "first-habit", label: "Add a habit", span: 3, order: 3, dismissible: true, node: <FirstHabitCard /> }]
      : []
  const extra: TodayCard[] = [
    ...(d.setup.done < d.setup.steps.length || sampleData
      ? [{ id: "start", label: "Getting started", span: 3 as const, dismissible: true, order: 0, node: <GettingStarted steps={d.setup.steps} sample={!!sampleData} /> }]
      : []),
    ...(d.lastWeek ? [{ id: "weekly", label: "Last week", span: 3 as const, order: 7, node: <WeekCard idr={idr} numbers={d.lastWeek} title={reviewing === week ? "Your week so far" : "Last week"} /> }] : []),
  ]

  const date = fmt(today, { weekday: "long", month: "long", day: "numeric" })
  const focusLink = (
    <Link href={focus ? "/" : "/?focus=1"} className={cn(buttonVariants({ variant: "ghost", size: "sm" }), onGround)} aria-pressed={focus}>
      <CrosshairIcon /> {focus ? "Show everything" : "Focus"}
    </Link>
  )

  return (
    <>
      <div
        style={{ viewTransitionName: "page-header" }}
        className="sky-bar sticky top-(--vv-top) z-30 -mx-4 -mt-4 flex items-center justify-between px-4 pt-3 pb-1 pl-5 text-[15px] text-sky-ink [--focus:var(--sky-ink)] md:hidden"
      >
        <p>{date}</p>
        <PhoneActions />
      </div>
      {d.google && <GoogleSync />}
      <TodayScene events={arcEvents} now={nowMinutes} today={today} timezone={tz} />
      {/* phones: 30px and 209px down, so the greeting never touches the sun at any hour. Under the sun's path, above the valley; the cards start at the foot of the mountains */}
      <header className="flex min-h-[312px] flex-col items-center pt-[124px] text-center text-sky-ink [--focus:var(--sky-ink)] md:min-h-[424px] md:pt-[130px]">
        <p className="text-base leading-6 max-md:hidden">{date}</p>
        <h1 className="max-w-[min(78vw,290px)] font-display text-[30px] leading-[34px] max-[359px]:text-[26px] font-light tracking-[-0.05em] wrap-anywhere md:mt-2 md:max-w-[60vw] md:text-[clamp(44px,4.5vw,64px)] md:leading-[1.1]">
          {greeting(hourIn(now, tz))}, <br className="md:hidden" />
          {name}
        </h1>
        <p className="mt-1.5 text-sm leading-5 md:mt-2.5 md:text-[17px] md:leading-6">
          {summary.map((p, i) => (
            <span key={p.href}>
              {i > 0 && ", "}
              <Link href={p.href} className="tap relative hover:underline">
                {p.text}
              </Link>
            </span>
          ))}
        </p>
        {allDay.length > 0 && (
          <Link href={`/agenda?date=${today}`} className="max-w-[230px] truncate text-sm leading-5 hover:underline md:mt-1 md:max-w-[420px]">
            All day: {allDay.join(", ")}
          </Link>
        )}
        {arcEvents.length > 0 && <p className="sr-only">Today&apos;s events: {arcEvents.map((e) => `${e.title}, ${eventWhen(e, nowMinutes)}`).join("; ")}</p>}
      </header>
      {focus ? (
        // TY-13: only what needs doing today
        <>
          <div className={cardGrid}>
            <div className="min-w-0">{cards.attn.node}</div>
            <div className="min-w-0 lg:col-span-2">{cards.tasks.node}</div>
            <div className="min-w-0 md:col-span-2 lg:col-span-3">{cards.plan.node}</div>
          </div>
          <div className="flex justify-center">{focusLink}</div>
        </>
      ) : (
        <TodayCards
          saved={settings.todayLayout}
          cards={[...extra.filter((c) => c.id === "start"), cards.attn, cards.tasks, cards.money, cards.goal, cards.upcoming, ...habitCards, cards.plan, ...extra.filter((c) => c.id === "weekly")]}
        >
          {focusLink}
        </TodayCards>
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
          <div className="relative grid grid-cols-[64px_12px_1fr] gap-x-3">
            <span className="text-[13px] leading-5 font-semibold text-ink-muted tabular-nums">{ev.time}</span>
            {ev.taskId ? (
              <ScheduleCheck id={ev.taskId} title={ev.title} done={!!ev.done} />
            ) : (
              <span
                aria-hidden="true"
                className={cn(
                  "mt-1 size-3 rounded-full border-[3px]",
                  ev.tone === "peach" ? "border-peach-ink" : "border-brand-ink",
                  ev.isNow && (ev.tone === "peach" ? "bg-peach-ink" : "bg-brand-ink"),
                )}
              />
            )}
            {/* the whole line is the link; a task's checkbox sits above it */}
            <Link href={ev.href} className="min-w-0 rounded-sm after:absolute after:inset-0" aria-label={`${ev.title}, ${ev.time}${ev.isNow ? ", happening now" : ""}`}>
              <span className={cn("block truncate text-[15px] leading-5 font-semibold", ev.done && "text-ink-muted line-through")}>{ev.title}</span>
              {ev.meta && <span className="block truncate text-[13px] leading-[18px] text-ink-muted">{ev.meta}</span>}
            </Link>
          </div>
        </li>
      ))}
    </ul>
  )
}

/** TY-12: last week's finished tasks and spending, each against the week before; the way into the review (TY-19). */
function WeekCard({ title, idr, numbers }: { title: string; idr: (n: number) => string; numbers: Awaited<ReturnType<typeof weekNumbers>> }) {
  return (
    <section aria-labelledby="weekly-title" className={card}>
      <div className={cn(cardHead, "mb-3")}>
        <h2 id="weekly-title" className={cardTitle}>
          {title}
        </h2>
        <Link href="/review" className={linkCls}>
          Review your week
        </Link>
      </div>
      <WeekNumbers idr={idr} {...numbers} />
    </section>
  )
}
