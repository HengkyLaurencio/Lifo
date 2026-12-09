import { and, asc, eq, isNull, or, sql } from "drizzle-orm"
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react"
import type { Metadata } from "next"
import Link from "next/link"
import { PageHeader, PageTitle } from "@/components/shell/page-header"
import { buttonVariants } from "@/components/ui/button"
import { withUser } from "@/db"
import { budgets, categories } from "@/db/schema"
import { todayIn } from "@/lib/dates"
import { addMonths, budgetProgress, formatIDR, formatMonth, monthOf } from "@/lib/finance"
import { spendingByCategory } from "@/lib/finance-db"
import { requireUnlocked } from "@/lib/session"
import { getSettings } from "@/lib/settings"
import { BudgetRow, CopyBudgetsButton } from "../finance-client"
import { FinanceNav } from "../parts"

// Every page reads the signed-in user's data on each request, so navigations wait on the server by design.
export const instant = false

export const metadata: Metadata = { title: "Budgets · Lifo" }

/** FN-06: a limit per expense category per month, progress from that month's expenses. */
export default async function BudgetsPage({ searchParams }: PageProps<"/finance/budgets">) {
  const { userId } = await requireUnlocked()
  const { timezone } = await getSettings(userId)
  const sp = await searchParams
  const current = monthOf(todayIn(timezone))
  const month = typeof sp.month === "string" && /^\d{4}-\d{2}$/.test(sp.month) ? `${sp.month}-01` : current
  const prev = addMonths(month, -1)
  const data = await withUser(userId, async (tx) => {
    const set = await tx.select().from(budgets).where(eq(budgets.month, month))
    const [p] = await tx.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(budgets).where(eq(budgets.month, prev))
    const cats = await tx
      .select()
      .from(categories)
      .where(
        and(
          eq(categories.kind, "expense"),
          // archived categories stay visible while they still have a budget this month
          or(isNull(categories.archivedAt), sql`${categories.id} in (select category_id from budgets where month = ${month})`),
        ),
      )
      .orderBy(asc(categories.name))
    return { set, prevCount: p.n, cats, spent: await spendingByCategory(tx, month) }
  })
  const rows = data.cats
    .map((c) => ({
      c,
      limit: data.set.find((b) => b.categoryId === c.id)?.amount ?? null,
      spent: data.spent.find((s) => s.categoryId === c.id)?.amount ?? 0,
    }))
    // budgeted first, then the rest by spending
    .sort((a, b) => Number(!!b.limit) - Number(!!a.limit) || b.spent - a.spent)
  const totalLimit = rows.reduce((s, r) => s + (r.limit ?? 0), 0)
  const totalSpent = rows.filter((r) => r.limit).reduce((s, r) => s + r.spent, 0)
  const total = budgetProgress(totalSpent, totalLimit)
  const nav = buttonVariants({ variant: "ghost", size: "icon" })
  const key = (m: string) => m.slice(0, 7)

  return (
    <>
      <PageHeader eyebrow="Finance">
        <PageTitle>Budgets</PageTitle>
      </PageHeader>
      <FinanceNav current="/finance/budgets" />
      <section aria-label={`${formatMonth(month)} budgets`} className="flex flex-col gap-3 rounded-lg bg-surface p-5 shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            <Link href={`/finance/budgets?month=${key(prev)}`} className={nav} aria-label="Previous month">
              <ChevronLeftIcon />
            </Link>
            <h2 className="min-w-36 text-center text-base leading-6 font-bold">{formatMonth(month)}</h2>
            <Link href={`/finance/budgets?month=${key(addMonths(month, 1))}`} className={nav} aria-label="Next month">
              <ChevronRightIcon />
            </Link>
          </div>
          {totalLimit > 0 && (
            <span className={`text-[13px] font-bold tabular-nums ${total.over ? "text-negative" : "text-ink-muted"}`}>
              {formatIDR(totalSpent)} / {formatIDR(totalLimit)}
            </span>
          )}
        </div>
        {data.set.length === 0 && (
          <div className="flex flex-col items-start gap-3 rounded-md bg-brand-soft p-4 text-brand-ink sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm leading-5 font-semibold">Set {formatMonth(month, "long").split(" ")[0]} budget</p>
            {data.prevCount > 0 && <CopyBudgetsButton month={month} from={formatMonth(prev, "long").split(" ")[0]} />}
          </div>
        )}
        <ul>
          {rows.map(({ c, limit, spent }) => (
            <BudgetRow
              key={`${c.id}:${month}:${limit}`}
              categoryId={c.id}
              name={c.name}
              icon={c.icon}
              tone={c.tone}
              spent={spent}
              limit={limit}
              month={month}
              monthLabel={formatMonth(month)}
            />
          ))}
        </ul>
      </section>
    </>
  )
}
