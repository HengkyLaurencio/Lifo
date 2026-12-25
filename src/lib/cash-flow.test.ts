import { describe, expect, it } from "vitest"
import { cashFlow, type MoneyAhead, safeToSpend, upcoming } from "./cash-flow"

const today = "2026-12-10"
const wallet = (o: Partial<MoneyAhead["wallets"][number]> = {}) => ({ id: "cash", name: "Cash", type: "cash" as const, balance: 1_000_000, dueDay: null, archivedAt: null, ...o })
const card = (o: Partial<MoneyAhead["wallets"][number]> = {}) => wallet({ id: "card", name: "BCA Card", type: "credit", balance: -200_000, dueDay: 20, ...o })
const item = (o: Partial<MoneyAhead["items"][number]> = {}) => {
  const date = o.nextBillingDate ?? "2026-12-15"
  return {
    id: "rent", name: "Rent", kind: "expense" as const, status: "active", amount: 100_000, cycleUnit: "month" as const, cycleCount: 1,
    billingAnchorDay: Number(date.slice(8)), nextBillingDate: date, walletId: "cash", toWalletId: null, ...o,
  }
}
const salary = (date: string, o: Partial<MoneyAhead["items"][number]> = {}) => item({ id: "salary", name: "Salary", kind: "income", amount: 5_000_000, nextBillingDate: date, ...o })
const charge = (dueDate: string, status = "pending", amount = 100_000) => ({ subscriptionId: "rent", dueDate, amount, status })
const debt = (dueDate: string | null, direction = "i_owe") => ({ id: "d", person: "Budi", direction, left: 50_000, dueDate })
const ahead = (o: Partial<MoneyAhead> = {}): MoneyAhead => ({ wallets: [wallet()], items: [], charges: [], debts: [], goals: [], ...o })
const dues = (...a: Parameters<typeof upcoming>) => upcoming(...a).map((m) => m.due)

describe("upcoming", () => {
  it("keeps the 31st through short months", () => {
    expect(dues([item({ nextBillingDate: "2027-01-31" })], [], "2027-01-15", "2027-04-30")).toEqual(["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30"])
  })

  it("steps weekly and yearly items", () => {
    expect(dues([item({ cycleUnit: "week", cycleCount: 2 })], [], today, "2027-01-15")).toEqual(["2026-12-15", "2026-12-29", "2027-01-12"])
    expect(dues([item({ cycleUnit: "year" })], [], today, "2027-01-15")).toEqual(["2026-12-15"])
  })

  it("counts overdue charges today with their own amount, and the next one on its date", () => {
    const rows = upcoming([item()], [charge("2026-11-15", "pending", 90_000), charge("2026-10-15", "pending", 80_000)], today, "2026-12-31")
    expect(rows.map((m) => [m.due, m.date, m.amount])).toEqual([
      ["2026-10-15", today, 80_000],
      ["2026-11-15", today, 90_000],
      ["2026-12-15", "2026-12-15", 100_000],
    ])
  })

  it("counts a date with a charge once, and not at all when it is paid or skipped", () => {
    expect(dues([item()], [charge("2026-12-15")], today, "2026-12-31")).toEqual(["2026-12-15"])
    expect(dues([item()], [charge("2026-12-15", "paid")], today, "2027-01-31")).toEqual(["2027-01-15"])
    expect(dues([item()], [charge("2026-12-15", "skipped")], today, "2026-12-31")).toEqual([])
  })

  it("leaves out paused items with their charges, and charges after the end", () => {
    expect(dues([item({ status: "paused" })], [charge("2026-11-15")], today, "2026-12-31")).toEqual([])
    expect(dues([item({ nextBillingDate: "2027-01-15" })], [charge("2027-01-15")], today, "2026-12-31")).toEqual([])
  })
})

