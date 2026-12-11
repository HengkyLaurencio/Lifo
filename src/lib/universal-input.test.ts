import { describe, expect, it } from "vitest"
import { detectKind, pickAccount, pickCategory } from "./universal-input"

const today = "2026-12-08" // a Tuesday

describe("detectKind (CX-06)", () => {
  it.each([
    ["25k lunch", "transaction", { amount: 25000, rest: "lunch", income: false, category: "food" }],
    ["lunch 25000", "transaction", { amount: 25000, rest: "lunch" }],
    ["groceries 150k+45k", "transaction", { amount: 195000, rest: "groceries", category: "food" }],
    ["rp 50.000 parking", "transaction", { amount: 50000, rest: "parking", category: "other" }],
    ["25k kopi", "transaction", { amount: 25000, rest: "kopi", income: false, category: "food" }],
    ["30k gojek", "transaction", { category: "transport" }],
    ["netflix 186k", "transaction", { category: "subscriptions" }],
    ["pulsa 100k", "transaction", { category: "bills" }],
    ["+5jt gaji", "transaction", { amount: 5_000_000, rest: "gaji", income: true, category: "salary" }],
    ["+200k refund", "transaction", { amount: 200_000, income: true, category: "other" }],
    ["meeting friday 2pm", "event", { date: "2026-12-11", time: "14:00", rest: "meeting" }],
    ["meeting besok 14:00", "event", { date: "2026-12-09", time: "14:00", rest: "meeting" }],
    ["class today 9am", "event", { date: "2026-12-08", time: "09:00", rest: "class" }],
    ["revise chapter 3 tomorrow", "task", { date: "2026-12-09", title: "revise chapter 3" }],
    ["beli susu besok", "task", { date: "2026-12-09", title: "beli susu" }],
    ["buy milk", "task", { date: "2026-12-08", title: "buy milk" }],
    ["call mom 7pm", "task", { date: "2026-12-08", time: "19:00" }],
    ["note: idea for the app", "note", { rest: "idea for the app" }],
  ] as const)("%s", (text, kind, extra) => expect(detectKind(text, today)).toMatchObject({ kind, ...extra }))

  it("follows the type the user picked", () => {
    expect(detectKind("lunch with bob", today, "transaction")).toMatchObject({ kind: "transaction", amount: null, category: "food" })
    expect(detectKind("25k lunch", today, "task")).toMatchObject({ kind: "task", rest: "25k lunch" })
    expect(detectKind("dinner tomorrow", today, "event")).toMatchObject({ kind: "event", date: "2026-12-09", time: null })
    expect(detectKind("buy milk", today, "note")).toMatchObject({ kind: "note", rest: "buy milk" })
  })
})

describe("pickCategory", () => {
  const cats = [
    { name: "Bills", kind: "expense" },
    { name: "Food", kind: "expense" },
    { name: "Other", kind: "expense" },
    { name: "Bonus", kind: "income" },
    { name: "Salary", kind: "income" },
  ]
  it("matches by name, else Other or the first income category", () => {
    expect(pickCategory(cats, "food", false)?.name).toBe("Food")
    expect(pickCategory(cats, "transport", false)?.name).toBe("Other")
    expect(pickCategory(cats, "salary", true)?.name).toBe("Salary")
    expect(pickCategory(cats, "other", true)?.name).toBe("Bonus")
  })
})

describe("pickAccount", () => {
  const ws = [
    { id: "b", type: "bank" },
    { id: "c", type: "cash" },
    { id: "e", type: "ewallet" },
  ]
  it("prefers the last used, then cash (expense) or bank (income)", () => {
    expect(pickAccount(ws, false, "e")?.id).toBe("e")
    expect(pickAccount(ws, false, "gone")?.id).toBe("c")
    expect(pickAccount(ws, true, null)?.id).toBe("b")
    expect(pickAccount([{ id: "e", type: "ewallet" }], true, null)?.id).toBe("e")
  })
})
