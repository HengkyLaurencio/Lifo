import { and, asc, eq, ilike, isNull, or, sql } from "drizzle-orm"
import { CalendarDaysIcon, ListChecksIcon, NotebookPenIcon, ReceiptIcon, RepeatIcon, SearchIcon, type LucideIcon } from "lucide-react"
import type { Metadata } from "next"
import Link from "next/link"
import { EmptyState } from "@/components/empty-state"
import { PageHeader, PageTitle } from "@/components/shell/page-header"
import { withUser } from "@/db"
import { categories, events, notes, subscriptions, taskLists, tasks, transactions } from "@/db/schema"
import { wallClock } from "@/lib/agenda"
import { formatDue, formatTime, todayIn } from "@/lib/dates"
import { formatIDR } from "@/lib/finance"
import { transactionRows } from "@/lib/finance-db"
import { displayTitle, excerpt, toTsQuery } from "@/lib/notes"
import { requireUnlocked } from "@/lib/session"
import { getSettings } from "@/lib/settings"
import { Amount } from "../finance/parts"

// Every page reads the signed-in user's data on each request, so navigations wait on the server by design.
export const instant = false

export const metadata: Metadata = { title: "Search · Lifo" }

const LIMIT = 5
type Hit = { key: string; href: string; title: string; meta: string; right?: React.ReactNode }
type Group = { label: string; icon: LucideIcon; all: string; hits: Hit[] }

