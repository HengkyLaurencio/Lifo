import { ChevronLeftIcon, ChevronRightIcon, DownloadIcon } from "lucide-react"
import type { Metadata } from "next"
import Link from "next/link"
import { PageHeader, PageTitle } from "@/components/shell/page-header"
import { buttonVariants } from "@/components/ui/button"
import { withUser } from "@/db"
import { todayIn } from "@/lib/dates"
import { addMonths, formatIDR, formatMonth, monthOf } from "@/lib/finance"
import { monthTotals, spendingByCategory } from "@/lib/finance-db"
import { requireUnlocked } from "@/lib/session"
import { getSettings } from "@/lib/settings"
import { cn } from "@/lib/utils"
import { FinanceNav } from "../parts"

// Every page reads the signed-in user's data on each request, so navigations wait on the server by design.
export const instant = false

export const metadata: Metadata = { title: "Report · Lifo" }

/** FN-10: one month's income, spending, difference and biggest categories; CSV of its transactions. */
export default async function ReportPage({ searchParams }: PageProps<"/finance/report">) {
  const { userId } = await requireUnlocked()
  const { timezone } = await getSettings(userId)
  const sp = await searchParams
  const current = monthOf(todayIn(timezone))
  const month = typeof sp.month === "string" && /^\d{4}-\d{2}$/.test(sp.month) ? `${sp.month}-01` : current
  const key = (m: string) => m.slice(0, 7)
  const data = await withUser(userId, async (tx) => ({
    totals: await monthTotals(tx, month),
    // the same query as the Overview charts, so the numbers match
    byCategory: (await spendingByCategory(tx, month)).sort((a, b) => b.amount - a.amount),
  }))
  const { income, spending } = data.totals
  const diff = income - spending
  const nav = buttonVariants({ variant: "ghost", size: "icon" })
  const stat = "flex flex-col gap-1 rounded-lg bg-surface p-5 shadow-card"
  const label = "text-xs leading-4 font-semibold tracking-[.04em] text-ink-muted uppercase"
  const value = "font-display text-[24px] leading-8 font-bold tracking-[-0.02em] tabular-nums"

  return (
    <>
      <PageHeader eyebrow="Finance">
        <PageTitle>Report</PageTitle>
      </PageHeader>
      <FinanceNav current="/finance/report" />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <Link href={`/finance/report?month=${key(addMonths(month, -1))}`} className={nav} aria-label="Previous month">
            <ChevronLeftIcon />
          </Link>
          <h2 className="min-w-36 text-center text-base leading-6 font-bold">{formatMonth(month)}</h2>
          <Link href={`/finance/report?month=${key(addMonths(month, 1))}`} className={nav} aria-label="Next month">
            <ChevronRightIcon />
          </Link>
        </div>
        <a href={`/api/finance/report?month=${key(month)}`} download className={buttonVariants({ variant: "soft" })}>
          <DownloadIcon /> Export CSV
        </a>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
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
          <p className="text-sm text-ink-muted">No spending this month.</p>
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
                    <div className="h-2 rounded-full bg-action" style={{ width: `${pct}%` }} />
                  </div>
                </li>
              )
            })}
          </ol>
        )}
      </section>
    </>
  )
}
