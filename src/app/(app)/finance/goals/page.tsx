import { and, asc, desc, isNotNull, isNull, sql } from "drizzle-orm"
import { PiggyBankIcon } from "lucide-react"
import type { Metadata } from "next"
import { EmptyState } from "@/components/empty-state"
import { PageHeader, PageTitle } from "@/components/shell/page-header"
import { withUser } from "@/db"
import { goals, transactions, wallets } from "@/db/schema"
import { todayIn } from "@/lib/dates"
import { goalSaved } from "@/lib/finance-db"
import { requireUnlocked } from "@/lib/session"
import { getSettings } from "@/lib/settings"
import { FirstWallet } from "../wallets"
import { FinanceNav, FinanceTabs } from "../parts"
import { GoalRow, NewGoalButton } from "./goals-client"

// Every page reads the signed-in user's data on each request, so navigations wait on the server by design.
export const instant = false

export const metadata: Metadata = { title: "Goals · Lifo" }


/** FN-22: savings goals. */
export default async function GoalsPage() {
  const { userId } = await requireUnlocked()
  const { timezone } = await getSettings(userId)
  const today = todayIn(timezone)
  const data = await withUser(userId, async (tx) => ({
    goals: await tx
      .select({
        id: goals.id,
        name: goals.name,
        targetAmount: goals.targetAmount,
        targetDate: goals.targetDate,
        walletId: goals.walletId,
        tone: goals.tone,
        archivedAt: goals.archivedAt,
        saved: goalSaved,
      })
      .from(goals)
      .orderBy(sql`${goals.archivedAt} is not null`, asc(goals.targetDate), asc(goals.createdAt)),
    moves: await tx
      .select({ id: transactions.id, goalId: transactions.goalId, toWalletId: transactions.toWalletId, date: transactions.occurredOn, amount: transactions.amount })
      .from(transactions)
      .where(and(isNotNull(transactions.goalId), isNull(transactions.deletedAt)))
      .orderBy(desc(transactions.occurredOn), desc(transactions.createdAt)),
    wallets: await tx.select({ id: wallets.id, name: wallets.name }).from(wallets).where(isNull(wallets.archivedAt)).orderBy(asc(wallets.position)),
  }))
  const views = data.goals.map(({ archivedAt, ...g }) => ({
    ...g,
    archived: !!archivedAt,
    history: data.moves
      .filter((m) => m.goalId === g.id)
      .slice(0, 24)
      .map((m) => ({ id: m.id, date: m.date, amount: m.toWalletId === g.walletId ? m.amount : -m.amount })),
  }))
  return (
    <>
      <PageHeader eyebrow="Finance" tabs={<FinanceTabs />}>
        <PageTitle>Goals</PageTitle>
      </PageHeader>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <FinanceNav />
        {data.wallets.length > 0 && <NewGoalButton wallets={data.wallets} />}
      </div>
      {!data.wallets.length ? (
        <FirstWallet />
      ) : (
        <section aria-label="Goals" className="rounded-lg bg-surface px-5 py-1 shadow-card">
          {views.length ? (
            <ul>
              {views.map((g) => (
                <GoalRow key={g.id} goal={g} wallets={data.wallets} today={today} />
              ))}
            </ul>
          ) : (
            <EmptyState
              icon={PiggyBankIcon}
              title="No goals yet"
              text="Save toward something: an emergency fund, a trip, a laptop. Moving money into the goal's account counts toward it."
            />
          )}
        </section>
      )}
    </>
  )
}
