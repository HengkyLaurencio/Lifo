import { addDays, daysBetween } from "./dates"

export const CYCLE_UNITS = ["week", "month", "year"] as const
export type CycleUnit = (typeof CYCLE_UNITS)[number]

/** SB-05: the billing date one cycle later, from the billing date (not the confirmation date); day 31 → last day of short months. */
export function nextBillingDate(date: string, unit: CycleUnit, count: number, anchorDay: number) {
  if (unit === "week") return addDays(date, 7 * count)
  const [y, m] = date.split("-").map(Number)
  const months = (y * 12 + (m - 1)) + (unit === "year" ? 12 * count : count)
  const year = Math.floor(months / 12)
  const month = (months % 12) + 1
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate()
  return `${year}-${String(month).padStart(2, "0")}-${String(Math.min(anchorDay, last)).padStart(2, "0")}`
}

/** The billing dates before `today`, and the first one that isn't. */
export function passedDates(s: { nextBillingDate: string; cycleUnit: CycleUnit; cycleCount: number; billingAnchorDay: number }, today: string) {
  const passed: string[] = []
  let next = s.nextBillingDate
  while (next < today) {
    passed.push(next)
    next = nextBillingDate(next, s.cycleUnit, s.cycleCount, s.billingAnchorDay)
  }
  return { passed, next }
}

/**
 * The day of month a monthly item repeats on. An edit that keeps the date keeps the day too:
 * a bill for the 31st that is now due on Feb 28 goes back to the 31st in March.
 */
export function anchorDay(date: string, prev?: { date: string | null; day: number | null }) {
  const [y, m, day] = date.split("-").map(Number)
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return prev?.day && prev.date === date && Math.min(prev.day, last) === day ? prev.day : day
}

/** SB-03: cost per month of one subscription (yearly ÷ 12, weekly × 52 ÷ 12), unrounded. */
export function monthlyCost(amount: number, unit: CycleUnit, count: number) {
  return (unit === "week" ? (amount * 52) / 12 : unit === "year" ? amount / 12 : amount) / count
}

/** "Monthly", "Every 2 weeks" */
export function cycleLabel(unit: CycleUnit, count: number) {
  if (count === 1) return { week: "Weekly", month: "Monthly", year: "Yearly" }[unit]
  return `Every ${count} ${unit}s`
}

/** The bill to show: the oldest unpaid one comes before the next date. */
export function dueOf(nextBillingDate: string, pendingDates: string[]) {
  return pendingDates.filter((d) => d < nextBillingDate).sort()[0] ?? nextBillingDate
}

export const OVERDUE_AFTER_DAYS = 3

/** SB-02 due chip: today or late → danger ("Overdue" after 3 days); within 7 days → peach; otherwise none. */
export function dueChip(due: string, today: string): { label: string; tone: "danger" | "peach" } | null {
  const d = daysBetween(today, due)
  if (d === 0) return { label: "Today", tone: "danger" }
  if (d < -OVERDUE_AFTER_DAYS) return { label: "Overdue", tone: "danger" }
  if (d < 0) return { label: d === -1 ? "Yesterday" : `${-d} days ago`, tone: "danger" }
  if (d <= 7) return { label: d === 1 ? "Tomorrow" : `in ${d} days`, tone: "peach" }
  return null
}

/** Paid/Skip are offered from 7 days before the bill. */
export function canConfirm(due: string, today: string) {
  return daysBetween(today, due) <= 7
}

/** SB-04: reminder dates at 8:00 AM: x days before and on the day. */
export function reminderDates(due: string, daysBefore: number) {
  return [...new Set([addDays(due, -daysBefore), due])]
}

export type SpendRow = { note: string | null; amount: number; occurredOn: string; walletId: string; categoryId: string | null }

/**
 * SB-10: expenses with the same note and amount that came back every week or every month
 * (at least twice), and that no subscription covers yet. Newest-first suggestions.
 */
export function suggestSubscriptions(rows: SpendRow[], subscriptionNames: string[], today: string) {
  const known = new Set(subscriptionNames.map((n) => n.trim().toLowerCase()))
  const groups = new Map<string, SpendRow[]>()
  for (const r of rows) {
    const name = r.note?.trim()
    if (!name || known.has(name.toLowerCase())) continue
    const key = `${name.toLowerCase()}|${r.amount}`
    groups.set(key, [...(groups.get(key) ?? []), r])
  }
  const out: { name: string; amount: number; cycleUnit: CycleUnit; nextBillingDate: string; walletId: string; categoryId: string | null; times: number }[] = []
  for (const g of groups.values()) {
    if (g.length < 2) continue
    const dates = [...new Set(g.map((r) => r.occurredOn))].sort()
    if (dates.length < 2) continue
    const gaps = dates.slice(1).map((d, i) => daysBetween(dates[i], d))
    const unit: CycleUnit | null = gaps.every((n) => n >= 26 && n <= 35) ? "month" : gaps.every((n) => n >= 6 && n <= 8) ? "week" : null
    if (!unit) continue
    const last = dates.at(-1)!
    let next = nextBillingDate(last, unit, 1, Number(last.slice(8)))
    while (next < today) next = nextBillingDate(next, unit, 1, Number(last.slice(8)))
    const latest = g.find((r) => r.occurredOn === last)!
    out.push({ name: latest.note!.trim(), amount: latest.amount, cycleUnit: unit, nextBillingDate: next, walletId: latest.walletId, categoryId: latest.categoryId, times: dates.length })
  }
  return out.sort((a, b) => b.nextBillingDate.localeCompare(a.nextBillingDate))
}

/** Active bills that can be paid now (a week ahead or late), the oldest first; an older pending charge comes before the next date. */
export function dueSoon<T extends { id: string; kind: string; status: string; nextBillingDate: string }>(
  subs: T[],
  pending: { subscriptionId: string; dueDate: string }[],
  today: string,
) {
  return subs
    .filter((s) => s.status === "active" && s.kind === "expense")
    .map((s) => ({ ...s, due: dueOf(s.nextBillingDate, pending.filter((c) => c.subscriptionId === s.id).map((c) => c.dueDate)) }))
    .filter((s) => canConfirm(s.due, today))
    .sort((a, b) => a.due.localeCompare(b.due))
}
