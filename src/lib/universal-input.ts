// CX-06: one "Type anything…" field in the + sheet; guess what the text is, the user can switch it before saving.
import type { AiParse } from "./ai/parse"
import { evalAmount } from "./finance"
import { parseQuickAdd } from "./quick-add"

export type Kind = "task" | "transaction" | "event" | "note"
export type CategoryGuess = "food" | "transport" | "subscriptions" | "bills" | "salary" | "other"

export type Detected = {
  kind: Kind
  /** The text without the recognized amount (transactions), date and time (events) or `note:` prefix; for tasks the whole line (the task parser reads it) */
  rest: string
  /** What the preview shows as the name */
  title: string
  amount: number | null
  /** Transactions: a leading "+" */
  income: boolean
  category: CategoryGuess | null
  /** Event start, or task due date; transactions: the day, when the Assistant found one (null = today) */
  date: string | null
  time: string | null
  /** Tasks: the Assistant read the date, so save these fields instead of parsing the line again */
  parsed?: true
}

// a number with a unit, or a plain number of at least 1,000 (smaller plain numbers are usually part of a title: "chapter 3")
const AMOUNT = /(?:^|\s)((?:rp\s?)?\d[\d.,]*\s?(?:k|rb|ribu|jt|juta|m)?(?:\s?[+x×]\s?\d[\d.,]*\s?(?:k|rb|ribu|jt|juta|m)?)*)(?=\s|$)/i
const EVENT_WORDS = /\b(meeting|meet|call with|class|lecture|appointment|interview|session|seminar|webinar|dinner|lunch with|party|wedding|exam|standup)\b/i
const CATEGORY_WORDS: [CategoryGuess, RegExp][] = [
  ["food", /\b(kopi|coffee|lunch|makan|dinner|food|groceries)\b/i],
  ["transport", /\b(gojek|grab|taxi|bensin|parkir|toll)\b/i],
  ["subscriptions", /\b(netflix|spotify|icloud)\b/i],
  ["bills", /\b(pln|listrik|internet|pulsa)\b/i],
]
/** How each guess is found among the user's own categories (by name). */
const CATEGORY_NAMES: Record<CategoryGuess, RegExp> = {
  food: /food|makan/i,
  transport: /transport/i,
  subscriptions: /subscription/i,
  bills: /bill|tagihan/i,
  salary: /salary|gaji/i,
  other: /^other$/i,
}

function guessCategory(text: string, income: boolean): CategoryGuess {
  if (income) return /\b(gaji|salary)\b/i.test(text) ? "salary" : "other"
  return CATEGORY_WORDS.find(([, re]) => re.test(text))?.[0] ?? "other"
}

const clean = (text: string) => text.trim().replace(/(^|\s)besok(?=\s|$)/gi, "$1tomorrow")

/** Read the line; `force` = the type the user picked in "Add as". */
export function detectKind(text: string, today: string, force?: Kind): Detected {
  const t = clean(text)
  const base = { rest: t, title: t, amount: null, income: false, category: null, date: null, time: null }
  if (force ? force === "note" : /^note:/i.test(t)) {
    const body = t.replace(/^note:\s*/i, "")
    return { ...base, kind: "note", rest: body, title: body }
  }

  if (!force || force === "transaction") {
    const income = t.startsWith("+")
    const body = t.replace(/^\+\s*/, "")
    const m = body.match(AMOUNT)
    const amount = m && evalAmount(m[1])
    const hasUnit = !!m && /[a-z+x×]/i.test(m[1].replace(/^rp/i, ""))
    if (m && amount && (hasUnit || amount >= 1000)) {
      const rest = body.replace(m[1], " ").replace(/\s+/g, " ").trim()
      return { ...base, kind: "transaction", rest, title: rest, amount, income, category: guessCategory(rest, income) }
    }
    if (force) return { ...base, kind: "transaction", rest: body, title: body, income, category: guessCategory(body, income) }
  }

  const p = parseQuickAdd(t, today)
  if (force === "event" || (!force && p.dueTime && EVENT_WORDS.test(p.title)))
    return { ...base, kind: "event", rest: p.title, title: p.title, date: p.dueDate, time: p.dueTime }
  // TD-01 parses the line again on save (#list, !priority, @label); no date = today
  return { ...base, kind: "task", title: p.title, date: p.dueDate ?? today, time: p.dueTime }
}

/** AI-08: the type from the Assistant, and the amount, date or time the rules above didn't recognize; what they did recognize stays. */
export function withAi(text: string, today: string, ai: AiParse): Detected {
  const d = detectKind(text, today, ai.kind)
  const title = ai.title.trim()
  if (d.kind === "note" || !title) return d
  if (d.kind === "transaction") {
    const amount = d.amount ?? ai.amount
    if (!amount) return d
    const income = d.income || ai.income
    const name = d.amount && !ai.date ? d.rest : title
    return { ...d, amount, income, rest: name, title: name, date: ai.date, category: guessCategory(d.rest, income) }
  }
  const found = new Set(parseQuickAdd(clean(text), today).tokens.map((t) => t.kind))
  const date = found.has("date") ? d.date : (ai.date ?? d.date)
  const time = found.has("time") ? d.time : (ai.time ?? d.time)
  if (date === d.date && time === d.time) return d
  if (d.kind === "event") return date && time ? { ...d, title, rest: title, date, time } : d
  // the task parser handles #list, @label, !priority and repeats, and reads the whole line
  return (["list", "label", "priority", "repeat"] as const).some((k) => found.has(k)) ? d : { ...d, title, date, time, parsed: true }
}

/** The user's category for a guess: matched by name, else "Other" (expense) or the first income category. */
export function pickCategory<C extends { name: string; kind: string }>(categories: C[], guess: CategoryGuess, income: boolean): C | undefined {
  const list = categories.filter((c) => c.kind === (income ? "income" : "expense"))
  if (income && guess !== "salary") return list[0]
  return list.find((c) => CATEGORY_NAMES[guess].test(c.name)) ?? list.find((c) => CATEGORY_NAMES.other.test(c.name)) ?? list[0]
}

/** The last used account if it still exists; else cash for expenses, the first bank account for income; else the first one. */
export function pickAccount<W extends { id: string; type: string }>(wallets: W[], income: boolean, last: string | null): W | undefined {
  return wallets.find((w) => w.id === last) ?? wallets.find((w) => w.type === (income ? "bank" : "cash")) ?? wallets[0]
}
