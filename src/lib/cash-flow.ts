// FN-27/29: what is already planned with the money in the accounts. Both features read the same upcoming().
import { addDays } from "./dates"
import { monthEnd, monthOf, nextDayOfMonth, type WalletType } from "./finance"
import { type CycleUnit, nextBillingDate } from "./subscriptions"

type Wallet = { id: string; name: string; type: WalletType; balance: number; dueDay: number | null; archivedAt: Date | null }
type Item = {
  id: string
  name: string
  kind: "expense" | "income" | "transfer"
  status: string
  amount: number
  cycleUnit: CycleUnit
  cycleCount: number
  billingAnchorDay: number
  nextBillingDate: string
  walletId: string | null
  toWalletId: string | null
}
type Charge = { subscriptionId: string; dueDate: string; amount: number; status: string }
export type MoneyAhead = {
  wallets: Wallet[]
  items: Item[]
  /** every unpaid charge, and the paid and skipped ones from the item's next billing date on */
  charges: Charge[]
  debts: { id: string; person: string; direction: string; left: number; dueDate: string | null }[]
  goals: { walletId: string | null; saved: number }[]
}

const sum = (amounts: number[]) => amounts.reduce((n, a) => n + a, 0)
/** The accounts whose money can be spent: active, no credit cards. */
const cashOf = (wallets: Wallet[]) => wallets.filter((w) => !w.archivedAt && w.type !== "credit")
/** Active cards with something owed on them; a card above 0 owes nothing. */
const owingCards = (wallets: Wallet[]) => wallets.filter((w) => !w.archivedAt && w.type === "credit" && w.balance < 0)
const openDebts = (debts: MoneyAhead["debts"], to: string) =>
  debts.flatMap((d) => (d.direction === "i_owe" && d.left > 0 && d.dueDate && d.dueDate <= to ? [{ ...d, dueDate: d.dueDate }] : []))

/** "Dec 31": these dates are at most a month away, so never a year. */
export const dayLabel = (date: string) =>
  new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(date + "T00:00:00Z"))

/**
 * The dated money of active recurring items up to `to`, oldest first: each unpaid charge with its own amount, then
 * every billing date without a charge. `date` is when it counts: something overdue counts on `from`.
 */
export function upcoming(items: Item[], charges: Charge[], from: string, to: string) {
  return items
    .filter((s) => s.status === "active")
    .flatMap((s) => {
      const own = charges.filter((c) => c.subscriptionId === s.id)
      const dates = own.filter((c) => c.status === "pending" && c.dueDate <= to).map((c) => ({ due: c.dueDate, amount: c.amount }))
      for (let due = s.nextBillingDate; due <= to; due = nextBillingDate(due, s.cycleUnit, s.cycleCount, s.billingAnchorDay))
        if (!own.some((c) => c.dueDate === due)) dates.push({ due, amount: s.amount })
      return dates.map((d) => ({ id: s.id, name: s.name, kind: s.kind, walletId: s.walletId, toWalletId: s.toWalletId, ...d, date: d.due < from ? from : d.due }))
    })
    .sort((a, b) => a.due.localeCompare(b.due))
}

/** FN-27: the money that isn't promised to anything before the next recurring income (at most 31 days ahead), or else this month. */
export function safeToSpend({ wallets, items, charges, debts, goals }: MoneyAhead, today: string) {
  const ahead = upcoming(items, charges, today, addDays(today, 31))
  // income that is late, or due today, says nothing about when the next money comes
  const income = ahead.find((m) => m.kind === "income" && m.date > today)
  const until = income?.date ?? monthEnd(monthOf(today))
  const cash = cashOf(wallets)
  const parts = {
    money: sum(cash.map((w) => w.balance)),
    // also the ones charged to a card: the money is promised either way
    bills: sum(ahead.filter((m) => m.kind === "expense" && m.date <= until).map((m) => m.amount)),
    cards: sum(owingCards(wallets).map((w) => -w.balance)),
    debts: sum(openDebts(debts, until).map((d) => d.left)),
    goals: sum(goals.filter((g) => cash.some((w) => w.id === g.walletId)).map((g) => Math.max(g.saved, 0))),
  }
  return { ...parts, total: parts.money - parts.bills - parts.cards - parts.debts - parts.goals, until, income: income?.name ?? null }
}
export type SafeToSpend = ReturnType<typeof safeToSpend>

/** FN-29: the balance at the end of today and of each of the next 30 days, from what is planned only. */
export function cashFlow({ wallets, items, charges, debts }: MoneyAhead, today: string) {
  const to = addDays(today, 30)
  const cash = cashOf(wallets)
  const isCash = (id: string | null) => cash.some((w) => w.id === id)
  // these are paid off by the card's own line below, so a recurring transfer to one would count twice
  const paidOnDueDay = (id: string | null) => wallets.some((w) => w.id === id && w.type === "credit" && !w.archivedAt && w.dueDay)
  const moves = [
    ...upcoming(items, charges, today, to).map((m) => {
      const out = m.kind !== "income" && (isCash(m.walletId) || !m.walletId) && !paidOnDueDay(m.toWalletId)
      const into = m.kind === "income" ? isCash(m.walletId) || !m.walletId : m.kind === "transfer" && isCash(m.toWalletId)
      return { key: `${m.id}:${m.due}`, name: m.name, due: m.due, date: m.date, amount: (into ? m.amount : 0) - (out ? m.amount : 0) }
    }),
    ...openDebts(debts, to).map((d) => ({ key: d.id, name: `Pay back ${d.person}`, due: d.dueDate, date: d.dueDate < today ? today : d.dueDate, amount: -d.left })),
    ...owingCards(wallets).flatMap((w) => {
      if (!w.dueDay) return []
      const due = nextDayOfMonth(today, w.dueDay)
      return [{ key: w.id, name: `Pay ${w.name}`, due, date: due, amount: w.balance }]
    }),
  ]
    .filter((m) => m.amount)
    .sort((a, b) => a.due.localeCompare(b.due))
  const start = sum(cash.map((w) => w.balance))
  const days = Array.from({ length: 31 }, (_, i) => {
    const date = addDays(today, i)
    return { date, balance: start + sum(moves.filter((m) => m.date <= date).map((m) => m.amount)) }
  })
  return {
    days,
    lowest: days.reduce((low, d) => (d.balance < low.balance ? d : low)),
    moves,
    /** cards that owe money, but no one knows when it leaves */
    leftOut: owingCards(wallets).filter((w) => !w.dueDay).map((w) => w.name),
  }
}
export type CashFlow = ReturnType<typeof cashFlow>
