import { and, asc, desc, eq, exists, gte, inArray, isNull, lte, notExists, or, sql } from "drizzle-orm"
import { CalendarDaysIcon, CheckSquareIcon, ChevronLeftIcon, ChevronRightIcon, RepeatIcon } from "lucide-react"
import type { Metadata } from "next"
import Link from "next/link"
import { redirect } from "next/navigation"
import { z } from "zod"
import { EmptyState } from "@/components/empty-state"
import { GoogleSync } from "@/components/google-sync"
import { PageHeader, PageTitle } from "@/components/shell/page-header"
import { buttonVariants } from "@/components/ui/button"
import { withUser } from "@/db"
import { calendars, eventReminders, events, googleConnections, notes, subscriptionCharges, subscriptions, taskLists, tasks } from "@/db/schema"
import { canAddTo, daysOf, isReadOnly, newEventForm, parseEventRule, ruleText, wallClock, weekOf } from "@/lib/agenda"
import { eventDay, occurrencesBetween, tasksOf } from "@/lib/agenda-db"
import { addDays, formatDue, formatDuration, formatTime, todayIn, zonedToUtc } from "@/lib/dates"
import { formatIDR } from "@/lib/finance"
import { BODY_START, displayTitle } from "@/lib/notes"
import { requireUnlocked } from "@/lib/session"
import { getSettings } from "@/lib/settings"
import { cn } from "@/lib/utils"
import { CalendarList, EventRow, NewEventButton, type EventForm, type EventView } from "./agenda-client"
import { DayPlan } from "./day-grid"
import { SlidingPill } from "@/components/sliding-pill"

// Every page reads the signed-in user's data on each request, so navigations wait on the server by design.
export const instant = false

export const metadata: Metadata = { title: "Agenda · Lifo" }

