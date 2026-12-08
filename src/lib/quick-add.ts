import { addDays, weekday } from "./dates"

export type QuickAdd = {
  title: string
  dueDate: string | null
  dueTime: string | null
  listName: string | null
  priority: number | null
}

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"]
const MONTH = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)"
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"]

/**
 * TD-01: "meeting tomorrow 2pm #work !3" → title "meeting", tomorrow 14:00, list "work", priority 3.
 * Understands: today, tomorrow/tmr, weekday names (next occurrence, today included), "dec 10" / "10 dec",
 * "2pm", "2:30 pm", "14:00", "#list", "!1".."!3". A time without a date means today.
 */
export function parseQuickAdd(input: string, today: string): QuickAdd {
  let text = ` ${input} `
  let dueDate: string | null = null
  let dueTime: string | null = null
  let listName: string | null = null
  let priority: number | null = null

  const take = (re: RegExp, fn: (m: RegExpMatchArray) => boolean | void) => {
    const m = text.match(re)
    if (m && fn(m) !== false) text = text.replace(m[0], " ")
  }

  take(/\s#([\p{L}\p{N}_-]+)(?=\s)/u, (m) => void (listName = m[1]))
  take(/\s!([1-3])(?=\s)/, (m) => void (priority = Number(m[1])))
  take(/\s(today)(?=\s)/i, () => void (dueDate = today))
  if (!dueDate) take(/\s(tomorrow|tmrw?)(?=\s)/i, () => void (dueDate = addDays(today, 1)))
  if (!dueDate)
    take(new RegExp(`\\s(${WEEKDAYS.join("|")})(?=\\s)`, "i"), (m) => {
      dueDate = addDays(today, (WEEKDAYS.indexOf(m[1].toLowerCase()) - weekday(today) + 7) % 7)
    })
  if (!dueDate)
    take(new RegExp(`\\s(?:${MONTH}\\.?\\s+(\\d{1,2})|(\\d{1,2})\\s+${MONTH})(?=\\s)`, "i"), (m) => {
      const month = MONTHS.indexOf((m[1] ?? m[4]).slice(0, 3).toLowerCase()) + 1
      const day = Number(m[2] ?? m[3])
      const year = Number(today.slice(0, 4))
      const pick = (y: number) => {
        const d = `${y}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`
        return new Date(d + "T00:00:00Z").getUTCDate() === day ? d : null // rejects "feb 31"
      }
      const thisYear = pick(year)
      if (!thisYear) return false
      dueDate = thisYear >= today ? thisYear : pick(year + 1)
      if (!dueDate) return false
    })

  take(/\s(?:at\s+)?(\d{1,2})(?::([0-5]\d))?\s?(am|pm)(?=\s)/i, (m) => {
    const h = Number(m[1])
    if (h < 1 || h > 12) return false
    dueTime = `${String((h % 12) + (m[3].toLowerCase() === "pm" ? 12 : 0)).padStart(2, "0")}:${m[2] ?? "00"}`
  })
  if (!dueTime) take(/\s(?:at\s+)?([01]?\d|2[0-3]):([0-5]\d)(?=\s)/, (m) => void (dueTime = `${m[1].padStart(2, "0")}:${m[2]}`))
  if (dueTime && !dueDate) dueDate = today

  return { title: text.replace(/\s+/g, " ").trim(), dueDate, dueTime, listName, priority }
}
