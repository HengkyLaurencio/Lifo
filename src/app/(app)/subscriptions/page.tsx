import { and, asc, eq, isNull } from "drizzle-orm"
import { RepeatIcon } from "lucide-react"
import type { Metadata } from "next"
import Link from "next/link"
import { EmptyState } from "@/components/empty-state"
import { PageHeader, PageTitle } from "@/components/shell/page-header"
import { buttonVariants } from "@/components/ui/button"
import { withUser } from "@/db"
import { categories, subscriptionCharges, subscriptions, wallets } from "@/db/schema"
import { formatDue, todayIn } from "@/lib/dates"
import { formatIDR, formatIDRCompact } from "@/lib/finance"
import { requireUnlocked } from "@/lib/session"
import { getSettings } from "@/lib/settings"
import { canConfirm, cycleLabel, dueChip, monthlyCost } from "@/lib/subscriptions"
import { FinanceNav } from "../finance/parts"
import { NewSubscriptionButton, SubscriptionRow, type SubForm, type SubView } from "./subscriptions-client"

export const metadata: Metadata = { title: "Subscriptions · Lifo" }

const ORDER = { active: 0, paused: 1, cancelled: 2 } as const

export default async function SubscriptionsPage() {
  const { userId } = await requireUnlocked()
  const { timezone } = await getSettings(userId)
  const today = todayIn(timezone)
  const data = await withUser(userId, async (tx) => ({
    subs: await tx.select().from(subscriptions),
    pending: await tx
      .select({ subscriptionId: subscriptionCharges.subscriptionId, dueDate: subscriptionCharges.dueDate })
      .from(subscriptionCharges)
      .where(eq(subscriptionCharges.status, "pending")),
    wallets: await tx
      .select({ id: wallets.id, name: wallets.name })
      .from(wallets)
      .where(isNull(wallets.archivedAt))
      .orderBy(asc(wallets.position)),
    categories: await tx
      .select({ id: categories.id, name: categories.name, isSystem: categories.isSystem })
      .from(categories)
      .where(and(eq(categories.kind, "expense"), isNull(categories.archivedAt)))
      .orderBy(asc(categories.name)),
  }))
  const choices = { wallets: data.wallets, categories: data.categories }
  const header = (
    <>
      <PageHeader eyebrow="Finance">
        <PageTitle>Subscriptions</PageTitle>
      </PageHeader>
      <FinanceNav current="/subscriptions" />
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
      // an older pending bill (its transaction was deleted in Finance) comes before the next date
      const older = data.pending.filter((c) => c.subscriptionId === s.id && c.dueDate < s.nextBillingDate).map((c) => c.dueDate).sort()[0]
      const due = older ?? s.nextBillingDate
      const active = s.status === "active"
      const form: SubForm = {
        name: s.name,
        amount: s.amount,
        cycleUnit: s.cycleUnit,
        cycleCount: s.cycleCount,
        nextBillingDate: s.nextBillingDate,
        walletId: s.walletId ?? data.wallets[0]?.id ?? "",
        categoryId: s.categoryId,
        reminderDaysBefore: s.reminderDaysBefore,
        tone: s.tone,
      }
      return {
        id: s.id,
        name: s.name,
        initial: s.initial ?? s.name[0].toUpperCase(),
        tone: s.tone,
        amount: s.amount,
        status: s.status,
        meta: `${cycleLabel(s.cycleUnit, s.cycleCount)} · ${
          s.status === "paused" ? "paused" : s.status === "cancelled" ? `cancelled ${formatDue(s.endedOn ?? today, null, today)}` : formatDue(due, null, today)
        }`,
        chip: active ? dueChip(due, today) : null,
        confirmDue: active && canConfirm(due, today) ? due : null,
        form,
        due,
      }
    })
    .sort((a, b) => ORDER[a.status] - ORDER[b.status] || a.due.localeCompare(b.due))

  const active = data.subs.filter((s) => s.status === "active")
  const perMonth = Math.round(active.reduce((sum, s) => sum + monthlyCost(s.amount, s.cycleUnit, s.cycleCount), 0))
  const initial: SubForm = {
    name: "",
    amount: null,
    cycleUnit: "month",
    cycleCount: 1,
    nextBillingDate: today,
    walletId: data.wallets[0]?.id ?? "",
    categoryId: (data.categories.find((c) => c.isSystem && c.name === "Subscriptions") ?? data.categories[0])?.id ?? "",
    reminderDaysBefore: 1,
    tone: "brand",
  }

  return (
    <>
      {header}
      <div className="grid gap-4 lg:grid-cols-[340px_1fr] lg:items-start">
        <div className="flex flex-col gap-4">
          <section aria-label="Subscriptions per month" className="rounded-lg bg-peach p-5 text-on-peach">
            <p className="flex items-center gap-1.5 text-xs leading-4 font-semibold tracking-[.04em] uppercase">
              <RepeatIcon className="size-4" strokeWidth={1.75} aria-hidden="true" />
              Subscriptions per month
            </p>
            <p className="my-2 font-display text-[36px] leading-10 font-bold tracking-[-0.03em] tabular-nums">{formatIDR(perMonth)}</p>
            <span className="inline-flex items-center rounded-full bg-on-peach/12 px-2.5 py-[3px] text-[13px] leading-[18px] font-semibold">
              {active.length} active · ≈ {formatIDRCompact(perMonth * 12)} per year
            </span>
          </section>
          {data.wallets.length > 0 && <NewSubscriptionButton choices={choices} today={today} initial={initial} />}
        </div>
        <section aria-labelledby="subs-title" className="rounded-lg bg-surface px-5 pt-4 pb-1 shadow-card">
          <h2 id="subs-title" className="text-base leading-6 font-bold">
            All subscriptions
          </h2>
          {views.length ? (
            <ul>
              {views.map(({ due, ...v }) => (
                <SubscriptionRow key={`${v.id}:${due}:${v.status}`} sub={v} choices={choices} today={today} />
              ))}
            </ul>
          ) : (
            <EmptyState icon={RepeatIcon} tone="peach" title="No subscriptions yet" text="Add Spotify, Netflix, rent or internet to get reminded before each bill." />
          )}
        </section>
      </div>
    </>
  )
}
