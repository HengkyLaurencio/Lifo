// TD-11 recurring tasks. Rules are a small RRULE subset, e.g. "FREQ=DAILY;INTERVAL=3",
// "FREQ=WEEKLY;BYDAY=MO,WE", "FREQ=MONTHLY;BYMONTHDAY=31".
import { WEEKDAYS, type Weekday } from "./repeat"
import { addDays, daysBetween, weekday } from "./dates"
import { anchorDay, nextBillingDate } from "./subscriptions"

export const REPEATS = ["none", "daily", "weekly", "monthly", "days"] as const
export type Repeat = (typeof REPEATS)[number]
export type RepeatFields = { repeat: Repeat; days: Weekday[]; interval: number }

const monthDay = (rule: string | null) => Number(rule?.match(/BYMONTHDAY=(\d+)/)?.[1] ?? 0) || null

/** UI fields → rule. Weekly without days repeats on the due date's weekday; monthly keeps its day of month (`prev`: the task before this edit). */
export function buildTaskRule(f: RepeatFields, dueDate: string, prev?: { rule: string | null; dueDate: string | null }): string | null {
  const own = WEEKDAYS[weekday(dueDate)]
  switch (f.repeat) {
    case "none":
      return null
    case "daily":
      return "FREQ=DAILY"
    case "days":
      return `FREQ=DAILY;INTERVAL=${Math.min(365, Math.max(1, Math.trunc(f.interval) || 1))}`
    case "weekly":
      return `FREQ=WEEKLY;BYDAY=${WEEKDAYS.filter((d) => (f.days.length ? f.days : [own]).includes(d)).join(",")}`
    case "monthly":
      return `FREQ=MONTHLY;BYMONTHDAY=${anchorDay(dueDate, prev && { date: prev.dueDate, day: monthDay(prev.rule) })}`
  }
}

export function parseTaskRule(rule: string | null, dueDate: string | null): RepeatFields {
  const own = dueDate ? [WEEKDAYS[weekday(dueDate)]] : []
  const interval = Number(rule?.match(/INTERVAL=(\d+)/)?.[1] ?? 1)
  const freq = rule?.match(/FREQ=(\w+)/)?.[1]
  const days = (rule?.match(/BYDAY=([\w,]+)/)?.[1].split(",") as Weekday[] | undefined) ?? own
  if (freq === "DAILY") return { repeat: interval > 1 ? "days" : "daily", days: own, interval }
  if (freq === "WEEKLY") return { repeat: "weekly", days, interval: 1 }
  if (freq === "MONTHLY") return { repeat: "monthly", days: own, interval: 1 }
  return { repeat: "none", days: own, interval: 1 }
}

/**
 * The deadline after `dueDate`. A task finished late (`finished` past its due date) skips the dates it missed:
 * the next one is after `finished`, still counted from `dueDate` so "every 3 days" keeps its rhythm.
 * A monthly task on the 31st falls on the last day of shorter months.
 */
export function nextDue(rule: string, dueDate: string, finished = dueDate): string {
  const { repeat, days, interval } = parseTaskRule(rule, dueDate)
  const after = finished > dueDate ? finished : dueDate
  if (repeat === "weekly") {
    for (let i = 1; i <= 7; i++) if (days.includes(WEEKDAYS[weekday(addDays(after, i))])) return addDays(after, i)
  }
  if (repeat === "monthly") {
    let next = dueDate
    do next = nextBillingDate(next, "month", 1, monthDay(rule) ?? Number(dueDate.slice(8)))
    while (next <= after)
    return next
  }
  const step = repeat === "days" ? interval : 1
  return addDays(dueDate, (Math.floor(daysBetween(dueDate, after) / step) + 1) * step)
}

/** TDO-03: a checklist starts over with the next occurrence: the same subtasks in the same order, not done. */
export function copySubtasks(
  subtasks: { title: string; notes: string | null; priority: number }[],
  next: { id: string; userId: string; listId: string; position: number },
) {
  return subtasks.map(({ title, notes, priority }, i) => ({
    userId: next.userId,
    listId: next.listId,
    parentTaskId: next.id,
    title,
    notes,
    priority,
    position: next.position + 1 + i,
  }))
}

export function repeatLabel(rule: string | null, dueDate: string | null) {
  const { repeat, days, interval } = parseTaskRule(rule, dueDate)
  if (repeat === "none") return null
  if (repeat === "days") return `Every ${interval} days`
  if (repeat === "weekly") {
    const names = { SU: "Sun", MO: "Mon", TU: "Tue", WE: "Wed", TH: "Thu", FR: "Fri", SA: "Sat" }
    return `Weekly · ${days.map((d) => names[d]).join(", ")}`
  }
  return repeat === "daily" ? "Daily" : "Monthly"
}

/** New order after moving one item from index `from` to index `to`. */
export function moveItem<T>(items: T[], from: number, to: number) {
  const next = [...items]
  const [it] = next.splice(from, 1)
  next.splice(to, 0, it)
  return next
}
