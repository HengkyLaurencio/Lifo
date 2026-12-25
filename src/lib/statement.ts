// FN-12: bank statement CSV import, the parsing half (pure, runs on the device before upload).
import type { StatementFormat } from "@/db/schema/finance"

export type { StatementFormat }

/** Rows of cells; the delimiter (comma, semicolon or tab) is taken from the first line. Quotes follow RFC 4180. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, "")
  const first = src.split(/\r?\n/, 1)[0] ?? ""
  const delim = [",", ";", "\t"].reduce((best, d) => (first.split(d).length > first.split(best).length ? d : best), ",")
  const rows: string[][] = []
  let row: string[] = []
  let cell = ""
  let quoted = false
  for (let i = 0; i < src.length; i++) {
    const c = src[i]
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') {
        cell += '"'
        i++
      } else if (c === '"') quoted = false
      else cell += c
    } else if (c === '"') quoted = true
    else if (c === delim) {
      row.push(cell)
      cell = ""
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++
      row.push(cell)
      rows.push(row)
      row = []
      cell = ""
    } else cell += c
  }
  if (cell || row.length) {
    row.push(cell)
    rows.push(row)
  }
  return rows.map((r) => r.map((v) => v.trim())).filter((r) => r.some(Boolean))
}

/**
 * Whole rupiah from bank formats: "1.250.000", "1,250,000.00", "Rp 1.250.000,00", "-50000", "(50.000)", "50.000 DB".
 * The separator followed by exactly 2 digits at the end is the decimal one. Negative for minus, brackets, or a DB/debit mark.
 */
export function parseAmount(raw: string): number | null {
  const s = raw.trim()
  if (!s) return null
  const negative = /^-|^\(.*\)$|-$|\b(db|dr|debit|debet)\b/i.test(s)
  let digits = s.replace(/[^\d.,]/g, "")
  if (!/\d/.test(digits)) return null
  const dec = digits.match(/[.,](\d{1,2})$/)
  if (dec) digits = digits.slice(0, -dec[0].length)
  const whole = Number(digits.replace(/[.,]/g, ""))
  const value = Math.round(whole + (dec ? Number(`0.${dec[1]}`) : 0))
  return negative ? -value : value
}

export const DATE_FORMATS = ["YYYY-MM-DD", "DD/MM/YYYY", "MM/DD/YYYY"] as const
export type DateFormat = (typeof DATE_FORMATS)[number]

/** An ISO date, or null when the text doesn't fit the format (separators / - . all work; 2-digit years are 20xx). */
export function parseDate(raw: string, format: DateFormat): string | null {
  const parts = raw.trim().split(/[\s T]/)[0].split(/[/.-]/)
  if (parts.length !== 3) return null
  const [a, b, c] = parts.map(Number)
  const [y, m, d] = format === "YYYY-MM-DD" ? [a, b, c] : format === "DD/MM/YYYY" ? [c, b, a] : [c, a, b]
  const year = y < 100 ? 2000 + y : y
  const iso = `${year}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`
  const t = new Date(`${iso}T00:00:00Z`)
  return Number.isNaN(t.getTime()) || t.getUTCMonth() + 1 !== m || t.getUTCDate() !== d ? null : iso
}

/** The format that reads every sample, preferring the first that fits. */
export function guessDateFormat(samples: string[]): DateFormat {
  return DATE_FORMATS.find((f) => samples.every((s) => parseDate(s, f))) ?? "DD/MM/YYYY"
}

export type Mapping = { date: number; amount: number; note: number; type: number | null }
export type StatementRow = { occurredOn: string; amount: number; type: "expense" | "income"; note: string }

/**
 * Data rows → transactions. With a type column, "CR"/credit/kredit/in is income and anything else spending;
 * without one, the sign decides (negative = spending) unless `positiveIsSpending`.
 */
export function toStatementRows(rows: string[][], map: Mapping, format: DateFormat, positiveIsSpending: boolean) {
  const ok: StatementRow[] = []
  let skipped = 0
  for (const r of rows) {
    const occurredOn = parseDate(r[map.date] ?? "", format)
    const amount = parseAmount(r[map.amount] ?? "")
    if (!occurredOn || !amount) {
      skipped++
      continue
    }
    const mark = map.type == null ? "" : (r[map.type] ?? "").trim()
    const income = mark ? /^(cr|credit|kredit|in|masuk)\b/i.test(mark) : positiveIsSpending ? amount < 0 : amount > 0
    ok.push({ occurredOn, amount: Math.abs(amount), type: income ? "income" : "expense", note: (r[map.note] ?? "").slice(0, 500) })
  }
  return { rows: ok, skipped }
}

/** The rows the account does not have yet (same date, type, amount and note), counting equal rows: two in the file and one saved adds one. */
export function unseenRows<T extends StatementRow>(existing: (Omit<StatementRow, "type" | "note"> & { type: string; note: string | null })[], rows: T[]) {
  const key = (r: (typeof existing)[number]) => `${r.occurredOn}|${r.type}|${r.amount}|${r.note ?? ""}`
  const left = new Map<string, number>()
  for (const r of existing) left.set(key(r), (left.get(key(r)) ?? 0) + 1)
  return rows.filter((r) => {
    const n = left.get(key(r)) ?? 0
    left.set(key(r), n - 1)
    return n <= 0
  })
}

/** How a file is read: which columns, the date format, and what the sign means. */
export type Columns = { map: Mapping; dateFormat: DateFormat; positiveIsSpending: boolean }

/** The account's saved format as columns of this file; null unless each saved header is in it exactly once. */
export function savedColumns(header: string[], f: StatementFormat): Columns | null {
  const at = (name: string) => (header.indexOf(name) === header.lastIndexOf(name) ? header.indexOf(name) : -1)
  const map = { date: at(f.date), amount: at(f.amount), note: at(f.note), type: f.type === null ? null : at(f.type) }
  return Object.values(map).includes(-1) ? null : { map, dateFormat: f.dateFormat, positiveIsSpending: f.positiveIsSpending }
}

/** What the guesses are made from; `history` holds one entry per cleaned description and type, the most recent one. */
export type StatementHints = {
  format: StatementFormat | null
  payees: { id: string; name: string; categoryId: string | null; kind: "income" | "expense" | null }[]
  history: { text: string; type: "income" | "expense"; categoryId: string }[]
}

/** Bank descriptions differ by dates and reference numbers: without digits and extra spaces, in lower case. */
export const cleanDescription = (text: string) => text.replace(/\d+/g, " ").replace(/\s+/g, " ").trim().toLowerCase()

const words = (text: string) => ` ${text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `

/** The payee whose whole name is in the description (longest first) and its category, else the last category of the same description. */
export function guessCategory(description: string, type: "income" | "expense", payees: StatementHints["payees"], history: StatementHints["history"]) {
  const line = words(description)
  const payee = payees
    .filter((p) => words(p.name).trim() && line.includes(words(p.name)))
    .sort((a, b) => b.name.length - a.name.length)
    .at(0)
  const text = cleanDescription(description)
  const categoryId = payee?.kind === type ? payee.categoryId : (history.find((h) => h.type === type && h.text === text)?.categoryId ?? null)
  return { categoryId, payeeId: payee?.id ?? null }
}
