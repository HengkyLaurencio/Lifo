import { asc, isNull, sql } from "drizzle-orm"
import { PiggyBankIcon } from "lucide-react"
import type { Metadata } from "next"
import { EmptyState } from "@/components/empty-state"
import { PageHeader, PageTitle } from "@/components/shell/page-header"
import { withUser } from "@/db"
import { goals, wallets } from "@/db/schema"
import { todayIn } from "@/lib/dates"
import { requireUnlocked } from "@/lib/session"
import { getSettings } from "@/lib/settings"
import { FirstWallet } from "../finance-client"
import { FinanceNav } from "../parts"
import { GoalRow, NewGoalButton } from "./goals-client"

// Every page reads the signed-in user's data on each request, so navigations wait on the server by design.
export const instant = false

export const metadata: Metadata = { title: "Goals · Lifo" }

// money moved into the goal's account minus money moved out, counting only transactions tagged with the goal
const saved = sql<number>`coalesce((
  select sum(case when t.to_wallet_id = "goals"."wallet_id" then t.amount when t.wallet_id = "goals"."wallet_id" then -t.amount else 0 end)
  from transactions t where t.goal_id = "goals"."id" and t.deleted_at is null
), 0)`.mapWith(Number)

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
        saved,
      })
      .from(goals)
      .orderBy(sql`${goals.archivedAt} is not null`, asc(goals.targetDate), asc(goals.createdAt)),
    wallets: await tx.select({ id: wallets.id, name: wallets.name }).from(wallets).where(isNull(wallets.archivedAt)).orderBy(asc(wallets.position)),
  }))
  const views = data.goals.map(({ archivedAt, ...g }) => ({ ...g, archived: !!archivedAt }))
  return (
    <>
      <PageHeader eyebrow="Finance">
        <PageTitle>Goals</PageTitle>
      </PageHeader>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <FinanceNav current="/finance/goals" />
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
