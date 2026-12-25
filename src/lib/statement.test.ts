import { describe, expect, it } from "vitest"
import { cleanDescription, guessCategory, guessDateFormat, parseAmount, parseCsv, parseDate, savedColumns, type StatementHints, toStatementRows, unseenRows } from "./statement"

describe("parseCsv", () => {
  it("reads quoted cells, the delimiter and CRLF", () => {
    expect(parseCsv('﻿Date;Desc;Amount\r\n01/12/2026;"Toko ""A"";B";-50.000\r\n\r\n')).toEqual([
      ["Date", "Desc", "Amount"],
      ["01/12/2026", 'Toko "A";B', "-50.000"],
    ])
    expect(parseCsv("a\tb\n1\t2")).toEqual([
      ["a", "b"],
      ["1", "2"],
    ])
  })
})

describe("parseAmount", () => {
  it("reads Indonesian and English formats", () => {
    expect(parseAmount("1.250.000")).toBe(1_250_000)
    expect(parseAmount("Rp 1.250.000,00")).toBe(1_250_000)
    expect(parseAmount("1,250,000.00")).toBe(1_250_000)
    expect(parseAmount("54.990,50")).toBe(54_991)
  })
  it("marks spending as negative", () => {
    expect(parseAmount("-50000")).toBe(-50_000)
    expect(parseAmount("(50.000)")).toBe(-50_000)
    expect(parseAmount("50.000 DB")).toBe(-50_000)
    expect(parseAmount("50.000 CR")).toBe(50_000)
  })
  it("gives null for text", () => {
    expect(parseAmount("")).toBeNull()
    expect(parseAmount("n/a")).toBeNull()
  })
})

describe("parseDate", () => {
  it("reads the three formats and rejects impossible dates", () => {
    expect(parseDate("2026-12-01", "YYYY-MM-DD")).toBe("2026-12-01")
    expect(parseDate("01/12/2026", "DD/MM/YYYY")).toBe("2026-12-01")
    expect(parseDate("12.01.26", "MM/DD/YYYY")).toBe("2026-12-01")
    expect(parseDate("31/02/2026", "DD/MM/YYYY")).toBeNull()
    expect(parseDate("13/25/2026", "MM/DD/YYYY")).toBeNull()
  })
  it("guesses the format from samples", () => {
    expect(guessDateFormat(["2026-12-01"])).toBe("YYYY-MM-DD")
    expect(guessDateFormat(["25/11/2026", "01/12/2026"])).toBe("DD/MM/YYYY")
  })
})

describe("toStatementRows", () => {
  const rows = [
    ["01/12/2026", "Grab", "-25.000", ""],
    ["02/12/2026", "Salary", "5.000.000", ""],
    ["bad", "x", "1", ""],
  ]
  it("uses the sign, or a debit/credit column", () => {
    expect(toStatementRows(rows, { date: 0, note: 1, amount: 2, type: null }, "DD/MM/YYYY", false)).toEqual({
      rows: [
        { occurredOn: "2026-12-01", amount: 25_000, type: "expense", note: "Grab" },
        { occurredOn: "2026-12-02", amount: 5_000_000, type: "income", note: "Salary" },
      ],
      skipped: 1,
    })
    const marked = [["01/12/2026", "Transfer in", "100.000", "CR"], ["01/12/2026", "ATM", "100.000", "DB"]]
    expect(toStatementRows(marked, { date: 0, note: 1, amount: 2, type: 3 }, "DD/MM/YYYY", false).rows.map((r) => r.type)).toEqual(["income", "expense"])
  })
})

describe("unseenRows (FIN-09)", () => {
  const coffee = { occurredOn: "2026-12-01", type: "expense" as const, amount: 25_000, note: "Coffee" }
  it("keeps equal rows of one file", () => expect(unseenRows([], [coffee, coffee])).toHaveLength(2))
  it("adds only what the account does not have yet", () => {
    expect(unseenRows([coffee], [coffee, coffee, { ...coffee, note: "Tea" }])).toEqual([coffee, { ...coffee, note: "Tea" }])
    expect(unseenRows([coffee, coffee], [coffee, coffee])).toEqual([])
  })
  it("treats a missing note as an empty one", () => expect(unseenRows([{ ...coffee, note: null }], [{ ...coffee, note: "" }])).toEqual([]))
})

describe("savedColumns (FN-12)", () => {
  const format = { date: "Tanggal", amount: "Jumlah", note: "Keterangan", type: "DB/CR", dateFormat: "DD/MM/YYYY" as const, positiveIsSpending: false }
  it("finds the headers in another order", () => {
    expect(savedColumns(["DB/CR", "Keterangan", "Saldo", "Tanggal", "Jumlah"], format)).toEqual({
      map: { date: 3, amount: 4, note: 1, type: 0 },
      dateFormat: "DD/MM/YYYY",
      positiveIsSpending: false,
    })
    expect(savedColumns(["Tanggal", "Keterangan", "Jumlah"], { ...format, type: null })?.map.type).toBeNull()
  })
  it("gives up when a header is missing or there twice", () => {
    expect(savedColumns(["Tanggal", "Keterangan", "Jumlah"], format)).toBeNull()
    expect(savedColumns(["Tanggal", "Keterangan", "Jumlah", "Jumlah", "DB/CR"], format)).toBeNull()
  })
})

describe("guessCategory (FN-12)", () => {
  const payees: StatementHints["payees"] = [
    { id: "go", name: "Go", categoryId: "games", kind: "expense" },
    { id: "gojek", name: "Gojek", categoryId: "transport", kind: "expense" },
    { id: "gojek-food", name: "Gojek Food", categoryId: "food", kind: "expense" },
    { id: "new", name: "Alfamart", categoryId: null, kind: null },
  ]
  const history: StatementHints["history"] = [
    { text: cleanDescription("TRSF 0112  Alfamart 88"), type: "expense", categoryId: "shopping" },
    { text: cleanDescription("Refund 1"), type: "expense", categoryId: "fees" },
    { text: cleanDescription("Refund 1"), type: "income", categoryId: "other-income" },
  ]
  const guess = (text: string, type: "income" | "expense" = "expense") => guessCategory(text, type, payees, history)

  it("matches a payee's whole name, longest first", () => {
    expect(guess("QRIS GOJEK*123 Jakarta")).toEqual({ categoryId: "transport", payeeId: "gojek" })
    expect(guess("gojek  food 99")).toEqual({ categoryId: "food", payeeId: "gojek-food" })
    expect(guess("Good Coffee")).toEqual({ categoryId: null, payeeId: null })
  })
  it("uses the same description without its numbers, also for a payee without a category", () => {
    expect(guess("trsf 0512 Alfamart 91")).toEqual({ categoryId: "shopping", payeeId: "new" })
    expect(guess("Refund 2027")).toEqual({ categoryId: "fees", payeeId: null })
  })
  it("never gives income an expense category", () => {
    expect(guess("Gojek refund", "income")).toEqual({ categoryId: null, payeeId: "gojek" })
    expect(guess("Refund 7", "income").categoryId).toBe("other-income")
  })
})
