import { CreditCardIcon, LandmarkIcon } from "lucide-react"
import type { Metadata } from "next"
import { PageHeader, PageTitle } from "@/components/shell/page-header"
import { withUser } from "@/db"
import { formatDue, todayIn } from "@/lib/dates"
import { formatIDR, monthOf, netWorth, nextDayOfMonth, statementPeriod } from "@/lib/finance"
import { netWorthTrend, openDebts, statementBalance, walletsWithBalance } from "@/lib/finance-db"
import { requireUnlocked } from "@/lib/session"
import { getSettings } from "@/lib/settings"
import { cn } from "@/lib/utils"
import { FirstWallet, WalletList } from "../wallets"
import { Bars, FinanceNav, FinanceTabs } from "../parts"
import { Pop } from "@/components/pop"

// Every page reads the signed-in user's data on each request, so navigations wait on the server by design.
export const instant = false

export const metadata: Metadata = { title: "Accounts · Lifo" }

/** FN-01/04/18/21: every account, credit cards with their dates, and net worth over a year. */
export default async function AccountsPage() {
  const { userId } = await requireUnlocked()
  const { timezone } = await getSettings(userId)
  const today = todayIn(timezone)
  const data = await withUser(userId, async (tx) => {
    const wallets = await walletsWithBalance(tx)
    const cards = []
    for (const w of wallets) {
      if (w.type !== "credit" || w.archivedAt) continue
      const period = w.statementDay ? statementPeriod(today, w.statementDay) : null
      cards.push({ ...w, statement: period && { ...period, balance: await statementBalance(tx, w.id, period.from, period.to) } })
    }
    return { wallets, cards, debts: await openDebts(tx), trend: await netWorthTrend(tx, monthOf(today), 12, timezone) }
  })
  const header = (
    <>
      <PageHeader eyebrow="Finance" tabs={<FinanceTabs />}>
        <PageTitle>Accounts</PageTitle>
      </PageHeader>
      <FinanceNav />
    </>
  )
  if (!data.wallets.length)
    return (
      <>
        {header}
        <FirstWallet />
      </>
    )
  const { assets, owed, net } = netWorth(data.wallets, data.debts.iOwe)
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
  const stat = "flex flex-col gap-1"
  const label = "text-xs leading-4 font-semibold tracking-[.04em] uppercase"

  return (
    <>
      {header}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_340px] xl:items-start">
        <div className="flex min-w-0 flex-col gap-4">
          <section aria-labelledby="nw-title" className="flex flex-col gap-4 rounded-lg bg-inverse p-5 text-on-inverse dark:shadow-card">
            <p id="nw-title" className="flex items-center gap-1.5 text-xs leading-4 font-semibold tracking-[.04em] text-on-inverse-muted uppercase">
              <LandmarkIcon className="size-4" strokeWidth={1.75} aria-hidden="true" />
              Net worth
            </p>
            <p className="font-display text-[36px] leading-10 font-light tracking-[-0.04em] tabular-nums"><Pop value={formatIDR(net)} /></p>
            <div className="grid grid-cols-2 gap-3">
              <div className={stat}>
                <span className={cn(label, "text-on-inverse-muted")}>You have</span>
                <span className="text-base font-bold tabular-nums">{formatIDR(assets)}</span>
              </div>
              <div className={stat}>
                <span className={cn(label, "text-on-inverse-muted")}>You owe</span>
                <span className="text-base font-bold tabular-nums">{formatIDR(owed)}</span>
              </div>
            </div>
            {data.debts.owedToMe > 0 && (
              <p className="text-[13px] leading-[18px] text-on-inverse-muted tabular-nums">{formatIDR(data.debts.owedToMe)} owed to you isn&apos;t counted</p>
            )}
          </section>
          <section aria-labelledby="trend-title" className="rounded-lg bg-surface p-5 shadow-card">
            <h2 id="trend-title" className="mb-3 text-base leading-6 font-bold">
              Net worth, last 12 months
            </h2>
            <Bars months={data.trend} label="Net worth at the end of each month" />
          </section>
          {data.cards.length > 0 && (
            <section aria-labelledby="cards-title" className="rounded-lg bg-surface px-5 pt-4 pb-1 shadow-card">
              <h2 id="cards-title" className="text-base leading-6 font-bold">
                Credit cards
              </h2>
              <ul>
                {data.cards.map((c) => {
                  const due = c.dueDay ? nextDayOfMonth(today, c.dueDay) : null
                  return (
                    <li key={c.id} className="flex min-h-16 items-center gap-3 border-b border-line py-2 last:border-0">
                      <span aria-hidden="true" className="grid size-10 flex-none place-items-center rounded-md bg-peach-soft text-peach-ink">
                        <CreditCardIcon className="size-5" strokeWidth={1.75} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[15px] leading-[22px] font-semibold">{c.name}</span>
                        <span className="block text-[13px] leading-[18px] text-ink-muted">
                          {c.statementDay ? `Statement on day ${c.statementDay}` : "No statement day"}
                          {due ? ` · pay by ${formatDue(due, null, today)}` : ""}
                        </span>
                        {c.statement && (
                          <span className="block text-[13px] leading-[18px] text-ink-muted tabular-nums">
                            Statement balance {formatIDR(c.statement.balance)} ({formatDue(c.statement.from, null, today)} – {formatDue(c.statement.to, null, today)})
                          </span>
                        )}
                      </span>
                      <span className="flex flex-col items-end">
                        <span className={cn("text-[15px] font-bold tabular-nums", c.balance < 0 && "text-negative")}>{formatIDR(Math.abs(c.balance))}</span>
                        <span className="text-xs text-ink-muted">{c.balance < 0 ? "owed" : "in credit"}</span>
                      </span>
                    </li>
                  )
                })}
              </ul>
            </section>
          )}
        </div>
        <WalletList wallets={wallets} />
      </div>
    </>
  )
}
