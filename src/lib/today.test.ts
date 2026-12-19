import { describe, expect, it } from "vitest"
import { budgetGoal, cardOrder, percentChange, savingsGoal, weekChange, weekGoal } from "./today"

describe("weekGoal", () => {
  it("rounds the percent and picks a line by progress", () => {
    expect(weekGoal(7, 10, "Rina")).toMatchObject({ pct: 70, title: "Almost there, Rina.", sub: "7 of 10 tasks done, 1 more to your 80% goal." })
    expect(weekGoal(4, 5, "Rina").title).toBe("Goal reached, Rina.")
    expect(weekGoal(5, 5, "Rina").title).toBe("All done, Rina!")
    expect(weekGoal(1, 3, "Rina")).toMatchObject({ pct: 33, title: "One task at a time, Rina." })
  })
  it("handles a week without tasks", () => {
    expect(weekGoal(0, 0, "Rina")).toMatchObject({ pct: 0, sub: "No tasks due this week yet." })
  })
})

describe("cardOrder (TY-10)", () => {
  const ids = ["start", "attn", "tasks", "money", "goal", "upcoming", "plan"]
  it("uses the default order without a saved layout, and when an old layout only hid cards", () => {
    expect(cardOrder(ids, null)).toEqual(ids)
    expect(cardOrder(ids, { main: ["start", "attn", "plan", "tasks"], side: ["money", "goal", "upcoming"] })).toEqual(ids)
  })
  it("keeps the user's own order, from either format, and adds cards it doesn't know", () => {
    expect(cardOrder(ids, { main: ["tasks", "attn", "plan"], side: ["upcoming", "money"] })).toEqual(["tasks", "attn", "plan", "upcoming", "money", "start", "goal"])
    expect(cardOrder(ids, { main: ["money", "attn", "weekly"], side: [] })).toEqual(["money", "attn", "start", "tasks", "goal", "upcoming", "plan"])
  })
})

describe("percentChange", () => {
  it("compares with the previous value", () => {
    expect(percentChange(4_560_000, 4_071_429)).toBe(12)
    expect(percentChange(900, 1000)).toBe(-10)
    expect(percentChange(500, -1000)).toBe(150)
  })
  it("returns null without a previous value", () => {
    expect(percentChange(100, 0)).toBeNull()
  })
  it("returns null when the change is too large to mean anything", () => {
    expect(percentChange(9_989_100, 1_000)).toBeNull()
    expect(percentChange(9_000, 1_000)).toBe(800)
  })
})

describe("weekChange (TY-12)", () => {
  it("compares with the week before", () => {
    expect(weekChange(12, 8)).toEqual({ diff: 4, pct: 50 })
    expect(weekChange(300_000, 400_000)).toEqual({ diff: -100_000, pct: -25 })
  })
  it("has nothing to compare with an empty week", () => {
    expect(weekChange(5, 0)).toBeNull()
  })
})

describe("TY-14 goal kinds", () => {
  const fmt = (n: number) => `IDR ${n}`
  it("budget: share used, over at > 100%", () => {
    expect(budgetGoal(0, 0, "Rina").title).toBe("Set a budget, Rina.")
    expect(budgetGoal(500, 1000, "Rina", fmt)).toMatchObject({ pct: 50, title: "On budget, Rina.", sub: "IDR 500 of IDR 1000 spent this month." })
    expect(budgetGoal(950, 1000, "Rina", fmt).title).toBe("Careful, Rina.")
    expect(budgetGoal(1200, 1000, "Rina", fmt)).toMatchObject({ pct: 120, title: "Over budget, Rina." })
  })
  it("savings: never negative, reached at 100%", () => {
    expect(savingsGoal(-50, 1000, "Laptop", "Rina", fmt)).toMatchObject({ pct: 0, sub: "IDR 0 of IDR 1000 saved for Laptop." })
    expect(savingsGoal(600, 1000, "Laptop", "Rina", fmt).title).toBe("More than halfway, Rina.")
    expect(savingsGoal(1000, 1000, "Laptop", "Rina", fmt).title).toBe("Laptop reached, Rina!")
  })
})
