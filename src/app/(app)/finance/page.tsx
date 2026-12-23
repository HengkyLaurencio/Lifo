import { eq, isNull } from "drizzle-orm"
import { WalletIcon } from "lucide-react"
import type { Metadata } from "next"
import Link from "next/link"
import { EmptyState } from "@/components/empty-state"
import { PageHeader, PageTitle } from "@/components/shell/page-header"
import { withUser } from "@/db"
import { budgets, goals, subscriptionCharges, subscriptions } from "@/db/schema"
import { formatDue, todayIn } from "@/lib/dates"
import { budgetProgress, formatIDR, formatIDRCompact, formatMonth, monthOf, netWorth } from "@/lib/finance"
import { formOptions, goalSaved, monthTotals, openDebts, spendingByCategory, spendingByMonth, transactionRows, walletsWithBalance } from "@/lib/finance-db"
import { requireUnlocked } from "@/lib/session"
import { getSettings } from "@/lib/settings"
import { dueSoon } from "@/lib/subscriptions"
import { cn } from "@/lib/utils"
import { NewTransactionButton, TransactionRows } from "./finance-client"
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
    debts: await openDebts(tx),
    recent: await transactionRows(tx, undefined, 8),
    totals: await monthTotals(tx, month),
    budgets: await tx.select({ categoryId: budgets.categoryId, amount: budgets.amount }).from(budgets).where(eq(budgets.month, month)),
    bills: await tx
      .select({ id: subscriptions.id, name: subscriptions.name, kind: subscriptions.kind, status: subscriptions.status, amount: subscriptions.amount, nextBillingDate: subscriptions.nextBillingDate })
      .from(subscriptions)
      .where(eq(subscriptions.status, "active")),
    pending: await tx
      .select({ subscriptionId: subscriptionCharges.subscriptionId, dueDate: subscriptionCharges.dueDate })
      .from(subscriptionCharges)
      .where(eq(subscriptionCharges.status, "pending")),
    goals: await tx.select({ target: goals.targetAmount, saved: goalSaved }).from(goals).where(isNull(goals.archivedAt)),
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
  const { income, spending } = data.totals
  const limit = data.budgets.reduce((n, b) => n + b.amount, 0)
  const budget = budgetProgress(data.byCategory.filter((c) => data.budgets.some((b) => b.categoryId === c.categoryId)).reduce((n, c) => n + c.amount, 0), limit)
  const due = dueSoon(data.bills, data.pending, today)
  const target = data.goals.reduce((n, g) => n + g.target, 0)
  const saved = data.goals.reduce((n, g) => n + Math.min(Math.max(g.saved, 0), g.target), 0) // money past one target doesn't fill another
  const active = data.wallets.filter((w) => !w.archivedAt).length
  const archived = data.wallets.length - active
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
              {archived > 0 && ` and ${archived} archived`}
            </p>
          </section>
          <section aria-label="Summary" className="grid grid-cols-2 gap-4 lg:grid-cols-3">
            <SummaryCard
              href="/finance/report"
              className="col-span-2"
              label="This month"
              value={
                <>
                  <span className={income ? "text-positive" : undefined}>+{formatIDRCompact(income)}</span> in · −{formatIDRCompact(spending)} out
                </>
              }
              meta={income >= spending ? `${formatIDRCompact(income - spending)} left over` : `${formatIDRCompact(spending - income)} more out than in`}
            />
            <SummaryCard href="/finance/accounts" label="Net worth" value={formatIDRCompact(netWorth(data.wallets, data.debts.iOwe).net)} meta="Accounts minus debts" />
            <SummaryCard
              href="/finance/budgets"
              label="Budgets"
              value={limit ? <span className={budget.over ? "text-negative" : undefined}>{budget.pct}% used</span> : "Not set"}
              meta={!limit ? "Set a monthly limit" : budget.over ? `${formatIDRCompact(-budget.left)} over` : `${formatIDRCompact(budget.left)} left`}
            />
            <SummaryCard
              href="/finance/subscriptions"
              label="Bills due"
              value={due.length ? formatIDRCompact(due.reduce((n, b) => n + b.amount, 0)) : "None"}
              meta={due.length ? `${due[0].name} · ${formatDue(due[0].due, null, today)}${due.length > 1 ? ` · +${due.length - 1} more` : ""}` : "In the next 7 days"}
            />
            <SummaryCard
              href="/finance/goals"
              label="Goals"
              value={target ? `${Math.round((saved / target) * 100)}% saved` : "None yet"}
              meta={target ? `${formatIDRCompact(saved)} of ${formatIDRCompact(target)}` : "Save toward something"}
            />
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
              <TransactionRows rows={data.recent} options={data.options} today={today} />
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

/** One figure of a section, linking to it. */
function SummaryCard({ href, label, value, meta, className }: { href: string; label: string; value: React.ReactNode; meta: string; className?: string }) {
  return (
    <Link href={href} className={cn("flex min-w-0 flex-col gap-1 rounded-lg bg-surface p-4 shadow-card", className)}>
      <span className="text-xs leading-4 font-semibold tracking-[.04em] text-ink-muted uppercase">{label}</span>
      <span className="text-base leading-6 font-bold tabular-nums">{value}</span>
      <span className="truncate text-[13px] leading-[18px] text-ink-muted tabular-nums">{meta}</span>
    </Link>
  )
}
