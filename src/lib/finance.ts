// Money is whole rupiah (Postgres bigint, mode "number"); months are "YYYY-MM-01" strings.
import { addDays } from "./dates"

export const WALLET_TYPES = ["cash", "bank", "ewallet", "credit", "other"] as const
export type WalletType = (typeof WALLET_TYPES)[number]
export const WALLET_LABELS: Record<WalletType, string> = { cash: "Cash", bank: "Bank", ewallet: "E-wallet", credit: "Credit card", other: "Other" }

/** FN-03: icons a category can use (Lucide names, as stored in `categories.icon`). */
export const CATEGORY_ICONS = [
  "utensils", "coffee", "shopping-cart", "shopping-bag", "bus", "car", "fuel", "plane",
  "receipt", "home", "wifi", "smartphone", "repeat", "clapperboard", "gamepad-2", "shirt",
  "heart-pulse", "graduation-cap", "book-open", "gift", "banknote", "briefcase", "piggy-bank", "ellipsis",
] as const
export type CategoryIcon = (typeof CATEGORY_ICONS)[number]

const idr = new Intl.NumberFormat("en-US", { style: "currency", currency: "IDR", currencyDisplay: "code", maximumFractionDigits: 0 })
const idrCompact = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "IDR",
  currencyDisplay: "code",
  notation: "compact",
  maximumSignificantDigits: 3,
})

/** "IDR 25,000" (no-break space normalised); negatives as "−IDR 25,000". */
export function formatIDR(n: number) {
  return (n < 0 ? "−" : "") + idr.format(Math.abs(n)).replace(/\s/g, " ")
}

/** "IDR 3.24M", "IDR 640K" for chart labels. */
export function formatIDRCompact(n: number) {
  return (n < 0 ? "−" : "") + idrCompact.format(Math.abs(n)).replace(/\s/g, " ")
}

/** Keypad text → whole rupiah ("25,000" → 25000); null when empty or too large. */
export function parseAmount(text: string) {
  const digits = text.replace(/\D/g, "").replace(/^0+/, "")
  if (!digits || digits.length > 15) return null
  return Number(digits)
}

const UNITS: Record<string, number> = { k: 1e3, rb: 1e3, ribu: 1e3, jt: 1e6, juta: 1e6, m: 1e6 }

/** One number: "25k", "1.5jt", "1,5jt", "100,000", "100.000", "12.5". */
function amountTerm(t: string): number | null {
  const m = t.match(/^(\d+(?:[.,]\d+)*)(k|rb|ribu|jt|juta|m)?$/)
  if (!m) return null
  const [, digits, unit] = m
  // with a unit, or a separator not followed by exactly 3 digits, the last separator is a decimal point
  const decimal = unit || !/^\d{1,3}([.,]\d{3})+$/.test(digits)
  const n = decimal ? Number(digits.replace(/[.,](?=.*[.,])/g, "").replace(",", ".")) : Number(digits.replace(/[.,]/g, ""))
  return Number.isFinite(n) ? n * (unit ? UNITS[unit] : 1) : null
}

/**
 * FN-14: the amount field as a small calculator. "25k+12.5k" → 37,500; "3x15000" → 45,000; "1.5jt" → 1,500,000.
 * + − × only, left to right with × first; null when the text isn't a positive whole-rupiah amount.
 */
export function evalAmount(text: string): number | null {
  const s = text.toLowerCase().replace(/\s+|idr|rp/g, "").replace(/[−–]/g, "-").replace(/[×*]/g, "x")
  const parts = s.match(/[+-]?[^+-]+/g)
  if (!parts || parts.join("") !== s) return null
  let total = 0
  for (const part of parts) {
    let product = part.startsWith("-") ? -1 : 1
    for (const f of part.replace(/^[+-]/, "").split("x")) {
      const n = amountTerm(f)
      if (n == null) return null
      product *= n
    }
    total += product
  }
  total = Math.round(total)
  return total > 0 && total < 1e15 ? total : null
}

/** 25000 → "25,000" while typing. */
export function groupDigits(n: number | null) {
  return n == null ? "" : n.toLocaleString("en-US")
}

