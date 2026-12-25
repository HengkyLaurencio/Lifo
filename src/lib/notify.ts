import type { LinkKind } from "@/db/schema/links"
import { addDays, timeIn, todayIn, zonedToUtc } from "./dates"
import { formatIDR } from "./finance"
import { itemHref } from "./item-href"

/** AC-10 notification types, as shown in Settings. */
export const PUSH_TYPES = [
  ["task", "Tasks", "Deadlines and task reminders"],
  ["event", "Events", "Reminders before events"],
  ["subscription", "Bills & subscriptions", "Bills before they are charged, regular income and transfers"],
  ["credit_card", "Credit cards", "Before a card payment is due"],
  ["debt", "Debts", "When money you owe or are owed is due"],
  ["habit", "Habits", "At the time you set for a habit"],
  ["budget", "Budget", "When a category reaches 80% and 100%"],
  ["backup", "Backup", "When your last export is over 30 days old"],
  ["summary", "Evening summary", "Unfinished tasks and today's spending"],
] as const

const hm = (t: string) => t.slice(0, 5)

/** AC-10: is the local "HH:MM" inside quiet hours? Wraps past midnight (22:00–06:00). Equal ends = off. */
export function inQuietHours(local: string, start: string, end: string) {
  const [t, s, e] = [hm(local), hm(start), hm(end)]
  if (s === e) return false
  return s < e ? t >= s && t < e : t >= s || t < e
}

/** The instant the current quiet period ends (call only while inside it). */
export function quietEndsAt(now: Date, tz: string, start: string, end: string) {
  const today = todayIn(tz, now)
  const local = hm(timeIn(tz, now))
  // after midnight we are already in the end day; before midnight it ends tomorrow
  const endDay = hm(start) > hm(end) && local >= hm(start) ? addDays(today, 1) : today
  return zonedToUtc(endDay, hm(end), tz)
}

/** When a reminder could first be pushed: the end of quiet hours if it fell inside them, else its own time. */
export function heldUntil(scheduledFor: Date, tz: string, start: string, end: string) {
  return inQuietHours(timeIn(tz, scheduledFor), start, end) ? quietEndsAt(scheduledFor, tz, start, end) : scheduledFor
}

/** 8:00 AM `daysBefore` the due date; when that has passed, the next 8:00 AM up to the due day. null: too late. */
export function reminderAt(due: string, daysBefore: number, now: Date, tz: string) {
  for (let i = daysBefore; i >= 0; i--) {
    const day = addDays(due, -i)
    const at = zonedToUtc(day, "08:00", tz)
    if (at > now) return { day, at }
  }
  return null
}

/** Is a reminder sent on `day` about the bill due on `due`? An old one must not skip the next bill. */
export function remindsAbout(n: { day: string; body: string }, due: string, daysBefore: number) {
  return / today$/.test(n.body) ? n.day === due : n.day === addDays(due, -daysBefore)
}

/** Lock screens never show money: "Spotify Premium IDR 54,990 is billed tomorrow" → "Spotify Premium is billed tomorrow". */
export function stripMoney(text: string) {
  return text
    .replace(/\s*[−-]?IDR\s?[\d.,]+[KMB]?/g, "")
    .replace(/\s{2,}/g, " ")
    .trim()
}

const ITEM: Record<string, LinkKind> = { tasks: "task", events: "event", subscriptions: "subscription", debts: "debt", wallets: "wallet" }

/** Where tapping a notification goes (AC-09): the item itself; a repeating event opens on the day the reminder was for. */
// shortcut: a daily event reminded a day ahead opens on the reminder's own day; store the occurrence with the reminder if that matters
export function notificationHref(n: { sourceType: string | null; sourceId: string | null; scheduledFor: Date }) {
  if (n.sourceType === "budgets") return "/finance/budgets"
  if (n.sourceType === "summary") return "/todo"
  if (n.sourceType === "review") return "/review"
  if (n.sourceType === "habits") return "/habits"
  if (n.sourceType === "backup") return "/settings#data"
  const kind = n.sourceType && ITEM[n.sourceType]
  return kind && n.sourceId ? itemHref(kind, n.sourceId, kind === "event" ? n.scheduledFor : undefined) : "/"
}

/** TY-11: "3 tasks still open · IDR 120,000 spent today"; null when there is nothing to say. */
export function summaryText(open: number, spent: number) {
  if (!open && !spent) return null
  const tasks = open ? `${open} ${open === 1 ? "task" : "tasks"} still open` : "All of today's tasks are done"
  return spent ? `${tasks} · ${formatIDR(spent)} spent today` : tasks
}