const isDate = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s))
const fmt = (date: string, o: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-US", { ...o, timeZone: "UTC" }).format(new Date(date + "T00:00:00Z"))

/** All-day events first */
const byTime = (a: { allDay: boolean; start: Date }, b: { allDay: boolean; start: Date }) => Number(b.allDay) - Number(a.allDay) || a.start.getTime() - b.start.getTime()

export default async function AgendaPage({ searchParams }: PageProps<"/agenda">) {
  const { userId } = await requireUnlocked()
  const { timezone: tz, weekStart } = await getSettings(userId)
  const sp = await searchParams
  const now = new Date()
  const today = todayIn(tz, now)
  // SRC-01: an event from search, a link or a reminder shows on its own day
  if (z.uuid().safeParse(sp.open).success && !isDate(sp.date)) {
    const seen = new Date(typeof sp.from === "string" ? sp.from : "")
    const day = await withUser(userId, (tx) => eventDay(tx, sp.open as string, Number.isNaN(seen.getTime()) ? now : seen, tz))
    if (day) redirect(`/agenda?date=${day}&open=${sp.open}`)
  }
  const date = isDate(sp.date) ? sp.date : today
  const month = sp.view === "month" // AG-08
  const hours = sp.view === "day" // AG-17
  const monthStart = date.slice(0, 8) + "01"
  const monthEnd = addDays(addDays(monthStart, 32).slice(0, 8) + "01", -1)
  const week = weekOf(date, weekStart)
  const gridStart = month ? weekOf(monthStart, weekStart) : week
  const gridEnd = month ? addDays(weekOf(monthEnd, weekStart), 7) : addDays(week, 7)
  const from = zonedToUtc(gridStart, "00:00", tz)
  const to = zonedToUtc(gridEnd, "00:00", tz)

  const { cals, connection, occurrences, reminders, linkedNotes, planned, toPlan, dueTasks, bills } = await withUser(userId, async (tx) => {
    const cals = await tx.select().from(calendars).orderBy(desc(calendars.isDefault), asc(calendars.createdAt))
    const occurrences = await occurrencesBetween(tx, from, to, tz)
    const ids = [...new Set(occurrences.map((o) => o.eventId))]
    return {
      cals,
      connection: (await tx.select({ status: googleConnections.status }).from(googleConnections))[0],
      occurrences,
      reminders: ids.length ? await tx.select().from(eventReminders).where(inArray(eventReminders.eventId, ids)) : [],
      // AG-09 / NT-09: notes written from an event
      linkedNotes: ids.length
        ? await tx
            .select({ id: notes.id, title: notes.title, body: sql<string>`left(${notes.body}, ${BODY_START})`, eventId: notes.eventId })
            .from(notes)
            .where(and(inArray(notes.eventId, ids), isNull(notes.deletedAt)))
            .orderBy(desc(notes.updatedAt))
        : [],
      planned: await tasksOf(tx, occurrences),
      // AG-17: open tasks due by this day or undated, without time still ahead of them
      toPlan: hours
        ? await tx
            .select({ id: tasks.id, title: tasks.title, dueDate: tasks.dueDate, dueTime: tasks.dueTime, minutes: tasks.estimateMinutes })
            .from(tasks)
            .innerJoin(taskLists, eq(taskLists.id, tasks.listId))
            .where(
              and(
                eq(tasks.status, "open"),
                isNull(tasks.deletedAt),
                isNull(tasks.parentTaskId),
                isNull(taskLists.archivedAt),
                or(lte(tasks.dueDate, date), isNull(tasks.dueDate)),
                notExists(tx.select({ id: events.id }).from(events).where(and(eq(events.taskId, tasks.id), gte(events.endsAt, now)))),
              ),
            )
            .orderBy(sql`${tasks.dueDate} asc nulls last`, sql`${tasks.dueTime} asc nulls last`, desc(tasks.priority), asc(tasks.position))
            .limit(50)
        : [],
      // AG-10: task deadlines and billing dates, shown as markers (edited in their own module)
      dueTasks: month || hours
        ? []
        : await tx
            .select({ id: tasks.id, title: tasks.title, dueTime: tasks.dueTime })
            .from(tasks)
            .where(and(eq(tasks.dueDate, date), eq(tasks.status, "open"), isNull(tasks.deletedAt), isNull(tasks.parentTaskId)))
            .orderBy(asc(tasks.dueTime)),
      bills: month || hours
        ? []
        : await tx
            .select({ id: subscriptions.id, name: subscriptions.name, amount: subscriptions.amount })
            .from(subscriptions)
            .where(
              and(
                or(
                  eq(subscriptions.nextBillingDate, date),
                  // still unpaid from that day
                  exists(
                    tx
                      .select({ id: subscriptionCharges.id })
                      .from(subscriptionCharges)
                      .where(and(eq(subscriptionCharges.subscriptionId, subscriptions.id), eq(subscriptionCharges.dueDate, date), eq(subscriptionCharges.status, "pending"))),
                  ),
                ),
                eq(subscriptions.status, "active"), eq(subscriptions.kind, "expense"),
              ),
            ),
    }
  })

  const busy = new Set(occurrences.flatMap((o) => daysOf(o, tz)))
  const dayStart = zonedToUtc(date, "00:00", tz)
  const dayEnd = zonedToUtc(addDays(date, 1), "00:00", tz)

  const items: EventView[] = occurrences
    .filter((o) => o.start < dayEnd && o.end > dayStart)
    .sort(byTime)
    .map((o) => {
      const s = wallClock(o.start, tz)
      const e = wallClock(o.allDay ? new Date(o.end.getTime() - 1) : o.end, tz)
      const crosses = s.date !== e.date
      const rule = parseEventRule(o.event, tz)
      const form: EventForm = {
        title: o.title,
        location: o.location ?? "",
        description: o.event.description ?? "",
        calendarId: o.event.calendarId,
        allDay: o.allDay,
        startDate: s.date,
        startTime: o.allDay ? "09:00" : s.time,
        endDate: e.date,
        endTime: o.allDay ? "10:00" : e.time,
        freq: rule.freq,
        days: rule.days,
        until: o.event.recurrenceUntil ?? "",
        reminders: reminders.filter((r) => r.eventId === o.eventId).map((r) => r.minutesBefore),
      }
      return {
        notes: linkedNotes.filter((n) => n.eventId === o.eventId).map((n) => ({ id: n.id, title: displayTitle(n.title, n.body) })),
        noteTitle: `${o.title} · ${fmt(s.date, { month: "short", day: "numeric" })}`,
        key: `${o.eventId}:${o.originalStart?.toISOString() ?? ""}`,
        eventId: o.eventId,
        originalStart: o.originalStart?.toISOString() ?? null,
        recurring: !!o.event.recurrenceRule,
        synced: isReadOnly(o.event, cals.find((c) => c.id === o.event.calendarId)!),
        googleLink: o.event.googleLink,
        task: planned.get(o.event.taskId ?? "") ?? null,
        customRepeat: rule.freq === "custom" ? ruleText(o.event.recurrenceRule!) + (o.event.timeZone && o.event.timeZone !== tz ? `, ${o.event.timeZone.replaceAll("_", " ")} time` : "") : null,
        tone: o.tone,
        title: o.title,
        time: o.allDay ? "All day" : s.date < date ? "Cont." : formatTime(s.time),
        meta: [
          o.location,
          o.allDay
            ? crosses && `Until ${fmt(e.date, { month: "short", day: "numeric" })}`
            : crosses
              ? `${s.date < date ? "Since" : "Until"} ${fmt(s.date < date ? s.date : e.date, { weekday: "short" })} ${formatTime(s.date < date ? s.time : e.time)}`
              : formatDuration(o.end.getTime() - o.start.getTime()),
        ]
          .filter(Boolean)
          .join(" · "),
        isNow: o.start <= now && now < o.end,
        form,
      }
    })

  const defaults = newEventForm(cals.find((c) => c.isDefault)?.id ?? cals.find(canAddTo)?.id ?? "", date, today, now, tz)
  const calendarOptions = cals.map((c) => ({
    id: c.id,
    name: c.name,
    tone: c.tone,
    isDefault: c.isDefault,
    isVisible: c.isVisible,
    source: c.googleSynced ? ("google" as const) : c.icsUrl ? ("ics" as const) : null,
    writable: canAddTo(c),
    syncedAt: c.syncedAt?.toISOString() ?? null,
  }))
  const nav = buttonVariants({ variant: "ghost", size: "icon" })

  return (
    <>
      <PageHeader eyebrow="Agenda">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <PageTitle>{fmt(date, { month: "long", year: "numeric" })}</PageTitle>
          <nav aria-label="Calendar view" className="relative isolate inline-flex gap-1 rounded-full bg-sunken p-1">
            <SlidingPill className="rounded-full bg-surface shadow-card" />
            {(
              [
                ["day", "Day", `/agenda?view=day&date=${date}`],
                ["week", "Week", `/agenda?date=${date}`],
                ["month", "Month", `/agenda?view=month&date=${date}`],
              ] as const
            ).map(([v, label, href]) => (
              <Link
                key={v}
                href={href}
                data-tab
                aria-current={v === (month ? "month" : hours ? "day" : "week") ? "page" : undefined}
                className="tap relative flex h-9 items-center rounded-full px-4 text-sm font-semibold text-ink-muted transition-colors duration-300 aria-[current=page]:text-ink"
              >
                {label}
              </Link>
            ))}
          </nav>
        </div>
      </PageHeader>
      {connection?.status === "active" && <GoogleSync />}
      {connection?.status === "reconnect" && (
        <p className="mb-4 rounded-lg bg-surface p-4 text-sm shadow-card">
          Google Calendar stopped syncing. <Link href="/settings#google" className="font-semibold underline">Connect it again</Link>
        </p>
      )}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_280px] lg:items-start">
        {month ? (
          <MonthGrid
            date={date}
            today={today}
            monthStart={monthStart}
            gridStart={gridStart}
            gridEnd={gridEnd}
            byDay={Map.groupBy(
              occurrences.toSorted(byTime).flatMap((o) => daysOf(o, tz).map((day) => ({ day, key: `${o.eventId}:${o.originalStart?.toISOString() ?? ""}`, title: o.title, tone: o.tone }))),
              (e) => e.day,
            )}
            nav={nav}
          />
        ) : (
        <section aria-label={hours ? "Day" : "Week"} className="flex min-w-0 flex-col gap-4 rounded-lg bg-surface p-5 shadow-card">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              <Link href={hours ? `/agenda?view=day&date=${addDays(date, -1)}` : `/agenda?date=${addDays(date, -7)}`} className={nav} aria-label={hours ? "Previous day" : "Previous week"}>
                <ChevronLeftIcon />
              </Link>
              <Link href={hours ? `/agenda?view=day&date=${addDays(date, 1)}` : `/agenda?date=${addDays(date, 7)}`} className={nav} aria-label={hours ? "Next day" : "Next week"}>
                <ChevronRightIcon />
              </Link>
              {date !== today && (
                <Link href={hours ? "/agenda?view=day" : "/agenda"} className={buttonVariants({ size: "sm" })}>
                  Today
                </Link>
              )}
            </div>
            <NewEventButton key={String(sp.new === "1")} initial={defaults} calendars={calendarOptions} autoOpen={sp.new === "1"} />
          </div>
          <nav aria-label="Days" className="grid grid-cols-7 gap-1">
            {Array.from({ length: 7 }, (_, i) => addDays(week, i)).map((d) => (
              <Link
                key={d}
                href={hours ? `/agenda?view=day&date=${d}` : `/agenda?date=${d}`}
                aria-current={d === date ? "date" : undefined}
                aria-label={`${fmt(d, { weekday: "long", month: "long", day: "numeric" })}${busy.has(d) ? ", has events" : ""}`}
                className="flex flex-col items-center gap-0.5 rounded-md py-2 text-xs leading-4 font-semibold text-ink-muted transition-colors duration-150 hover:bg-sunken aria-[current=date]:bg-orange aria-[current=date]:text-on-orange"
              >
                {fmt(d, { weekday: "short" })}
                <b className={cn("text-base leading-[22px]", d !== date && "text-ink", d !== date && d === today && "underline decoration-orange decoration-2 underline-offset-4")}>{Number(d.slice(8))}</b>
                <span
                  aria-hidden="true"
                  className={busy.has(d) ? (d === date ? "size-1 rounded-full bg-on-orange" : "size-1 rounded-full bg-brand-ink") : "size-1"}
                />
              </Link>
            ))}
          </nav>
          <h2 className="text-base leading-6 font-bold">
            {date === today ? "Today" : fmt(date, { weekday: "long" })}, {fmt(date, { month: "short", day: "numeric" })}
          </h2>
          {hours ? (
            <DayPlan
              date={date}
              now={date === today ? now.getTime() / 60_000 - dayStart.getTime() / 60_000 : null}
              events={items}
              tasks={toPlan.map((t) => ({ id: t.id, title: t.title, minutes: t.minutes, meta: t.dueDate ? formatDue(t.dueDate, t.dueTime, today) : "" }))}
              calendars={calendarOptions}
              initial={defaults}
            />
          ) : items.length === 0 ? (
            <EmptyState icon={CalendarDaysIcon} title="No events this day" text="Add a class, meeting or plan with the button above." />
          ) : (
            <ul className="flex flex-col" aria-label="Events">
              {items.map((ev) => (
                <EventRow key={ev.key} ev={ev} calendars={calendarOptions} />
              ))}
            </ul>
          )}
          {(dueTasks.length > 0 || bills.length > 0) && (
            <div className="flex flex-col gap-2 border-t border-line pt-4">
              <h3 className="text-[13px] leading-[18px] font-semibold text-ink-muted">Also due</h3>
              <ul className="flex flex-col gap-1" aria-label="Also due">
                {dueTasks.map((t) => (
                  <li key={t.id}>
                    <Link href="/todo?view=upcoming" className="flex min-h-11 items-center gap-3 rounded-sm text-sm hover:bg-sunken">
                      <CheckSquareIcon className="size-[18px] flex-none text-brand-ink" aria-hidden="true" />
                      <span className="min-w-0 flex-1 truncate font-semibold">{t.title}</span>
                      <span className="text-[13px] text-ink-muted">{t.dueTime ? formatTime(t.dueTime) : "Any time"}</span>
                    </Link>
                  </li>
                ))}
                {bills.map((b) => (
                  <li key={b.id}>
                    <Link href="/finance/subscriptions" className="flex min-h-11 items-center gap-3 rounded-sm text-sm hover:bg-sunken">
                      <RepeatIcon className="size-[18px] flex-none text-peach-ink" aria-hidden="true" />
                      <span className="min-w-0 flex-1 truncate font-semibold">{b.name}</span>
                      <span className="text-[13px] text-ink-muted tabular-nums">{formatIDR(b.amount)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
        )}
        <CalendarList calendars={calendarOptions} />
      </div>
    </>
  )
}

/** AG-08: the month as a grid with the events of each day (only their number on phones); a day opens its week. */
function MonthGrid({
  date,
  today,
  monthStart,
  gridStart,
  gridEnd,
  byDay,
  nav,
}: {
  date: string
  today: string
  monthStart: string
  gridStart: string
  gridEnd: string
  byDay: Map<string, { key: string; title: string; tone: "brand" | "peach" }[]>
  nav: string
}) {
  const days: string[] = []
  for (let d = gridStart; d < gridEnd; d = addDays(d, 1)) days.push(d)
  const prev = addDays(monthStart, -1).slice(0, 8) + "01"
  const next = addDays(monthStart, 32).slice(0, 8) + "01"
  return (
    <section aria-label="Month" className="flex min-w-0 flex-col gap-4 rounded-lg bg-surface p-5 shadow-card">
      <div className="flex items-center gap-1">
        <Link href={`/agenda?view=month&date=${prev}`} className={nav} aria-label="Previous month">
          <ChevronLeftIcon />
        </Link>
        <Link href={`/agenda?view=month&date=${next}`} className={nav} aria-label="Next month">
          <ChevronRightIcon />
        </Link>
        {date.slice(0, 7) !== today.slice(0, 7) && (
          <Link href="/agenda?view=month" className={buttonVariants({ size: "sm" })}>
            Today
          </Link>
        )}
      </div>
      <div className="grid grid-cols-7 gap-1" role="presentation">
        {days.slice(0, 7).map((d) => (
          <span key={d} aria-hidden="true" className="text-center text-xs font-semibold text-ink-muted">
            {fmt(d, { weekday: "short" })}
          </span>
        ))}
        {days.map((d) => {
          const list = byDay.get(d) ?? []
          const n = list.length
          const titles = list.slice(0, n > 3 ? 2 : 3)
          const inMonth = d.slice(0, 7) === monthStart.slice(0, 7)
          return (
            <Link
              key={d}
              href={`/agenda?date=${d}`}
              aria-current={d === today ? "date" : undefined}
              aria-label={`${fmt(d, { weekday: "long", month: "long", day: "numeric" })}, ${n === 0 ? "no events" : `${n === 1 ? "1 event" : `${n} events`}: ${titles.map((e) => e.title).join(", ")}`}`}
              className={cn(
                "flex min-h-16 min-w-0 flex-col items-start gap-1 rounded-md p-2 text-left transition-colors duration-150 hover:bg-sunken md:min-h-28",
                !inMonth && "opacity-45",
              )}
            >
              <span className={cn("text-sm leading-5 font-bold tabular-nums", d === today && "-m-1 grid size-7 place-items-center rounded-full bg-orange text-on-orange")}>{Number(d.slice(8))}</span>
              {n > 0 && (
                <span className="rounded-full bg-brand-soft px-2 text-xs leading-5 font-semibold text-brand-ink tabular-nums md:hidden">
                  {n}
                </span>
              )}
              {titles.map((e) => (
                <span key={e.key} className={cn("hidden w-full truncate rounded-sm px-1.5 text-xs leading-5 font-semibold md:block", e.tone === "peach" ? "bg-peach-soft text-peach-ink" : "bg-brand-soft text-brand-ink")}>
                  {e.title}
                </span>
              ))}
              {n > titles.length && <span className="hidden px-1.5 text-xs leading-4 font-semibold text-ink-muted md:block">+{n - titles.length} more</span>}
            </Link>
          )
        })}
      </div>
    </section>
  )
}