const PLAIN = /^[\d.,]*$/
const GROUPED = /^\d{1,3}([.,]\d{3})+$/
const bare = (text: string) => text.replace(/\s+|idr|rp/gi, "")
const regroup = (text: string) => groupDigits(parseAmount(text)) || text.replace(/\D/g, "")

/** True when `next` is `prev` with one run of characters added or removed (not replaced by a paste). */
function isEdit(prev: string, next: string) {
  const min = Math.min(prev.length, next.length)
  let start = 0
  while (start < min && prev[start] === next[start]) start++
  let end = 0
  while (end < min - start && prev.at(-1 - end) === next.at(-1 - end)) end++
  return start + end === min
}

/** What an amount field shows after `prev` became `next`: whole numbers are regrouped, an unfinished "1.5" (jt) stays as typed. */
export function typeAmount(prev: string, next: string) {
  const s = bare(next)
  if (!PLAIN.test(s)) return next
  const separators = (t: string) => t.replace(/\d/g, "").length
  const digitEdit = prev === regroup(prev) && !s.includes(".") && separators(s) <= separators(prev) && isEdit(prev, s)
  return !separators(s) || GROUPED.test(s) || digitEdit ? regroup(s) : next
}

/** The whole-rupiah value of an amount field's text; null while it is unfinished ("1.5" without a unit). */
export function amountValue(text: string): number | null {
  const s = bare(text)
  if (!PLAIN.test(s)) return evalAmount(text)
  if (/^\d*$/.test(s) || GROUPED.test(s)) return parseAmount(s)
  // a pasted "25,000.00" has cents; a short "1.50" is still waiting for its unit
  return s.replace(/[.,]\d{1,2}$/, "").replace(/\D/g, "").length >= 4 ? evalAmount(s) : null
}

/** `?month=YYYY-MM` as the first day of that month; `fallback` when it isn't a real month. */
export const monthParam = (v: unknown, fallback: string) => (typeof v === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(v) ? `${v}-01` : fallback)

export function monthOf(date: string) {
  return date.slice(0, 7) + "-01"
}

export function addMonths(month: string, n: number) {
  const d = new Date(month.slice(0, 7) + "-01T00:00:00Z")
  d.setUTCMonth(d.getUTCMonth() + n)
  return d.toISOString().slice(0, 10)
}

/** Last day of a month. */
export function monthEnd(month: string) {
  const d = new Date(addMonths(month, 1) + "T00:00:00Z")
  return new Date(d.getTime() - 86_400_000).toISOString().slice(0, 10)
}

export function formatMonth(month: string, style: "long" | "short" = "long") {
  return new Intl.DateTimeFormat("en-US", { month: style, timeZone: "UTC", ...(style === "long" ? { year: "numeric" } : {}) }).format(
    new Date(month + "T00:00:00Z"),
  )
}

/** FN-07: the three largest categories, then "Other"; percentages add up to 100. */
export function donutSegments(rows: { name: string; amount: number }[]) {
  const sorted = rows.filter((r) => r.amount > 0).sort((a, b) => b.amount - a.amount)
  const total = sorted.reduce((s, r) => s + r.amount, 0)
  if (!total) return { total: 0, segments: [] }
  // the user's own "Other" category joins the rest, so the name shows once
  const named = sorted.filter((r) => r.name !== "Other").slice(0, 3)
  const top = sorted.length > 4 ? [...named, { name: "Other", amount: total - named.reduce((s, r) => s + r.amount, 0) }] : sorted
  const pcts = top.map((r) => Math.round((r.amount / total) * 100))
  pcts[0] += 100 - pcts.reduce((s, p) => s + p, 0) // rounding remainder goes to the largest
  return { total, segments: top.map((r, i) => ({ ...r, pct: pcts[i] })) }
}

/** FN-06: progress of one budget; over when spending passes the limit. */
export function budgetProgress(spent: number, limit: number) {
  const pct = limit > 0 ? Math.round((spent / limit) * 100) : 0
  return { pct, over: spent > limit, left: limit - spent }
}