describe("safeToSpend", () => {
  it("subtracts bills, cards, debts and goals", () => {
    const s = safeToSpend(
      ahead({
        wallets: [wallet(), card(), card({ id: "paid", balance: 30_000 })],
        items: [item(), item({ id: "music", walletId: "card", amount: 10_000 }), item({ id: "save", kind: "transfer", toWalletId: "bank" })],
        debts: [debt("2026-12-01"), debt("2027-01-01"), debt(null), debt("2026-12-12", "owed_to_me")],
        goals: [{ walletId: "cash", saved: 300_000 }, { walletId: "cash", saved: -5_000 }],
      }),
      today,
    )
    expect(s).toEqual({ money: 1_000_000, bills: 110_000, cards: 200_000, debts: 50_000, goals: 300_000, total: 340_000, until: "2026-12-31", income: null })
  })

  it("lasts until the next income after today, at most 31 days ahead", () => {
    const until = (...dates: string[]) => safeToSpend(ahead({ items: dates.map((d) => salary(d, { cycleUnit: "year" })) }), today).until
    expect(until()).toBe("2026-12-31")
    expect(until("2026-12-11")).toBe("2026-12-11")
    expect(until("2027-01-10")).toBe("2027-01-10")
    expect(until("2027-01-11")).toBe("2026-12-31")
    expect(until("2026-12-10")).toBe("2026-12-31")
    expect(until("2027-01-05", "2026-12-20")).toBe("2026-12-20")
  })

  it("takes neither late nor paused income as the horizon", () => {
    const late = { subscriptionId: "salary", dueDate: "2026-12-05", amount: 5_000_000, status: "pending" }
    expect(safeToSpend(ahead({ items: [salary("2027-01-25")], charges: [late] }), today)).toMatchObject({ until: "2026-12-31", total: 1_000_000 })
    expect(safeToSpend(ahead({ items: [salary("2026-12-20", { status: "paused" })] }), today).until).toBe("2026-12-31")
  })

  it("leaves out bills after the horizon and goes below zero", () => {
    const s = safeToSpend(ahead({ items: [salary("2026-12-11"), item({ nextBillingDate: "2026-12-11", amount: 1_200_000 }), item({ id: "b", nextBillingDate: "2026-12-12" })] }), today)
    expect(s).toMatchObject({ bills: 1_200_000, total: -200_000, income: "Salary" })
  })

  it("ignores archived accounts and the goals in them", () => {
    const s = safeToSpend(
      ahead({
        wallets: [wallet(), wallet({ id: "old", archivedAt: new Date() }), card()],
        goals: [{ walletId: "old", saved: 400_000 }, { walletId: "card", saved: 1 }, { walletId: null, saved: 1 }],
      }),
      today,
    )
    expect(s).toMatchObject({ money: 1_000_000, goals: 0 })
  })
})

describe("cashFlow", () => {
  it("follows the balance for 30 days and finds the lowest", () => {
    const f = cashFlow(ahead({ items: [item({ amount: 700_000 }), salary("2026-12-25")], debts: [debt("2026-12-01")] }), today)
    expect(f.days).toHaveLength(31)
    expect(f.days[0]).toEqual({ date: today, balance: 950_000 })
    expect(f.days.at(-1)).toEqual({ date: "2027-01-09", balance: 5_250_000 })
    expect(f.lowest).toEqual({ date: "2026-12-15", balance: 250_000 })
    expect(f.moves.map((m) => [m.name, m.due, m.date, m.amount])).toEqual([
      ["Pay back Budi", "2026-12-01", today, -50_000],
      ["Rent", "2026-12-15", "2026-12-15", -700_000],
      ["Salary", "2026-12-25", "2026-12-25", 5_000_000],
    ])
  })

  it("pays a card's debt on its due day, not the bills charged to it", () => {
    const f = cashFlow(ahead({ wallets: [wallet(), card()], items: [item({ walletId: "card" })] }), today)
    expect(f.moves.map((m) => [m.name, m.date, m.amount])).toEqual([["Pay BCA Card", "2026-12-20", -200_000]])
    expect(f.leftOut).toEqual([])
  })

  it("names a card without a due day instead of counting it", () => {
    const f = cashFlow(ahead({ wallets: [wallet(), card({ dueDay: null }), card({ id: "x", balance: 0, dueDay: null })] }), today)
    expect(f).toMatchObject({ moves: [], leftOut: ["BCA Card"], lowest: { date: today, balance: 1_000_000 } })
  })

  it("counts a transfer only when it leaves or enters these accounts, and a card payment once", () => {
    const wallets = [wallet(), wallet({ id: "bank", balance: 0 }), wallet({ id: "old", archivedAt: new Date() }), card(), card({ id: "nodue", dueDay: null })]
    const amounts = (walletId: string, toWalletId: string) =>
      cashFlow(ahead({ wallets, items: [item({ kind: "transfer", walletId, toWalletId })] }), today).moves.filter((m) => m.name === "Rent").map((m) => m.amount)
    expect(amounts("cash", "bank")).toEqual([])
    expect(amounts("cash", "old")).toEqual([-100_000])
    expect(amounts("old", "cash")).toEqual([100_000])
    expect(amounts("cash", "card")).toEqual([])
    expect(amounts("cash", "nodue")).toEqual([-100_000])
  })

  it("goes below zero", () => {
    expect(cashFlow(ahead({ items: [item({ amount: 1_500_000 })] }), today).lowest).toEqual({ date: "2026-12-15", balance: -500_000 })
  })
})
