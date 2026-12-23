import { and, asc, desc, eq, gte, isNull } from "drizzle-orm"
import { RepeatIcon, SparklesIcon } from "lucide-react"
import type { Metadata } from "next"
import Link from "next/link"
import { EmptyState } from "@/components/empty-state"
import { PageHeader, PageTitle } from "@/components/shell/page-header"
import { buttonVariants } from "@/components/ui/button"
import { withUser } from "@/db"
import { categories, subscriptionCharges, subscriptions, transactions, wallets } from "@/db/schema"
import { addDays, formatDue, todayIn } from "@/lib/dates"
import { formatIDR, formatIDRCompact } from "@/lib/finance"
import { requireUnlocked } from "@/lib/session"
import { getSettings } from "@/lib/settings"
import { canConfirm, cycleLabel, dueChip, monthlyCost, dueOf, suggestSubscriptions } from "@/lib/subscriptions"
import { FinanceNav, FinanceTabs } from "../parts"
import { NewSubscriptionButton, SubscriptionRow, type SubForm, type SubView } from "./subscriptions-client"
import { Pop } from "@/components/pop"
import { SlidingPill } from "@/components/sliding-pill"

// Every page reads the signed-in user's data on each request, so navigations wait on the server by design.
export const instant = false

export const metadata: Metadata = { title: "Bills & Subscriptions · Lifo" }

const ORDER = { active: 0, paused: 1, cancelled: 2 } as const

const KINDS = [
  ["expense", "Bills"],
  ["income", "Income"],
  ["transfer", "Transfers"],
] as const

