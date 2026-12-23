import { describe, expect, it } from "vitest"
import { addMonths, amountValue, budgetLines, goalAccountLocked, reportLines, settlementChange, statementPeriod, typeAmount, budgetProgress, crossedThreshold, donutSegments, formatIDR, formatIDRCompact, evalAmount, groupDigits, netWorth, monthEnd, monthOf, monthParam, parseAmount } from "./finance"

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
  it("has one Other, also when a category has that name (FIN-17)", () => {
    const { segments } = donutSegments([
      { name: "Other", amount: 500 },
      { name: "Food", amount: 300 },
      { name: "Bills", amount: 100 },
      { name: "Fun", amount: 60 },
      { name: "Pets", amount: 40 },
    ])
    expect(segments.map((s) => [s.name, s.amount])).toEqual([["Food", 300], ["Bills", 100], ["Fun", 60], ["Other", 540]])
  })
  it("is empty without spending", () => expect(donutSegments([]).segments).toEqual([]))
})

describe("monthParam (FIN-17)", () => {
  it("falls back for a month that doesn't exist", () => {
    expect(monthParam("2026-12", "2026-01-01")).toBe("2026-12-01")
    for (const v of ["2026-13", "2026-00", "2026-1", undefined, ["2026-12"]]) expect(monthParam(v, "2026-01-01")).toBe("2026-01-01")
  })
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
})

describe("typing an amount key by key (FIN-01)", () => {
  const type = (keys: string, start = "") => [...keys].reduce((text, k) => typeAmount(text, text + k), start)
  it.each([
    ["1.5jt", "1.5jt", 1_500_000],
    ["1,5jt", "1,5jt", 1_500_000],
    ["0.5jt", "0.5jt", 500_000],
    ["12.5k", "12.5k", 12_500],
    ["10rb", "10rb", 10_000],
    ["1juta", "1juta", 1_000_000],
    ["25k+12.5k", "25k+12.5k", 37_500],
    ["25000", "25,000", 25_000],
    ["1.500.000", "1,500,000", 1_500_000],
    ["1.5", "1.5", null], // no unit yet: never 15, never 2
    ["10r", "10r", null],
    ["", "", null],
  ])("%s", (keys, text, value) => {
    expect(type(keys)).toBe(text)
    expect(amountValue(type(keys))).toBe(value)
  })
  it("regroups after a digit is added or removed", () => {
    expect(typeAmount("25,000", "25,00")).toBe("2,500")
    expect(typeAmount("25,000", "25,000000")).toBe("25,000,000")
    expect(typeAmount("25,000", "215,000")).toBe("215,000")
    expect(typeAmount("1,000", "")).toBe("")
  })
  it("reads pasted amounts, also over an old one", () => {
    expect(amountValue(typeAmount("", "25,000.00"))).toBe(25_000)
    expect(typeAmount("", "IDR 25,000")).toBe("25,000")
    expect(amountValue(typeAmount("25,000", "1,5jt"))).toBe(1_500_000)
    expect(amountValue(typeAmount("25,000", "1,5"))).toBeNull()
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

describe("goalAccountLocked (FIN-07)", () => {
  it("keeps the account once money was moved for the goal", () => {
    expect(goalAccountLocked("a", "b", true)).toBe(true)
    expect(goalAccountLocked("a", "b", false)).toBe(false)
    expect(goalAccountLocked("a", "a", true)).toBe(false)
    expect(goalAccountLocked(null, "b", true)).toBe(false) // its account is gone: any new one is better
  })
})

describe("reportLines (FIN-12)", () => {
  const t = { occurredOn: "2026-12-01", type: "expense", amount: 50_000, categoryName: "Food", walletName: "Cash", toWalletName: null, note: null, payee: "Indomaret", splits: null }
  it("has the payee, and one line per split part that adds up to the amount", () => {
    expect(reportLines([t])).toEqual([{ date: "2026-12-01", type: "expense", amount: 50_000, category: "Food", account: "Cash", to_account: "", note: "", payee: "Indomaret" }])
    const split = reportLines([{ ...t, splits: [{ name: "Food", amount: 30_000 }, { name: "Home", amount: 20_000 }] }])
    expect(split.map((l) => [l.category, l.amount, l.payee])).toEqual([["Food", 30_000, "Indomaret"], ["Home", 20_000, "Indomaret"]])
  })
})

describe("settlementChange (FIN-08)", () => {
  const d = (amount: number, paid: number) => ({ amount, paid })
  it("settles when a change makes it fully paid", () => {
    expect(settlementChange(d(100, 60), d(100, 100))).toBe(true)
    expect(settlementChange(d(100, 60), d(60, 60))).toBe(true)
    // reopened by hand while fully paid, then paid some more
    expect(settlementChange(d(100, 100), d(100, 110))).toBe(true)
  })
  it("reopens when a fully paid debt no longer is", () => {
    expect(settlementChange(d(100, 100), d(100, 40))).toBe(false)
    expect(settlementChange(d(100, 100), d(150, 100))).toBe(false)
  })
  it("leaves the user's own choice alone", () => {
    expect(settlementChange(d(100, 0), d(100, 0))).toBeNull() // settled by hand, note edited
    expect(settlementChange(d(100, 40), d(100, 20))).toBeNull() // settled by hand with part of it paid
    expect(settlementChange(d(100, 100), d(100, 100))).toBeNull() // reopened by hand
  })
})

describe("budgetLines (FIN-11)", () => {
  const line = { type: "expense", categoryId: "food", occurredOn: "2026-12-05" }
  it("is each expense category and month once", () => {
    expect(budgetLines([line, { ...line, occurredOn: "2026-12-31" }, { ...line, occurredOn: "2027-01-01" }, { ...line, categoryId: "home" }])).toEqual([
      { categoryId: "food", month: "2026-12-01" },
      { categoryId: "food", month: "2027-01-01" },
      { categoryId: "home", month: "2026-12-01" },
    ])
  })
  it("leaves out income and transfers", () =>
    expect(budgetLines([{ ...line, type: "income" }, { ...line, type: "transfer", categoryId: null }])).toEqual([]))
  it("takes every part of a split, not only the first", () =>
    expect(budgetLines([{ ...line, splits: [{ categoryId: "food" }, { categoryId: "home" }] }]).map((l) => l.categoryId)).toEqual(["food", "home"]))
})

describe("statementPeriod (FN-18)", () => {
  it.each([
    ["2026-12-23", 20, "2026-11-21", "2026-12-20"],
    ["2026-12-20", 20, "2026-11-21", "2026-12-20"], // the statement day itself closes the period
    ["2026-12-19", 20, "2026-10-21", "2026-11-20"],
    ["2027-01-05", 25, "2026-11-26", "2026-12-25"],
    ["2027-03-01", 31, "2027-02-01", "2027-02-28"], // a short month closes on its last day
  ])("on %s with day %i", (today, day, from, to) => expect(statementPeriod(today, day)).toEqual({ from, to }))
})

describe("netWorth (FN-21)", () => {
  it("is what you have minus what you owe over all accounts", () =>
    expect(netWorth([{ balance: 500 }, { balance: -200 }, { balance: 0 }])).toEqual({ assets: 500, owed: 200, net: 300 }))
  it("counts open debts as money you owe (FIN-04)", () => expect(netWorth([{ balance: 500 }, { balance: -200 }], 150)).toEqual({ assets: 500, owed: 350, net: 150 }))
})
