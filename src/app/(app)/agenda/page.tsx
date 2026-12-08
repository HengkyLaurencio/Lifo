import { and, asc, desc, eq, gt, gte, inArray, isNotNull, isNull, lt, or } from "drizzle-orm"
import { CalendarDaysIcon, ChevronLeftIcon, ChevronRightIcon } from "lucide-react"
import type { Metadata } from "next"
import Link from "next/link"
import { EmptyState } from "@/components/empty-state"
import { PageHeader, PageTitle } from "@/components/shell/page-header"
import { buttonVariants } from "@/components/ui/button"
import { withUser } from "@/db"
import { calendars, eventExceptions, eventReminders, events } from "@/db/schema"
import { daysOf, expand, formatDuration, parseRule, wallClock, weekOf } from "@/lib/agenda"
import { addDays, formatTime, todayIn, zonedToUtc } from "@/lib/dates"
import { requireUnlocked } from "@/lib/session"
import { getSettings } from "@/lib/settings"
import { CalendarList, EventRow, NewEventButton, type EventForm, type EventView } from "./agenda-client"

export const metadata: Metadata = { title: "Agenda · Lifo" }

const isDate = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s))
const fmt = (date: string, o: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-US", { ...o, timeZone: "UTC" }).format(new Date(date + "T00:00:00Z"))

export default async function AgendaPage({ searchParams }: PageProps<"/agenda">) {
  const { userId } = await requireUnlocked()
  const { timezone: tz, weekStart } = await getSettings(userId)
  const sp = await searchParams
  const now = new Date()
  const today = todayIn(tz, now)
  const date = isDate(sp.date) ? sp.date : today
  const week = weekOf(date, weekStart)
  const from = zonedToUtc(week, "00:00", tz)
  const to = zonedToUtc(addDays(week, 7), "00:00", tz)

  const { cals, rows, exceptions, reminders } = await withUser(userId, async (tx) => {
    const cals = await tx.select().from(calendars).orderBy(desc(calendars.isDefault), asc(calendars.createdAt))
    const rows = await tx
      .select({ event: events, tone: calendars.tone })
      .from(events)
      .innerJoin(calendars, eq(calendars.id, events.calendarId))
      .where(
        and(
          eq(calendars.isVisible, true),
          lt(events.startsAt, to),
          or(
            and(isNull(events.recurrenceRule), gt(events.endsAt, from)),
            // a week of slack for occurrences that started before the window
            and(isNotNull(events.recurrenceRule), or(isNull(events.recurrenceUntil), gte(events.recurrenceUntil, addDays(week, -7)))),
          ),
        ),
      )
    const ids = rows.map((r) => r.event.id)
    const exceptions = ids.length ? await tx.select().from(eventExceptions).where(inArray(eventExceptions.eventId, ids)) : []
    const reminders = ids.length ? await tx.select().from(eventReminders).where(inArray(eventReminders.eventId, ids)) : []
    return { cals, rows, exceptions, reminders }
  })

  const occurrences = rows.flatMap((r) => expand(r.event, exceptions, from, to, tz).map((o) => ({ ...o, ...r })))
  const busy = new Set(occurrences.flatMap((o) => daysOf(o, tz)))
  const dayStart = zonedToUtc(date, "00:00", tz)
  const dayEnd = zonedToUtc(addDays(date, 1), "00:00", tz)

  const items: EventView[] = occurrences
    .filter((o) => o.start < dayEnd && o.end > dayStart)
    .sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start.getTime() - b.start.getTime())
    .map((o) => {
      const s = wallClock(o.start, tz)
      const e = wallClock(o.allDay ? new Date(o.end.getTime() - 1) : o.end, tz)
      const crosses = s.date !== e.date
      const rule = parseRule(o.event.recurrenceRule, wallClock(o.event.startsAt, tz).date)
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
        key: `${o.eventId}:${o.originalStart?.toISOString() ?? ""}`,
        eventId: o.eventId,
        originalStart: o.originalStart?.toISOString() ?? null,
        recurring: !!o.event.recurrenceRule,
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

  // new events start at the next full hour today, 9:00 AM on other days
  const hour = date === today ? Math.min(Number(wallClock(now, tz).time.slice(0, 2)) + 1, 23) : 9
  const pad = (h: number) => `${String(h).padStart(2, "0")}:00`
  const defaults: EventForm = {
    title: "",
    location: "",
    description: "",
    calendarId: cals.find((c) => c.isDefault)?.id ?? cals[0]?.id ?? "",
    allDay: false,
    startDate: date,
    startTime: pad(hour),
    endDate: hour === 23 ? addDays(date, 1) : date,
    endTime: pad((hour + 1) % 24),
    freq: "none",
    days: parseRule(null, date).days,
    until: "",
    reminders: [15],
  }
  const calendarOptions = cals.map((c) => ({ id: c.id, name: c.name, tone: c.tone, isDefault: c.isDefault, isVisible: c.isVisible }))
  const nav = buttonVariants({ variant: "ghost", size: "icon" })

  return (
    <>
      <PageHeader eyebrow="Agenda">
        <PageTitle>{fmt(date, { month: "long", year: "numeric" })}</PageTitle>
      </PageHeader>
      <div className="grid gap-4 lg:grid-cols-[1fr_280px] lg:items-start">
        <section aria-label="Week" className="flex min-w-0 flex-col gap-4 rounded-lg bg-surface p-5 shadow-card">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              <Link href={`/agenda?date=${addDays(date, -7)}`} className={nav} aria-label="Previous week">
                <ChevronLeftIcon />
              </Link>
              <Link href={`/agenda?date=${addDays(date, 7)}`} className={nav} aria-label="Next week">
                <ChevronRightIcon />
              </Link>
              {date !== today && (
                <Link href="/agenda" className={buttonVariants({ size: "sm" })}>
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
                href={`/agenda?date=${d}`}
                aria-current={d === date ? "date" : undefined}
                aria-label={`${fmt(d, { weekday: "long", month: "long", day: "numeric" })}${busy.has(d) ? ", has events" : ""}`}
                className="flex flex-col items-center gap-0.5 rounded-md py-2 text-xs leading-4 font-semibold text-ink-muted transition-colors duration-150 hover:bg-sunken aria-[current=date]:bg-action aria-[current=date]:text-on-action"
              >
                {fmt(d, { weekday: "short" })}
                <b className={d === date ? "text-base leading-[22px]" : "text-base leading-[22px] text-ink"}>{Number(d.slice(8))}</b>
                <span
                  aria-hidden="true"
                  className={busy.has(d) ? (d === date ? "size-1 rounded-full bg-on-action" : "size-1 rounded-full bg-brand-ink") : "size-1"}
                />
              </Link>
            ))}
          </nav>
          <h2 className="text-base leading-6 font-bold">
            {date === today ? "Today" : fmt(date, { weekday: "long" })}, {fmt(date, { month: "short", day: "numeric" })}
          </h2>
          {items.length === 0 ? (
            <EmptyState icon={CalendarDaysIcon} title="No events this day" text="Add a class, meeting or plan with the button above." />
          ) : (
            <ul className="flex flex-col" aria-label="Events">
              {items.map((ev) => (
                <EventRow key={ev.key} ev={ev} calendars={calendarOptions} />
              ))}
            </ul>
          )}
        </section>
        <CalendarList calendars={calendarOptions} />
      </div>
    </>
  )
}
