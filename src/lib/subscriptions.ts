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

/** SB-03: cost per month of one subscription (yearly ÷ 12, weekly × 52 ÷ 12), unrounded. */
export function monthlyCost(amount: number, unit: CycleUnit, count: number) {
  return (unit === "week" ? (amount * 52) / 12 : unit === "year" ? amount / 12 : amount) / count
}

/** "Monthly", "Every 2 weeks" */
export function cycleLabel(unit: CycleUnit, count: number) {
  if (count === 1) return { week: "Weekly", month: "Monthly", year: "Yearly" }[unit]
  return `Every ${count} ${unit}s`
}

/** The bill to show: an older pending charge (its transaction was deleted in Finance) comes before the next date. */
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
