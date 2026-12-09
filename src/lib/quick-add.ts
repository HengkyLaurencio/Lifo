import { WEEKDAYS as RRULE_DAYS } from "./agenda"
import { addDays, weekday } from "./dates"
import type { RepeatFields } from "./todo"

export type TokenKind = "date" | "time" | "list" | "label" | "priority" | "repeat"
/** A recognized part of the typed text; `start`/`end` index the original input (TD-01 highlight). */
export type Token = { kind: TokenKind; start: number; end: number; text: string }

export type QuickAdd = {
  title: string
  dueDate: string | null
  dueTime: string | null
  listName: string | null
  priority: number | null
  labels: string[]
  repeat: RepeatFields | null
  tokens: Token[]
}

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"]
const DAY = `(${WEEKDAYS.join("|")})`
const MONTH = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)"
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"]

const dayIndex = (name: string) => WEEKDAYS.indexOf(name.toLowerCase())
/** The next date with this weekday, today included. */
const nextWeekday = (today: string, i: number) => addDays(today, (i - weekday(today) + 7) % 7)
const lastOfMonth = (date: string) => {
  const [y, m] = date.split("-").map(Number)
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10)
}

/**
 * TD-01, TD-17: "meeting tomorrow 2pm #work !3 @thesis" → title "meeting", tomorrow 14:00, list "work", priority 3, label "thesis".
 * Understands: today, tomorrow/tmr, weekday names (next occurrence, today included), "next week" (next Monday),
 * "in 3 days" / "in 2 weeks", "end of month", "dec 10" / "10 dec", "2pm", "2:30 pm", "14:00", "#list", "@label", "!1".."!3",
 * "every day|week|month|monday|3 days". A time without a date means today; a repeat without a date starts on its first day.
 */
export function parseQuickAdd(input: string, today: string): QuickAdd {
  // matched parts are blanked out with spaces so indexes keep pointing into `input`
  let text = ` ${input} `
  const tokens: Token[] = []
  let dueDate: string | null = null
  let dueTime: string | null = null
  let listName: string | null = null
  let priority: number | null = null
  let repeat: RepeatFields | null = null
  const labels: string[] = []

  const take = (kind: TokenKind, re: RegExp, fn: (m: RegExpMatchArray) => boolean | void) => {
    const m = text.match(re)
    if (!m || m.index === undefined || fn(m) === false) return false
    const start = m.index + 1 // every pattern starts with the whitespace before the token
    const end = m.index + m[0].length
    tokens.push({ kind, start: start - 1, end: end - 1, text: input.slice(start - 1, end - 1) })
    text = text.slice(0, start) + " ".repeat(end - start) + text.slice(end)
    return true
  }
  const ahead = "(?=\\s)"

  take("list", new RegExp(`\\s#([\\p{L}\\p{N}_-]+)${ahead}`, "u"), (m) => void (listName = m[1]))
  while (labels.length < 10 && take("label", new RegExp(`\\s@([\\p{L}\\p{N}_-]{1,30})${ahead}`, "u"), (m) => void labels.push(m[1])));
  take("priority", new RegExp(`\\s!([1-3])${ahead}`), (m) => void (priority = Number(m[1])))

  take("repeat", new RegExp(`\\severy\\s+(day|week|month|${DAY}|(\\d{1,3})\\s+days)${ahead}`, "i"), (m) => {
    const what = m[1].toLowerCase()
    if (what === "day") repeat = { repeat: "daily", days: [], interval: 1 }
    else if (what === "week") repeat = { repeat: "weekly", days: [], interval: 1 }
    else if (what === "month") repeat = { repeat: "monthly", days: [], interval: 1 }
    else if (m[3]) repeat = { repeat: "days", days: [], interval: Math.max(1, Number(m[3])) }
    else {
      const i = dayIndex(what)
      repeat = { repeat: "weekly", days: [RRULE_DAYS[i]], interval: 1 }
      dueDate = nextWeekday(today, i)
    }
  })

  const date = (re: RegExp, fn: (m: RegExpMatchArray) => string | null) =>
    !dueDate &&
    take("date", re, (m) => {
      const d = fn(m)
      if (!d) return false
      dueDate = d
    })
  date(new RegExp(`\\s(today)${ahead}`, "i"), () => today)
  date(new RegExp(`\\s(tomorrow|tmrw?)${ahead}`, "i"), () => addDays(today, 1))
  date(new RegExp(`\\s(next\\s+week)${ahead}`, "i"), () => addDays(today, 7 - ((weekday(today) + 6) % 7)))
  date(new RegExp(`\\s(end\\s+of\\s+(the\\s+)?month)${ahead}`, "i"), () => lastOfMonth(today))
  date(new RegExp(`\\sin\\s+(\\d{1,3})\\s+(days?|weeks?)${ahead}`, "i"), (m) => addDays(today, Number(m[1]) * (m[2].toLowerCase().startsWith("w") ? 7 : 1)))
  date(new RegExp(`\\s${DAY}${ahead}`, "i"), (m) => nextWeekday(today, dayIndex(m[1])))
  date(new RegExp(`\\s(?:${MONTH}\\.?\\s+(\\d{1,2})|(\\d{1,2})\\s+${MONTH})${ahead}`, "i"), (m) => {
    const month = MONTHS.indexOf((m[1] ?? m[4]).slice(0, 3).toLowerCase()) + 1
    const day = Number(m[2] ?? m[3])
    const year = Number(today.slice(0, 4))
    const pick = (y: number) => {
      const d = `${y}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`
      return new Date(d + "T00:00:00Z").getUTCDate() === day ? d : null // rejects "feb 31"
    }
    const thisYear = pick(year)
    if (!thisYear) return null
    return thisYear >= today ? thisYear : pick(year + 1)
  })

  take("time", new RegExp(`\\s(?:at\\s+)?(\\d{1,2})(?::([0-5]\\d))?\\s?(am|pm)${ahead}`, "i"), (m) => {
    const h = Number(m[1])
    if (h < 1 || h > 12) return false
    dueTime = `${String((h % 12) + (m[3].toLowerCase() === "pm" ? 12 : 0)).padStart(2, "0")}:${m[2] ?? "00"}`
  })
  if (!dueTime) take("time", new RegExp(`\\s(?:at\\s+)?([01]?\\d|2[0-3]):([0-5]\\d)${ahead}`), (m) => void (dueTime = `${m[1].padStart(2, "0")}:${m[2]}`))
  if ((dueTime || repeat) && !dueDate) dueDate = today

  tokens.sort((a, b) => a.start - b.start)
  return { title: text.replace(/\s+/g, " ").trim(), dueDate, dueTime, listName, priority, labels, repeat, tokens }
}

/** The input without one recognized token (removing a chip, TD-15). */
export function withoutToken(input: string, t: Token) {
  return (input.slice(0, t.start) + input.slice(t.end)).replace(/\s{2,}/g, " ")
}
