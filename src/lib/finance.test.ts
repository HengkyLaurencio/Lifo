import { describe, expect, it } from "vitest"
import { addMonths, budgetProgress, crossedThreshold, donutSegments, formatIDR, formatIDRCompact, evalAmount, groupDigits, isAmountExpression, monthEnd, monthOf, parseAmount } from "./finance"

describe("money", () => {
  it("formats rupiah", () => {
    expect(formatIDR(168500)).toBe("IDR 168,500")
    expect(formatIDR(-25000)).toBe("−IDR 25,000")
    expect(formatIDRCompact(3_240_000)).toBe("IDR 3.24M")
    expect(formatIDRCompact(640_000)).toBe("IDR 640K")
    expect(formatIDRCompact(223_490)).toBe("IDR 223K")
  })
  it("parses keypad text", () => {
    expect(parseAmount("25,000")).toBe(25000)
    expect(parseAmount("IDR 0")).toBeNull()
    expect(parseAmount("")).toBeNull()
    expect(parseAmount("1".repeat(16))).toBeNull()
    expect(groupDigits(1234567)).toBe("1,234,567")
  })
})

describe("months", () => {
  it("moves across years and month ends", () => {
    expect(monthOf("2026-12-08")).toBe("2026-12-01")
    expect(addMonths("2026-12-01", 1)).toBe("2027-01-01")
    expect(addMonths("2026-12-01", -5)).toBe("2026-07-01")
    expect(monthEnd("2027-02-01")).toBe("2027-02-28")
    expect(monthEnd("2026-12-01")).toBe("2026-12-31")
  })
})

describe("donutSegments", () => {
  it("keeps three largest and folds the rest into Other", () => {
    const { total, segments } = donutSegments([
      { name: "Transport", amount: 220 },
      { name: "Food", amount: 380 },
      { name: "Bills", amount: 100 },
      { name: "Shopping", amount: 180 },
      { name: "Fun", amount: 120 },
    ])
    expect(total).toBe(1000)
    expect(segments.map((s) => [s.name, s.pct])).toEqual([
      ["Food", 38],
      ["Transport", 22],
      ["Shopping", 18],
      ["Other", 22],
    ])
  })
  it("percentages always add up to 100", () => {
    const { segments } = donutSegments([
      { name: "A", amount: 1 },
      { name: "B", amount: 1 },
      { name: "C", amount: 1 },
    ])
    expect(segments.reduce((s, x) => s + x.pct, 0)).toBe(100)
  })
  it("is empty without spending", () => expect(donutSegments([]).segments).toEqual([]))
})

describe("budgetProgress", () => {
  it("turns over past 100%", () => {
    expect(budgetProgress(640_000, 800_000)).toEqual({ pct: 80, over: false, left: 160_000 })
    expect(budgetProgress(900_000, 800_000)).toMatchObject({ pct: 113, over: true })
  })
})

describe("budget alerts (FN-11)", () => {
  it.each([
    [0, 79_999, 100_000, null],
    [0, 80_000, 100_000, 80],
    [79_000, 85_000, 100_000, 80],
    [85_000, 99_000, 100_000, null],
    [85_000, 100_000, 100_000, 100],
    [10_000, 150_000, 100_000, 100],
    [120_000, 130_000, 100_000, null],
    [90_000, 50_000, 100_000, null],
  ])("%i → %i of %i", (before, after, limit, want) => expect(crossedThreshold(before, after, limit)).toBe(want))
})

describe("evalAmount (FN-14)", () => {
  it.each([
    ["25000", 25000],
    ["25,000", 25000],
    ["100.000", 100000],
    ["25k", 25000],
    ["25rb", 25000],
    ["1.5jt", 1500000],
    ["1,5jt", 1500000],
    ["2m", 2000000],
    ["25k+12.5k", 37500],
    ["25000 + 12000", 37000],
    ["100k-25k", 75000],
    ["3x15000", 45000],
    ["2×12.5k+5k", 30000],
    ["Rp 50.000", 50000],
  ])("%s", (text, n) => expect(evalAmount(text)).toBe(n))

  it.each(["", "abc", "25k+", "10k-20k", "0", "1..5", "5/2"])("rejects %j", (text) => expect(evalAmount(text)).toBeNull())

  it("knows a calculation from a plain number", () => {
    expect(isAmountExpression("25,000")).toBe(false)
    expect(isAmountExpression("25k")).toBe(true)
    expect(isAmountExpression("20000+5000")).toBe(true)
  })
})

describe("nextDayOfMonth", () => {
  it("finds the next due date, clamped to short months", async () => {
    const { nextDayOfMonth } = await import("./finance")
    expect(nextDayOfMonth("2026-12-09", 25)).toBe("2026-12-25")
    expect(nextDayOfMonth("2026-12-09", 9)).toBe("2026-12-09")
    expect(nextDayOfMonth("2026-12-09", 5)).toBe("2027-01-05")
    expect(nextDayOfMonth("2027-01-31", 30)).toBe("2027-02-28")
    expect(nextDayOfMonth("2028-02-01", 31)).toBe("2028-02-29")
  })
})