export default async function SubscriptionsPage({ searchParams }: PageProps<"/finance/subscriptions">) {
  const { userId } = await requireUnlocked()
  const { timezone } = await getSettings(userId)
  const today = todayIn(timezone)
  const sp = await searchParams
  const kind = KINDS.find(([k]) => k === sp.kind)
  const data = await withUser(userId, async (tx) => ({
    subs: await tx.select().from(subscriptions),
    // SB-10: the last ~4 months of named expenses, to spot repeating charges
    spending: await tx
      .select({
        note: transactions.note,
        amount: transactions.amount,
        occurredOn: transactions.occurredOn,
        walletId: transactions.walletId,
        categoryId: transactions.categoryId,
      })
      .from(transactions)
      .where(and(isNull(transactions.deletedAt), eq(transactions.type, "expense"), gte(transactions.occurredOn, addDays(today, -125)))),
    // SB-07: billing history, newest first (pending ones also decide which bill is open)
    charges: await tx
      .select({
        subscriptionId: subscriptionCharges.subscriptionId,
        dueDate: subscriptionCharges.dueDate,
        amount: subscriptionCharges.amount,
        status: subscriptionCharges.status,
      })
      .from(subscriptionCharges)
      .orderBy(desc(subscriptionCharges.dueDate)),
    wallets: await tx
      .select({ id: wallets.id, name: wallets.name })
      .from(wallets)
      .where(isNull(wallets.archivedAt))
      .orderBy(asc(wallets.position)),
    categories: await tx
      .select({ id: categories.id, name: categories.name, kind: categories.kind, isSystem: categories.isSystem })
      .from(categories)
      .where(isNull(categories.archivedAt))
      .orderBy(asc(categories.name)),
  }))
  const choices = { wallets: data.wallets, categories: data.categories }
  const header = (
    <>
      <PageHeader eyebrow="Finance" tabs={<FinanceTabs />}>
        <PageTitle>Bills & Subscriptions</PageTitle>
      </PageHeader>
      <FinanceNav />
    </>
  )
  if (!data.wallets.length && !data.subs.length)
    return (
      <>
        {header}
        <div className="rounded-lg bg-surface shadow-card">
          <EmptyState
            icon={RepeatIcon}
            tone="peach"
            title="Add an account first"
            text="Subscriptions are paid from one of your accounts."
            action={
              <Link href="/finance" className={buttonVariants({ variant: "soft" })}>
                Go to Finance
              </Link>
            }
          />
        </div>
      </>
    )

  const views: (SubView & { due: string })[] = data.subs
    .map((s) => {
      const history = data.charges.filter((c) => c.subscriptionId === s.id)
      const due = dueOf(s.nextBillingDate, history.filter((c) => c.status === "pending").map((c) => c.dueDate))
      const trial = s.trialEndsOn && s.trialEndsOn >= today ? `free trial until ${formatDue(s.trialEndsOn, null, today)}` : null
      const active = s.status === "active"
      const form: SubForm = {
        kind: s.kind,
        name: s.name,
        amount: s.amount,
        cycleUnit: s.cycleUnit,
        cycleCount: s.cycleCount,
        nextBillingDate: s.nextBillingDate,
        walletId: s.walletId ?? data.wallets[0]?.id ?? "",
        toWalletId: s.toWalletId ?? "",
        categoryId: s.categoryId ?? "",
        reminderDaysBefore: s.reminderDaysBefore,
        tone: s.tone,
        trialEndsOn: s.trialEndsOn ?? "",
      }
      return {
        history: history.slice(0, 24).map(({ dueDate, amount, status }) => ({ dueDate, amount, status })),
        id: s.id,
        name: s.name,
        initial: s.initial ?? s.name[0].toUpperCase(),
        tone: s.tone,
        amount: s.amount,
        status: s.status,
        meta: `${cycleLabel(s.cycleUnit, s.cycleCount)} · ${
          s.status === "paused" ? "paused" : s.status === "cancelled" ? `cancelled ${formatDue(s.endedOn ?? today, null, today)}` : (trial ?? formatDue(due, null, today))
        }`,
        chip: active ? dueChip(due, today) : null,
        confirmDue: active && canConfirm(due, today) ? due : null,
        form,
        due,
      }
    })
    .sort((a, b) => ORDER[a.status] - ORDER[b.status] || a.due.localeCompare(b.due))

  const active = data.subs.filter((s) => s.status === "active" && s.kind === "expense")
  const perMonth = Math.round(active.reduce((sum, s) => sum + monthlyCost(s.amount, s.cycleUnit, s.cycleCount), 0))
  const incomePerMonth = Math.round(
    data.subs.filter((s) => s.status === "active" && s.kind === "income").reduce((sum, s) => sum + monthlyCost(s.amount, s.cycleUnit, s.cycleCount), 0),
  )
  const initial: SubForm = {
    kind: "expense",
    name: "",
    amount: null,
    cycleUnit: "month",
    cycleCount: 1,
    nextBillingDate: today,
    walletId: data.wallets[0]?.id ?? "",
    toWalletId: "",
    categoryId: (data.categories.find((c) => c.isSystem && c.name === "Subscriptions") ?? data.categories.find((c) => c.kind === "expense"))?.id ?? "",
    reminderDaysBefore: 1,
    tone: "brand",
    trialEndsOn: "",
  }

  const shown = kind ? views.filter((v) => v.form.kind === kind[0]) : views

  const suggestions = suggestSubscriptions(data.spending, data.subs.map((s) => s.name), today).slice(0, 3)

  return (
    <>
      {header}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[340px_minmax(0,1fr)] xl:items-start">
        <div className="flex flex-col gap-4">
          <section aria-label="Subscriptions per month" className="rounded-lg bg-inverse p-5 text-on-inverse dark:shadow-card">
            <p className="flex items-center gap-1.5 text-xs leading-4 font-semibold tracking-[.04em] uppercase">
              <RepeatIcon className="size-4" strokeWidth={1.75} aria-hidden="true" />
              Subscriptions per month
            </p>
            <p className="my-2 font-display text-[36px] leading-10 font-light tracking-[-0.04em] tabular-nums"><Pop value={formatIDR(perMonth)} /></p>
            <span className="inline-flex items-center rounded-full bg-on-inverse/12 px-2.5 py-[3px] text-[13px] leading-[18px] font-semibold">
              {active.length} active · ≈ {formatIDRCompact(perMonth * 12)} per year
            </span>
            {incomePerMonth > 0 && <p className="mt-2 text-[13px] leading-[18px] font-semibold tabular-nums">Regular income {formatIDR(incomePerMonth)} per month</p>}
          </section>
          {data.wallets.length > 0 && <NewSubscriptionButton choices={choices} today={today} initial={initial} />}
          {data.wallets.length > 0 && suggestions.length > 0 && (
            <section aria-labelledby="suggest-title" className="rounded-lg bg-surface p-5 shadow-card">
              <h2 id="suggest-title" className="flex items-center gap-1.5 text-base leading-6 font-bold">
                <SparklesIcon className="size-[18px] text-brand-ink" strokeWidth={1.75} aria-hidden="true" />
                Looks like a subscription
              </h2>
              <ul className="mt-2 flex flex-col">
                {suggestions.map((g) => (
                  <li key={`${g.name}:${g.amount}`} className="flex min-h-14 items-center gap-3 border-b border-line py-2 last:border-0">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{g.name}</p>
                      <p className="text-xs leading-4 text-ink-muted tabular-nums">
                        {formatIDR(g.amount)} · {cycleLabel(g.cycleUnit, 1)} · paid {g.times} times
                      </p>
                    </div>
                    <NewSubscriptionButton
                      choices={choices}
                      today={today}
                      label="Add"
                      initial={{
                        ...initial,
                        name: g.name,
                        amount: g.amount,
                        cycleUnit: g.cycleUnit,
                        nextBillingDate: g.nextBillingDate,
                        walletId: data.wallets.some((w) => w.id === g.walletId) ? g.walletId : initial.walletId,
                        categoryId: g.categoryId ?? initial.categoryId,
                      }}
                    />
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
        <section aria-labelledby="subs-title" className="rounded-lg bg-surface px-5 pt-4 pb-1 shadow-card">
          <h2 id="subs-title" className="text-base leading-6 font-bold">
            All recurring
          </h2>
          {views.length > 0 && (
            <nav aria-label="Kind" className="relative isolate mt-3 inline-flex max-w-full gap-1 rounded-full bg-sunken p-1">
              <SlidingPill className="rounded-full bg-surface shadow-card" />
              {([[null, "All"], ...KINDS] as const).map(([k, text]) => (
                <Link
                  key={text}
                  href={k ? `/finance/subscriptions?kind=${k}` : "/finance/subscriptions"}
                  data-tab
                  aria-current={k === (kind?.[0] ?? null) ? "page" : undefined}
                  className="tap relative flex h-9 items-center rounded-full px-3 text-sm font-semibold text-ink-muted transition-colors duration-300 sm:px-4 aria-[current=page]:text-ink"
                >
                  {text}
                </Link>
              ))}
            </nav>
          )}
          {kind && views.length > 0 && shown.length === 0 ? (
            <p className="py-3 text-sm text-ink-muted">No recurring {kind[1].toLowerCase()} yet.</p>
          ) : views.length ? (
            <ul>
              {shown.map(({ due, ...v }) => (
                <SubscriptionRow key={`${v.id}:${due}:${v.status}`} sub={v} choices={choices} today={today} />
              ))}
            </ul>
          ) : (
            <EmptyState icon={RepeatIcon} tone="peach" title="Nothing recurring yet" text="Add Spotify, rent or internet to get reminded before each bill, or your salary and monthly savings." />
          )}
        </section>
      </div>
    </>
  )
}
