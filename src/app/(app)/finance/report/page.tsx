import { ChevronLeftIcon, ChevronRightIcon, DownloadIcon } from "lucide-react"
import type { Metadata } from "next"
import Link from "next/link"
import { PageHeader, PageTitle } from "@/components/shell/page-header"
import { buttonVariants } from "@/components/ui/button"
import { withUser } from "@/db"
import { addDays, todayIn, weekday } from "@/lib/dates"
import { addMonths, formatIDR, formatMonth, monthEnd, monthOf } from "@/lib/finance"
import { periodTotals, spendingBetween, spendingBy } from "@/lib/finance-db"
import { requireUnlocked } from "@/lib/session"
import { getSettings } from "@/lib/settings"
import { cn } from "@/lib/utils"
import { FinanceNav, FinanceTabs } from "../parts"
import { SlidingPill } from "@/components/sliding-pill"

// Every page reads the signed-in user's data on each request, so navigations wait on the server by design.
export const instant = false

export const metadata: Metadata = { title: "Report · Lifo" }

const PERIODS = [
  ["week", "Week"],
  ["month", "Month"],
  ["year", "Year"],
  ["custom", "Custom"],
] as const
type Period = (typeof PERIODS)[number][0]
const isDate = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v))
const short = (d: string) => new Date(d + "T00:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })

/** FN-10/20: income, spending, difference and biggest categories, payees and accounts for a week, month, year or custom range. */
export default async function ReportPage({ searchParams }: PageProps<"/finance/report">) {
  const { userId } = await requireUnlocked()
  const { timezone, weekStart } = await getSettings(userId)
  const sp = await searchParams
  const today = todayIn(timezone)
  const period: Period = PERIODS.find(([p]) => p === sp.period)?.[0] ?? "month"
  const month = typeof sp.month === "string" && /^\d{4}-\d{2}$/.test(sp.month) ? `${sp.month}-01` : monthOf(today)
  const key = (m: string) => m.slice(0, 7)
  // [from, to, title, previous link, next link]
  let from: string, to: string, title: string, prev: string | null, next: string | null
  if (period === "week") {
    const base = isDate(sp.start) ? sp.start : today
    from = addDays(base, -((weekday(base) - (weekStart % 7) + 7) % 7))
    to = addDays(from, 6)
    title = `${short(from)} – ${short(to)}`
    prev = `?period=week&start=${addDays(from, -7)}`
    next = `?period=week&start=${addDays(from, 7)}`
  } else if (period === "year") {
    const year = typeof sp.year === "string" && /^\d{4}$/.test(sp.year) ? Number(sp.year) : Number(today.slice(0, 4))
    from = `${year}-01-01`
    to = `${year}-12-31`
    title = String(year)
    prev = `?period=year&year=${year - 1}`
    next = `?period=year&year=${year + 1}`
  } else if (period === "custom") {
    from = isDate(sp.from) ? sp.from : monthOf(today)
    to = isDate(sp.to) && sp.to >= from ? sp.to : today
    title = `${short(from)} – ${short(to)}`
    prev = next = null
  } else {
    from = month
    to = monthEnd(month)
    title = formatMonth(month)
    prev = `?month=${key(addMonths(month, -1))}`
    next = `?month=${key(addMonths(month, 1))}`
  }
  const data = await withUser(userId, async (tx) => ({
    totals: await periodTotals(tx, from, to),
    // the same query as the Overview charts, so the numbers match
    byCategory: (await spendingBetween(tx, from, to)).sort((a, b) => b.amount - a.amount),
    byPayee: await spendingBy(tx, "payee", from, to),
    byAccount: await spendingBy(tx, "account", from, to),
  }))
  const { income, spending } = data.totals
  const diff = income - spending
  const nav = buttonVariants({ variant: "ghost", size: "icon" })
  const stat = "flex flex-col gap-1 rounded-lg bg-surface p-5 shadow-card"
  const dateField = "h-11 rounded-sm border border-line-strong bg-surface px-3 text-[15px] text-ink"
  const label = "text-xs leading-4 font-semibold tracking-[.04em] text-ink-muted uppercase"
  const value = "font-display text-[24px] leading-8 font-light tracking-[-0.02em] tabular-nums"

  return (
    <>
      <PageHeader eyebrow="Finance" tabs={<FinanceTabs />}>
        <PageTitle>Report</PageTitle>
      </PageHeader>
      <FinanceNav />
      <nav aria-label="Period" className="relative isolate inline-flex max-w-full gap-1 self-start rounded-full bg-sunken p-1">
        <SlidingPill className="rounded-full bg-surface shadow-card" />
        {PERIODS.map(([p, text]) => (
          <Link
            key={p}
            href={`/finance/report?period=${p}`}
            data-tab
            aria-current={p === period ? "page" : undefined}
            className="tap relative flex h-9 items-center rounded-full px-3 text-sm font-semibold text-ink-muted sm:px-4 transition-colors duration-300 aria-[current=page]:text-ink"
          >
            {text}
          </Link>
        ))}
      </nav>
      <div className="flex flex-wrap items-center justify-between gap-2">
        {period === "custom" ? (
          <form action="/finance/report" className="flex flex-wrap items-center gap-2">
            <input type="hidden" name="period" value="custom" />
            <input type="date" name="from" defaultValue={from} aria-label="From date" className={dateField} />
            <input type="date" name="to" defaultValue={to} aria-label="To date" className={dateField} />
            <button type="submit" className={buttonVariants()}>
              Show
            </button>
          </form>
        ) : (
          <div className="flex items-center gap-1">
            <Link href={`/finance/report${prev}`} className={nav} aria-label="Previous period">
              <ChevronLeftIcon />
            </Link>
            <h2 className="min-w-36 text-center text-base leading-6 font-bold">{title}</h2>
            <Link href={`/finance/report${next}`} className={nav} aria-label="Next period">
              <ChevronRightIcon />
            </Link>
          </div>
        )}
        {period === "month" && (
          <a href={`/api/finance/report?month=${key(month)}`} download className={buttonVariants({ variant: "soft" })}>
            <DownloadIcon /> Export CSV
          </a>
        )}
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <section className={stat}>
          <h3 className={label}>Income</h3>
          <p className={cn(value, "text-positive")}>{formatIDR(income)}</p>
        </section>
        <section className={stat}>
          <h3 className={label}>Spending</h3>
          <p className={value}>{formatIDR(spending)}</p>
        </section>
        <section className={stat}>
          <h3 className={label}>Difference</h3>
          <p className={cn(value, diff < 0 && "text-negative")}>
            {diff < 0 ? "−" : diff > 0 ? "+" : ""}
            {formatIDR(Math.abs(diff))}
          </p>
        </section>
      </div>
      <section aria-labelledby="cats-title" className="flex flex-col gap-3 rounded-lg bg-surface p-5 shadow-card">
        <h2 id="cats-title" className="text-base leading-6 font-bold">
          Biggest categories
        </h2>
        {data.byCategory.length === 0 ? (
          <p className="text-sm text-ink-muted">No spending in this period.</p>
        ) : (
          <ol className="flex flex-col gap-3">
            {data.byCategory.map((c) => {
              const pct = spending ? Math.round((c.amount / spending) * 100) : 0
              return (
                <li key={c.categoryId} className="flex flex-col gap-1.5">
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="truncate font-semibold">{c.name}</span>
                    <span className="font-bold whitespace-nowrap tabular-nums">
                      {formatIDR(c.amount)} <span className="font-medium text-ink-muted">· {pct}%</span>
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-sunken" aria-hidden="true">
                    <div className="h-1.5 rounded-full transition-[width] duration-500 ease-out bg-orange" style={{ width: `${pct}%` }} />
                  </div>
                </li>
              )
            })}
          </ol>
        )}
      </section>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Ranking title="Top payees" rows={data.byPayee} empty="Add who you paid to see them here." />
        <Ranking title="Spending by account" rows={data.byAccount} empty="No spending in this period." />
      </div>
    </>
  )
}

function Ranking({ title, rows, empty }: { title: string; rows: { name: string; amount: number }[]; empty: string }) {
  return (
    <section aria-label={title} className="flex flex-col gap-2 rounded-lg bg-surface p-5 shadow-card">
      <h2 className="text-base leading-6 font-bold">{title}</h2>
      {rows.length ? (
        <ol className="flex flex-col">
          {rows.map((r) => (
            <li key={r.name} className="flex min-h-11 items-center justify-between gap-3 border-b border-line text-sm last:border-0">
              <span className="truncate font-semibold">{r.name}</span>
              <span className="font-bold whitespace-nowrap tabular-nums">{formatIDR(r.amount)}</span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-sm text-ink-muted">{empty}</p>
      )}
    </section>
  )
}
