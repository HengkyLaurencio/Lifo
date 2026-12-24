import { asc, isNotNull } from "drizzle-orm"
import { ChevronLeftIcon, ChevronRightIcon, CircleCheckBigIcon } from "lucide-react"
import type { Metadata } from "next"
import Link from "next/link"
import { EmptyState } from "@/components/empty-state"
import { PageHeader, PageTitle } from "@/components/shell/page-header"
import { buttonVariants } from "@/components/ui/button"
import { withUser } from "@/db"
import { habits } from "@/db/schema"
import { weekOf } from "@/lib/agenda"
import { addDays, todayIn } from "@/lib/dates"
import { streak, weekCount } from "@/lib/habits"
import { habitsWithDays } from "@/lib/habits-db"
import { requireUnlocked } from "@/lib/session"
import { getSettings } from "@/lib/settings"
import { ArchivedHabits, HabitList, type HabitView, NewHabitButton } from "./habits-client"

// Every page reads the signed-in user's data on each request, so navigations wait on the server by design.
export const instant = false

export const metadata: Metadata = { title: "Habits · Lifo" }

const isDate = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s))
const short = (d: string) => new Date(`${d}T00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })

/** HB-01…04: a week of every habit. */
export default async function HabitsPage({ searchParams }: PageProps<"/habits">) {
  const { userId } = await requireUnlocked()
  const { timezone: tz, weekStart } = await getSettings(userId)
  const sp = await searchParams
  const today = todayIn(tz)
  const thisWeek = weekOf(today, weekStart)
  const week = isDate(sp.week) && sp.week < thisWeek ? weekOf(sp.week, weekStart) : thisWeek
  const { rows, archived } = await withUser(userId, async (tx) => ({
    rows: await habitsWithDays(tx),
    archived: await tx.select({ id: habits.id, name: habits.name }).from(habits).where(isNotNull(habits.archivedAt)).orderBy(asc(habits.name)),
  }))
  const views: HabitView[] = rows.map((h) => {
    const done = new Set(h.done)
    return {
      id: h.id,
      name: h.name,
      tone: h.tone,
      days: h.days,
      startsOn: h.startsOn,
      reminderTime: h.reminderTime,
      done: h.done.filter((d) => d >= addDays(thisWeek, -84) || (d >= week && d < addDays(week, 7))),
      week: weekCount(h, done, week),
      streak: streak(h, done, today),
    }
  })
  const nav = buttonVariants({ variant: "ghost", size: "icon" })
  return (
    <>
      <PageHeader eyebrow="Small things, on their days">
        <PageTitle>Habits</PageTitle>
      </PageHeader>
      <section aria-label="Week" className="flex min-w-0 flex-col gap-3 rounded-lg bg-surface p-4 shadow-card md:p-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            <Link href={`/habits?week=${addDays(week, -7)}`} className={nav} aria-label="Previous week">
              <ChevronLeftIcon />
            </Link>
            {week < thisWeek && (
              <Link href={`/habits?week=${addDays(week, 7)}`} className={nav} aria-label="Next week">
                <ChevronRightIcon />
              </Link>
            )}
            <h2 className="text-base leading-6 font-bold">{week === thisWeek ? "This week" : `${short(week)} – ${short(addDays(week, 6))}`}</h2>
          </div>
          <NewHabitButton />
        </div>
        {views.length ? (
          <HabitList habits={views} week={week} today={today} />
        ) : (
          <EmptyState icon={CircleCheckBigIcon} title="No habits yet" text="Add something small, like reading ten pages, and tick it off on Today." />
        )}
      </section>
      {archived.length > 0 && (
        <section aria-labelledby="archived-title" className="mt-4 rounded-lg bg-surface p-4 shadow-card md:p-5">
          <h2 id="archived-title" className="text-base leading-6 font-bold">
            Archived
          </h2>
          <ArchivedHabits habits={archived} />
        </section>
      )}
    </>
  )
}
