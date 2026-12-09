import { and, asc, eq, gte, ilike, lte, or, type SQL } from "drizzle-orm"
import { ReceiptIcon } from "lucide-react"
import type { Metadata } from "next"
import Link from "next/link"
import { EmptyState } from "@/components/empty-state"
import { PageHeader, PageTitle } from "@/components/shell/page-header"
import { Button, buttonVariants } from "@/components/ui/button"
import { withUser } from "@/db"
import { categories, transactions, wallets } from "@/db/schema"
import { formatDue, todayIn } from "@/lib/dates"
import { formOptions, transactionRows } from "@/lib/finance-db"
import { requireUnlocked } from "@/lib/session"
import { getSettings } from "@/lib/settings"
import { NewTransactionButton, TransactionRow, type TxView } from "../finance-client"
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
  const { timezone } = await getSettings(userId)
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
  const like = `%${f.q.replace(/[\\%_]/g, (c) => "\\" + c)}%`
  const where: SQL | undefined = and(
    f.wallet ? or(eq(transactions.walletId, f.wallet), eq(transactions.toWalletId, f.wallet)) : undefined,
    f.category ? eq(transactions.categoryId, f.category) : undefined,
    f.type ? eq(transactions.type, f.type) : undefined,
    f.from ? gte(transactions.occurredOn, f.from) : undefined,
    f.to ? lte(transactions.occurredOn, f.to) : undefined,
    f.q ? or(ilike(transactions.note, like), ilike(categories.name, like)) : undefined,
  )
  const data = await withUser(userId, async (tx) => ({
    rows: await transactionRows(tx, where, LIMIT),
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
          <div className="flex items-center gap-2">
            <ImportStatementButton options={data.options} />
            <NewTransactionButton options={data.options} today={today} />
          </div>
        )}
      </div>
      <form
        action="/finance/transactions"
        aria-label="Filter transactions"
        className="grid grid-cols-2 gap-3 rounded-lg bg-surface p-4 shadow-card md:grid-cols-3 xl:grid-cols-[2fr_1fr_1fr_1fr_1fr_1fr_auto]"
      >
        <label className="col-span-2 md:col-span-3 xl:col-span-1">
          <span className="sr-only">Search notes and categories</span>
          <input type="search" name="q" defaultValue={f.q} placeholder="Search notes and categories" className={field} />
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
          {groups.map(([day, rows]) => (
            <section key={day} aria-label={formatDue(day, null, today)} className="rounded-lg bg-surface px-5 pt-3 pb-1 shadow-card">
              <h2 className="text-xs leading-4 font-semibold tracking-[.04em] text-ink-muted uppercase">{formatDue(day, null, today)}</h2>
              <ul>
                {rows.map((t) => (
                  <TransactionRow key={t.id} tx={t} options={data.options} today={today} />
                ))}
              </ul>
            </section>
          ))}
          {data.rows.length === LIMIT && (
            // shortcut: shows the newest 300 only; add paging when someone needs older history without filters
            <p className="text-center text-[13px] text-ink-muted">Showing the latest {LIMIT}. Narrow the dates to see older ones.</p>
          )}
        </div>
      )}
    </>
  )
}