/** FN-11: the budget threshold (80 or 100 %) that spending crossed, or null. */
export function crossedThreshold(before: number, after: number, limit: number): 80 | 100 | null {
  for (const t of [100, 80] as const) if (before * 100 < t * limit && after * 100 >= t * limit) return t
  return null
}

/** FN-18: the next date (today or later) on day `day` of a month; a short month uses its last day. */
export function nextDayOfMonth(today: string, day: number) {
  const on = (y: number, m: number) => {
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate() // m is 1-based here, so day 0 of m = last day of m
    return `${y}-${String(m).padStart(2, "0")}-${String(Math.min(day, last)).padStart(2, "0")}`
  }
  const [y, m] = [Number(today.slice(0, 4)), Number(today.slice(5, 7))]
  const here = on(y, m)
  return here >= today ? here : m === 12 ? on(y + 1, 1) : on(y, m + 1)
}

/** FN-22: progress only counts transfers for the goal's account, so changing it would drop what is already saved. */
export function goalAccountLocked(from: string | null, to: string, hasContributions: boolean) {
  return hasContributions && from !== null && from !== to
}

/** FN-10: the CSV's lines, one per split part, so its categories add up to the report. */
export function reportLines(
  rows: {
    occurredOn: string
    type: string
    amount: number
    categoryName: string | null
    walletName: string
    toWalletName: string | null
    note: string | null
    payee: string | null
    splits: { name: string; amount: number }[] | null
  }[],
) {
  return rows.flatMap((t) =>
    (t.splits ?? [{ name: t.categoryName ?? "", amount: t.amount }]).map((p) => ({
      date: t.occurredOn,
      type: t.type,
      amount: p.amount,
      category: p.name,
      account: t.walletName,
      to_account: t.toWalletName ?? "",
      note: t.note ?? "",
      payee: t.payee ?? "",
    })),
  )
}

/**
 * FN-23: what a change does to a debt's settled mark: true = settle, false = reopen, null = leave it.
 * Only a debt that was fully paid reopens, so one the user settled by hand with money still open stays settled.
 */
export function settlementChange(before: { amount: number; paid: number }, after: { amount: number; paid: number }) {
  if (before.amount === after.amount && before.paid === after.paid) return null
  if (after.paid >= after.amount) return true
  return before.paid >= before.amount ? false : null
}

export type SpendingLine = { type: string; categoryId: string | null; occurredOn: string; splits?: { categoryId: string }[] | null }

/** FN-11: the budgets (category + month) these transactions can push over a limit, each once; a split counts in every part's category. */
export function budgetLines(lines: SpendingLine[]) {
  const seen = new Map<string, { categoryId: string; month: string }>()
  for (const l of lines) {
    if (l.type !== "expense") continue
    const month = monthOf(l.occurredOn)
    for (const categoryId of l.splits?.length ? l.splits.map((s) => s.categoryId) : [l.categoryId])
      if (categoryId) seen.set(`${categoryId}|${month}`, { categoryId, month })
  }
  return [...seen.values()]
}

/** FN-18: the last closed statement: the day after one statement day up to and including the next; a short month closes on its last day. */
export function statementPeriod(today: string, day: number) {
  const closing = (month: string) => {
    const last = monthEnd(month)
    const on = `${month.slice(0, 8)}${String(day).padStart(2, "0")}`
    return on < last ? on : last
  }
  const month = monthOf(today)
  const to = closing(month) <= today ? closing(month) : closing(addMonths(month, -1))
  return { from: addDays(closing(addMonths(monthOf(to), -1)), 1), to }
}

/**
 * FN-21: net worth now, from every account's balance (archived ones included) and what is left of the debts you owe.
 * Money others owe you may never come back, so it doesn't count (FIN-04). Overview and Accounts both show this.
 */
export function netWorth(wallets: { balance: number }[], debtsOwed = 0) {
  const sum = (sign: 1 | -1) => wallets.reduce((n, w) => n + Math.max(sign * w.balance, 0), 0)
  const [assets, owed] = [sum(1), sum(-1) + debtsOwed]
  return { assets, owed, net: assets - owed }
}
