import { asc, isNull, sql } from "drizzle-orm"
import { HandCoinsIcon } from "lucide-react"
import type { Metadata } from "next"
import { EmptyState } from "@/components/empty-state"
import { PageHeader, PageTitle } from "@/components/shell/page-header"
import { withUser } from "@/db"
import { debts, wallets } from "@/db/schema"
import { todayIn } from "@/lib/dates"
import { formatIDR } from "@/lib/finance"
import { requireUnlocked } from "@/lib/session"
import { getSettings } from "@/lib/settings"
import { FinanceNav, FinanceTabs } from "../parts"
import { DebtRow, type DebtView, NewDebtButton } from "./debts-client"

// Every page reads the signed-in user's data on each request, so navigations wait on the server by design.
export const instant = false

export const metadata: Metadata = { title: "Debts · Lifo" }

const paid = sql<number>`coalesce((select sum(t.amount) from transactions t where t.debt_id = "debts"."id" and t.deleted_at is null), 0)`.mapWith(Number)

/** FN-23: money you owe and money owed to you. */
export default async function DebtsPage() {
  const { userId } = await requireUnlocked()
  const { timezone } = await getSettings(userId)
  const today = todayIn(timezone)
  const data = await withUser(userId, async (tx) => ({
    debts: await tx
      .select({
        id: debts.id,
        direction: debts.direction,
        person: debts.person,
        amount: debts.amount,
        dueDate: debts.dueDate,
        note: debts.note,
        settledAt: debts.settledAt,
        paid,
      })
      .from(debts)
      .orderBy(sql`${debts.settledAt} is not null`, sql`${debts.dueDate} nulls last`, asc(debts.createdAt)),
    wallets: await tx.select({ id: wallets.id, name: wallets.name }).from(wallets).where(isNull(wallets.archivedAt)).orderBy(asc(wallets.position)),
  }))
  const views: DebtView[] = data.debts.map(({ settledAt, ...d }) => ({ ...d, settled: !!settledAt }))
  const open = views.filter((d) => !d.settled)
  const left = (dir: DebtView["direction"]) => open.filter((d) => d.direction === dir).reduce((n, d) => n + Math.max(d.amount - d.paid, 0), 0)
  const sections = [
    ["i_owe", "You owe", left("i_owe")],
    ["owed_to_me", "Owed to you", left("owed_to_me")],
  ] as const
  const settled = views.filter((d) => d.settled)

  return (
    <>
      <PageHeader eyebrow="Finance" tabs={<FinanceTabs />}>
        <PageTitle>Debts</PageTitle>
      </PageHeader>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <FinanceNav />
        <NewDebtButton />
      </div>
      {views.length === 0 ? (
        <div className="rounded-lg bg-surface shadow-card">
          <EmptyState icon={HandCoinsIcon} title="No debts" text="Keep track of money you borrowed or lent, and get reminded when it is due." />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2 xl:items-start">
          {sections.map(([dir, title, total]) => {
            const rows = open.filter((d) => d.direction === dir)
            return (
              <section key={dir} aria-label={title} className="rounded-lg bg-surface px-5 pt-4 pb-1 shadow-card">
                <div className="flex items-baseline justify-between">
                  <h2 className="text-base leading-6 font-bold">{title}</h2>
                  <span className="text-[15px] font-bold tabular-nums">{formatIDR(total)}</span>
                </div>
                {rows.length ? (
                  <ul>
                    {rows.map((d) => (
                      <DebtRow key={d.id} debt={d} wallets={data.wallets} today={today} />
                    ))}
                  </ul>
                ) : (
                  <p className="py-3 text-sm text-ink-muted">Nothing open.</p>
                )}
              </section>
            )
          })}
          {settled.length > 0 && (
            <section aria-label="Settled" className="rounded-lg bg-surface px-5 pt-4 pb-1 shadow-card xl:col-span-2">
              <h2 className="text-base leading-6 font-bold">Settled</h2>
              <ul>
                {settled.map((d) => (
                  <DebtRow key={d.id} debt={d} wallets={data.wallets} today={today} />
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </>
  )
}
