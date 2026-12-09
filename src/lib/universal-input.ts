// CX-06: one "Type anything…" field in the + sheet; guess what the text is, the user can switch it before saving.
import { evalAmount } from "./finance"
import { parseQuickAdd } from "./quick-add"

export type Kind = "task" | "transaction" | "event" | "note"

export type Detected = {
  kind: Kind
  /** The text without the recognized amount (transactions) */
  rest: string
  amount: number | null
  /** Event start, from the date/time words */
  date: string | null
  time: string | null
}

// a number with a unit, or a plain number of at least 1,000 (smaller plain numbers are usually part of a title: "chapter 3")
const AMOUNT = /(?:^|\s)((?:rp\s?)?\d[\d.,]*\s?(?:k|rb|ribu|jt|juta|m)?(?:\s?[+x×]\s?\d[\d.,]*\s?(?:k|rb|ribu|jt|juta|m)?)*)(?=\s|$)/i
const EVENT_WORDS = /\b(meeting|meet|call with|class|lecture|appointment|interview|session|seminar|webinar|dinner|lunch with|party|wedding|exam|standup)\b/i

export function detectKind(text: string, today: string): Detected {
  const t = text.trim()
  const none = { rest: t, amount: null, date: null, time: null }
  if (/^note:/i.test(t)) return { kind: "note", ...none, rest: t.replace(/^note:\s*/i, "") }

  const m = t.match(AMOUNT)
  if (m) {
    const amount = evalAmount(m[1])
    const hasUnit = /[a-z+x×]/i.test(m[1].replace(/^rp/i, ""))
    if (amount && (hasUnit || amount >= 1000)) {
      return { kind: "transaction", ...none, amount, rest: t.replace(m[1], " ").replace(/\s+/g, " ").trim() }
    }
  }

  const p = parseQuickAdd(t, today)
  if (p.dueTime && EVENT_WORDS.test(p.title)) return { kind: "event", rest: p.title, amount: null, date: p.dueDate, time: p.dueTime }
  return { kind: "task", ...none }
}
