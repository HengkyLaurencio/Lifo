import { and, asc, eq, gte, ilike, lte, or, type SQL } from "drizzle-orm"
import { ChevronLeftIcon, ChevronRightIcon, ReceiptIcon } from "lucide-react"
import type { Metadata } from "next"
import Link from "next/link"
import { EmptyState } from "@/components/empty-state"
import { PageHeader, PageTitle } from "@/components/shell/page-header"
import { Button, buttonVariants } from "@/components/ui/button"
import { withUser } from "@/db"
import { categories, payees, transactions, wallets } from "@/db/schema"
import { addDays, todayIn, weekday } from "@/lib/dates"
import { addMonths, formatIDRCompact, formatMonth, monthEnd, monthOf } from "@/lib/finance"
import { dailyTotals, formOptions, transactionRows } from "@/lib/finance-db"
import { cn } from "@/lib/utils"
import { requireUnlocked } from "@/lib/session"
import { getSettings } from "@/lib/settings"
import { NewTransactionButton, type TxView } from "../finance-client"
import { TransactionList } from "./transaction-list"
import { ImportStatementButton } from "../import-statement"
import { FinanceNav } from "../parts"

// Every page reads the signed-in user's data on each request, so navigations wait on the server by design.
export const instant = false

export const metadata: Metadata = { title: "Transactions · Lifo" }

const LIMIT = 300
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "")
const uuid = (v: unknown) => (/^[0-9a-f-]{36}$/i.test(str(v)) ? str(v) : "")
const date = (v: unknown) => (/^\d{4}-\d{2}-\d{2}$/.test(str(v)) && !Number.isNaN(Date.parse(str(v))) ? str(v) : "")
const field =
  "h-11 w-full rounded-sm border border-line-strong bg-surface px-3 text-[15px] text-ink focus:border-ring focus:outline-2 focus:outline-offset-1 focus:outline-ring"

/** FN-05: history grouped by date, filtered by account, category, type, date range and text. */
export default async function TransactionsPage({ searchParams }: PageProps<"/finance/transactions">) {
  const { userId } = await requireUnlocked()
  const { timezone, weekStart } = await getSettings(userId)
  const sp = await searchParams
  const today = todayIn(timezone)
  const f = {
    q: str(sp.q).slice(0, 100),
    wallet: uuid(sp.wallet),
    category: uuid(sp.category),
    type: (["expense", "income", "transfer"] as const).find((t) => t === sp.type),
    from: date(sp.from),
    to: date(sp.to),
  }
  const calendar = sp.view === "calendar"
  const month = typeof sp.month === "string" && /^\d{4}-\d{2}$/.test(sp.month) ? `${sp.month}-01` : monthOf(today)
  const like = `%${f.q.replace(/[\\%_]/g, (c) => "\\" + c)}%`
  const where: SQL | undefined = and(
    f.wallet ? or(eq(transactions.walletId, f.wallet), eq(transactions.toWalletId, f.wallet)) : undefined,
    f.category ? eq(transactions.categoryId, f.category) : undefined,
    f.type ? eq(transactions.type, f.type) : undefined,
    f.from ? gte(transactions.occurredOn, f.from) : undefined,
    f.to ? lte(transactions.occurredOn, f.to) : undefined,
    f.q ? or(ilike(transactions.note, like), ilike(categories.name, like), ilike(payees.name, like)) : undefined,
  )
  const data = await withUser(userId, async (tx) => ({
    rows: calendar ? [] : await transactionRows(tx, where, LIMIT),
    days: calendar ? await dailyTotals(tx, month) : {},
    options: await formOptions(tx),
    allWallets: await tx.select({ id: wallets.id, name: wallets.name }).from(wallets).orderBy(asc(wallets.position)),
    allCategories: await tx
      .select({ id: categories.id, name: categories.name, kind: categories.kind })
      .from(categories)
      .orderBy(asc(categories.kind), asc(categories.name)),
  }))
  const groups = data.rows.reduce<[string, TxView[]][]>((g, t) => {
    if (g.at(-1)?.[0] === t.occurredOn) g.at(-1)![1].push(t)
    else g.push([t.occurredOn, [t]])
    return g
  }, [])
  const filtered = Object.values(f).some(Boolean)

  return (
    <>
      <PageHeader eyebrow="Finance">
        <PageTitle>Transactions</PageTitle>
      </PageHeader>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <FinanceNav current="/finance/transactions" />
        {data.options.wallets.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <ImportStatementButton options={data.options} />
            <NewTransactionButton options={data.options} today={today} />
          </div>
        )}
      </div>
      <nav aria-label="View" className="inline-flex gap-1 self-start rounded-full bg-sunken p-1">
        {(
          [
            ["/finance/transactions", "List", !calendar],
            ["/finance/transactions?view=calendar", "Calendar", calendar],
          ] as const
        ).map(([href, text, on]) => (
          <Link
            key={href}
            href={href}
            aria-current={on ? "page" : undefined}
            className="flex h-9 items-center rounded-full px-4 text-sm font-semibold text-ink-muted aria-[current=page]:bg-surface aria-[current=page]:text-ink aria-[current=page]:shadow-card"
          >
            {text}
          </Link>
        ))}
      </nav>
      {calendar ? (
        <MonthCalendar month={month} today={today} weekStart={weekStart} days={data.days} />
      ) : (
      <>
      <form
        action="/finance/transactions"
        aria-label="Filter transactions"
        className="grid grid-cols-2 gap-3 rounded-lg bg-surface p-4 shadow-card md:grid-cols-3 xl:grid-cols-[2fr_1fr_1fr_1fr_1fr_1fr_auto]"
      >
        <label className="col-span-2 md:col-span-3 xl:col-span-1">
          <span className="sr-only">Search notes and categories</span>
          <input type="search" name="q" defaultValue={f.q} placeholder="Search notes, payees and categories" className={field} />
        </label>
        <label>
          <span className="sr-only">Account</span>
          <select name="wallet" defaultValue={f.wallet} className={field}>
            <option value="">All accounts</option>
            {data.allWallets.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="sr-only">Category</span>
          <select name="category" defaultValue={f.category} className={field}>
            <option value="">All categories</option>
            {data.allCategories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.kind})
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="sr-only">Type</span>
          <select name="type" defaultValue={f.type ?? ""} className={field}>
            <option value="">All types</option>
            <option value="expense">Expense</option>
            <option value="income">Income</option>
            <option value="transfer">Transfer</option>
          </select>
        </label>
        <label>
          <span className="sr-only">From date</span>
          <input type="date" name="from" defaultValue={f.from} aria-label="From date" className={field} />
        </label>
        <label>
          <span className="sr-only">To date</span>
          <input type="date" name="to" defaultValue={f.to} aria-label="To date" className={field} />
        </label>
        <div className="col-span-2 flex gap-2 md:col-span-3 xl:col-span-1">
          <Button type="submit" className="flex-1 xl:flex-none">
            Apply
          </Button>
          {filtered && (
            <Link href="/finance/transactions" className={buttonVariants({ variant: "ghost" })}>
              Clear
            </Link>
          )}
        </div>
      </form>
      {groups.length === 0 ? (
        <div className="rounded-lg bg-surface shadow-card">
          <EmptyState
            icon={ReceiptIcon}
            title={filtered ? "No matching transactions" : "No transactions yet"}
            text={filtered ? "Try another filter or clear them." : "Log what you spend and earn to see it here."}
          />
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <TransactionList groups={groups} options={data.options} today={today} />
          {data.rows.length === LIMIT && (
            // shortcut: shows the newest 300 only; add paging when someone needs older history without filters
            <p className="text-center text-[13px] text-ink-muted">Showing the latest {LIMIT}. Narrow the dates to see older ones.</p>
          )}
        </div>
      )}
      </>
      )}
    </>
  )
}

