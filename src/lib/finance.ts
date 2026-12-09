// Money is whole rupiah (Postgres bigint, mode "number"); months are "YYYY-MM-01" strings.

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

/** 25000 → "25,000" while typing. */
export function groupDigits(n: number | null) {
  return n == null ? "" : n.toLocaleString("en-US")
}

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
  const top = sorted.length > 4 ? [...sorted.slice(0, 3), { name: "Other", amount: sorted.slice(3).reduce((s, r) => s + r.amount, 0) }] : sorted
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
