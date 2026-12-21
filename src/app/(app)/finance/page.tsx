import { WalletIcon } from "lucide-react"
import type { Metadata } from "next"
import Link from "next/link"
import { EmptyState } from "@/components/empty-state"
import { PageHeader, PageTitle } from "@/components/shell/page-header"
import { withUser } from "@/db"
import { todayIn } from "@/lib/dates"
import { formatIDR, formatMonth, monthOf } from "@/lib/finance"
import { formOptions, spendingByCategory, spendingByMonth, transactionRows, walletsWithBalance } from "@/lib/finance-db"
import { requireUnlocked } from "@/lib/session"
import { getSettings } from "@/lib/settings"
import { NewTransactionButton, TransactionRow } from "./finance-client"
import { FirstWallet, WalletList } from "./wallets"
import { Bars, Donut, FinanceNav, FinanceTabs } from "./parts"
import { Pop } from "@/components/pop"

// Every page reads the signed-in user's data on each request, so navigations wait on the server by design.
export const instant = false

export const metadata: Metadata = { title: "Finance · Lifo" }

export default async function FinancePage({ searchParams }: PageProps<"/finance">) {
  const { userId } = await requireUnlocked()
  const { timezone } = await getSettings(userId)
  const sp = await searchParams
  const today = todayIn(timezone)
  const month = monthOf(today)
  const data = await withUser(userId, async (tx) => ({
    wallets: await walletsWithBalance(tx),
    options: await formOptions(tx),
    byCategory: await spendingByCategory(tx, month),
    byMonth: await spendingByMonth(tx, month, 6),
    recent: await transactionRows(tx, undefined, 8),
  }))
  const header = (
    <PageHeader eyebrow="Finance" tabs={<FinanceTabs />}>
      <PageTitle>Finance</PageTitle>
    </PageHeader>
  )
  if (!data.wallets.length)
    return (
      <>
        {header}
        <FirstWallet />
      </>
    )

  const total = data.wallets.reduce((s, w) => s + w.balance, 0)
  const active = data.wallets.filter((w) => !w.archivedAt).length
  const wallets = data.wallets.map((w) => ({
    id: w.id,
    name: w.name,
    type: w.type,
    openingBalance: w.openingBalance,
    balance: w.balance,
    archived: !!w.archivedAt,
    statementDay: w.statementDay,
    dueDay: w.dueDay,
  }))

  return (
    <>
      {header}
      <FinanceNav />
      {/* /finance?new=1 (QuickAdd's offline fallback) opens the form from this cached page; the visible button is in FinanceNav */}
      {sp.new === "1" && (
        <span className="hidden">
          <NewTransactionButton options={data.options} today={today} autoOpen />
        </span>
      )}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_340px] xl:items-start">
        <div className="flex min-w-0 flex-col gap-4">
          <section aria-label="Total balance" className="rounded-lg bg-inverse p-5 text-on-inverse dark:shadow-card">
            <p className="flex items-center gap-1.5 text-xs leading-4 font-semibold tracking-[.04em] text-on-inverse-muted uppercase">
              <WalletIcon className="size-4" strokeWidth={1.75} aria-hidden="true" />
              Total balance
            </p>
            <p className="my-2 font-display text-[36px] leading-10 font-light tracking-[-0.04em] tabular-nums">
              <Pop value={formatIDR(total)} />
            </p>
            <p className="text-[13px] leading-[18px] text-on-inverse-muted">
              Across {active} {active === 1 ? "account" : "accounts"}
            </p>
          </section>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <section aria-labelledby="donut-title" className="rounded-lg bg-surface p-5 shadow-card">
              <h2 id="donut-title" className="mb-3 text-base leading-6 font-bold">
                {formatMonth(month, "short")} spending
              </h2>
              <Donut rows={data.byCategory} label={`${formatMonth(month)} spending by category`} />
            </section>
            <section aria-labelledby="bars-title" className="rounded-lg bg-surface p-5 shadow-card">
              <h2 id="bars-title" className="mb-3 text-base leading-6 font-bold">
                6-month spending
              </h2>
              <Bars months={data.byMonth} />
            </section>
          </div>
          <section aria-labelledby="recent-title" className="rounded-lg bg-surface px-5 pt-4 pb-2 shadow-card">
            <div className="flex items-center justify-between">
              <h2 id="recent-title" className="text-base leading-6 font-bold">
                Recent transactions
              </h2>
              <Link
                href="/finance/transactions"
                className="text-[13px] font-semibold underline decoration-orange decoration-[3px] underline-offset-4"
              >
                See all
              </Link>
            </div>
            {data.recent.length ? (
              <ul>
                {data.recent.map((t) => (
                  <TransactionRow key={t.id} tx={t} options={data.options} today={today} />
                ))}
              </ul>
            ) : (
              <EmptyState icon={WalletIcon} title="No transactions yet" text="Log what you spend and earn to see where your money goes." />
            )}
          </section>
        </div>
        <WalletList wallets={wallets} />
      </div>
    </>
  )
}
