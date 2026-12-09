import { describe, expect, it } from "vitest"
import { percentChange, weekChange, weekGoal } from "./today"

describe("weekGoal", () => {
  it("rounds the percent and picks a line by progress", () => {
    expect(weekGoal(7, 10, "Rina")).toMatchObject({ pct: 70, title: "Almost there, Rina." })
    expect(weekGoal(4, 5, "Rina").title).toBe("Goal reached, Rina.")
    expect(weekGoal(5, 5, "Rina").title).toBe("All done, Rina!")
    expect(weekGoal(1, 3, "Rina")).toMatchObject({ pct: 33, title: "One task at a time, Rina." })
  })
  it("handles a week without tasks", () => {
    expect(weekGoal(0, 0, "Rina")).toMatchObject({ pct: 0, sub: "No tasks due this week yet." })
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