/** AC-13: one query across modules, results grouped by module. */
export default async function SearchPage({ searchParams }: PageProps<"/search">) {
  const { userId } = await requireUnlocked()
  const { timezone: tz } = await getSettings(userId)
  const sp = await searchParams
  const q = (typeof sp.q === "string" ? sp.q : "").trim().slice(0, 100)
  const today = todayIn(tz)
  const like = `%${q.replace(/[\\%_]/g, (c) => "\\" + c)}%`
  const tsq = toTsQuery(q)

  const d = q
    ? await withUser(userId, async (tx) => ({
        tasks: await tx
          .select({ id: tasks.id, title: tasks.title, dueDate: tasks.dueDate, dueTime: tasks.dueTime, status: tasks.status, listId: tasks.listId, listName: taskLists.name })
          .from(tasks)
          .innerJoin(taskLists, eq(taskLists.id, tasks.listId))
          .where(and(isNull(tasks.deletedAt), or(ilike(tasks.title, like), ilike(tasks.notes, like))))
          .orderBy(sql`${tasks.status} = 'done'`, sql`${tasks.dueDate} asc nulls last`)
          .limit(LIMIT),
        events: await tx
          .select({ id: events.id, title: events.title, startsAt: events.startsAt, allDay: events.allDay, location: events.location })
          .from(events)
          .where(or(ilike(events.title, like), ilike(events.location, like)))
          // nearest to now first, past or future
          .orderBy(sql`abs(extract(epoch from ${events.startsAt} - now()))`)
          .limit(LIMIT),
        transactions: await transactionRows(tx, or(ilike(transactions.note, like), ilike(categories.name, like)), LIMIT),
        notes: tsq
          ? await tx
              .select({ id: notes.id, title: notes.title, body: notes.body })
              .from(notes)
              .where(and(isNull(notes.deletedAt), sql`${notes.searchVector} @@ to_tsquery('simple', ${tsq})`))
              .orderBy(sql`ts_rank(${notes.searchVector}, to_tsquery('simple', ${tsq})) desc`)
              .limit(LIMIT)
          : [],
        subscriptions: await tx
          .select()
          .from(subscriptions)
          .where(ilike(subscriptions.name, like))
          .orderBy(asc(subscriptions.name))
          .limit(LIMIT),
      }))
    : null

  const enc = encodeURIComponent(q)
  const groups: Group[] = d
    ? [
        {
          label: "Tasks",
          icon: ListChecksIcon,
          all: "/todo",
          hits: d.tasks.map((t) => ({
            key: t.id,
            href: `/todo?list=${t.listId}`,
            title: t.title,
            meta: [t.status === "done" ? "Done" : t.dueDate && formatDue(t.dueDate, t.dueTime, today), t.listName].filter(Boolean).join(" · "),
          })),
        },
        {
          label: "Events",
          icon: CalendarDaysIcon,
          all: "/agenda",
          hits: d.events.map((e) => {
            const s = wallClock(e.startsAt, tz)
            return {
              key: e.id,
              href: `/agenda?date=${s.date}`,
              title: e.title,
              meta: [formatDue(s.date, null, today), e.allDay ? "All day" : formatTime(s.time), e.location].filter(Boolean).join(" · "),
            }
          }),
        },
        {
          label: "Transactions",
          icon: ReceiptIcon,
          all: `/finance/transactions?q=${enc}`,
          hits: d.transactions.map((t) => ({
            key: t.id,
            href: `/finance/transactions?q=${enc}`,
            title: t.note || t.categoryName || (t.type === "transfer" ? `Transfer to ${t.toWalletName}` : "Transaction"),
            meta: [formatDue(t.occurredOn, null, today), t.categoryName, t.walletName].filter(Boolean).join(" · "),
            right: <Amount type={t.type} amount={t.amount} className="text-[15px]" />,
          })),
        },
        {
          label: "Notes",
          icon: NotebookPenIcon,
          all: `/notes?q=${enc}`,
          hits: d.notes.map((n) => ({ key: n.id, href: `/notes/${n.id}`, title: displayTitle(n.title, n.body), meta: excerpt(n.title, n.body) })),
        },
        {
          label: "Subscriptions",
          icon: RepeatIcon,
          all: "/finance/subscriptions",
          hits: d.subscriptions.map((s) => ({
            key: s.id,
            href: "/finance/subscriptions",
            title: s.name,
            meta: s.status === "active" ? `Next ${formatDue(s.nextBillingDate, null, today)}` : s.status === "paused" ? "Paused" : "Cancelled",
            right: <span className="text-[15px] font-bold whitespace-nowrap tabular-nums">{formatIDR(s.amount)}</span>,
          })),
        },
      ].filter((g) => g.hits.length)
    : []

  return (
    <>
      <PageHeader eyebrow="Search">
        <PageTitle>{q ? `“${q}”` : "Search"}</PageTitle>
      </PageHeader>
      <form action="/search" role="search" className="relative max-w-xl">
        <SearchIcon className="pointer-events-none absolute top-3 left-3.5 size-5 text-ink-muted" strokeWidth={1.75} aria-hidden="true" />
        <input
          type="search"
          name="q"
          defaultValue={q}
          autoFocus={!q}
          aria-label="Search everything"
          placeholder="Tasks, events, money, notes…"
          className="h-11 w-full rounded-full border border-line bg-surface pr-4 pl-[42px] text-[15px] shadow-card placeholder:text-ink-muted"
        />
      </form>
      {!q ? (
        <div className="rounded-lg bg-surface shadow-card">
          <EmptyState icon={SearchIcon} title="Search everything" text="Find tasks, events, transactions, notes and subscriptions in one place." />
        </div>
      ) : !groups.length ? (
        <div className="rounded-lg bg-surface shadow-card">
          <EmptyState icon={SearchIcon} title={`Nothing found for “${q}”`} text="Try a shorter or different word." />
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
          {groups.map((g) => (
            <section key={g.label} aria-labelledby={`g-${g.label}`} className="rounded-lg bg-surface px-5 pt-4 pb-1 shadow-card">
              <div className="flex items-center justify-between">
                <h2 id={`g-${g.label}`} className="flex items-center gap-2 text-base leading-6 font-bold">
                  <g.icon className="size-[18px] text-brand-ink" strokeWidth={1.75} aria-hidden="true" />
                  {g.label}
                </h2>
                <Link href={g.all} className="text-[13px] font-semibold underline decoration-orange decoration-[3px] underline-offset-4">
                  See all
                </Link>
              </div>
              <ul>
                {g.hits.map((h) => (
                  <li key={h.key} className="[&+&]:border-t [&+&]:border-line">
                    <Link href={h.href} className="flex items-center gap-3 py-3">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[15px] leading-[22px] font-semibold">{h.title}</span>
                        {h.meta && <span className="block truncate text-[13px] leading-[18px] font-medium text-ink-muted">{h.meta}</span>}
                      </span>
                      {h.right}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </>
  )
}