/** FN-19: a month grid with each day's spending (and income); a day opens its transactions. */
function MonthCalendar({ month, today, weekStart, days }: { month: string; today: string; weekStart: number; days: Record<string, { income: number; spending: number }> }) {
  const key = (m: string) => m.slice(0, 7)
  const lead = (weekday(month) - (weekStart % 7) + 7) % 7 // weekStart: 1 = Monday … 7 = Sunday
  const start = addDays(month, -lead)
  const end = monthEnd(month)
  const cells: string[] = []
  for (let d = start; d <= end || cells.length % 7; d = addDays(d, 1)) cells.push(d)
  const nav = buttonVariants({ variant: "ghost", size: "icon" })
  const names = Array.from({ length: 7 }, (_, i) => new Date(Date.UTC(2024, 0, 1 + ((weekStart - 1 + i) % 7))).toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" }))
  const total = Object.values(days).reduce((n, d) => n + d.spending, 0)
  return (
    <section aria-label={`${formatMonth(month)} by day`} className="flex flex-col gap-3 rounded-lg bg-surface p-4 shadow-card">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <Link href={`/finance/transactions?view=calendar&month=${key(addMonths(month, -1))}`} className={nav} aria-label="Previous month">
            <ChevronLeftIcon />
          </Link>
          <h2 className="min-w-36 text-center text-base leading-6 font-bold">{formatMonth(month)}</h2>
          <Link href={`/finance/transactions?view=calendar&month=${key(addMonths(month, 1))}`} className={nav} aria-label="Next month">
            <ChevronRightIcon />
          </Link>
        </div>
        <span className="text-[13px] font-semibold text-ink-muted tabular-nums">Spent {formatIDRCompact(total)}</span>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center">
        {names.map((n) => (
          <span key={n} className="text-xs leading-4 font-semibold text-ink-muted">
            {n}
          </span>
        ))}
        {cells.map((d) => {
          const t = days[d]
          const inMonth = d >= month && d <= end
          return (
            <Link
              key={d}
              href={`/finance/transactions?from=${d}&to=${d}`}
              aria-label={`${d}${t ? `: spent ${formatIDRCompact(t.spending)}, income ${formatIDRCompact(t.income)}` : ""}`}
              className={cn(
                "flex min-h-16 flex-col items-center gap-0.5 rounded-sm p-1 text-[11px] leading-4 hover:bg-sunken",
                !inMonth && "opacity-40",
                d === today && "ring-2 ring-action",
              )}
            >
              <span className="text-sm font-semibold">{Number(d.slice(8))}</span>
              {t?.spending ? <span className="font-semibold tabular-nums">−{formatIDRCompact(t.spending).replace("IDR ", "")}</span> : null}
              {t?.income ? <span className="font-semibold text-positive tabular-nums">+{formatIDRCompact(t.income).replace("IDR ", "")}</span> : null}
            </Link>
          )
        })}
      </div>
    </section>
  )
}
