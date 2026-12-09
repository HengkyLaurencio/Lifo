import { addDays, timeIn, todayIn, zonedToUtc } from "./dates"
import { formatIDR } from "./finance"

/** AC-10 notification types, as shown in Settings. */
export const PUSH_TYPES = [
  ["task", "Tasks", "Deadlines and task reminders"],
  ["event", "Events", "Reminders before events"],
  ["subscription", "Subscriptions", "Bills before they are charged"],
  ["budget", "Budget", "When a category reaches 80% and 100%"],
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

/** Lock screens never show money: "Spotify Premium IDR 54,990 is billed tomorrow" → "Spotify Premium is billed tomorrow". */
export function stripMoney(text: string) {
  return text
    .replace(/\s*[−-]?IDR\s?[\d.,]+[KMB]?/g, "")
    .replace(/\s{2,}/g, " ")
    .trim()
}

/** Where tapping a notification goes (AC-09). */
export function notificationHref(sourceType: string | null) {
  const to: Record<string, string> = { tasks: "/todo", events: "/agenda", subscriptions: "/subscriptions", budgets: "/finance/budgets", summary: "/todo" }
  return (sourceType && to[sourceType]) || "/"
}

/** TY-11: "3 tasks still open · IDR 120,000 spent today"; null when there is nothing to say. */
export function summaryText(open: number, spent: number) {
  if (!open && !spent) return null
  const tasks = open ? `${open} ${open === 1 ? "task" : "tasks"} still open` : "All of today's tasks are done"
  return spent ? `${tasks} · ${formatIDR(spent)} spent today` : tasks
}
