import { describe, expect, it } from "vitest"
import { reviewTitle, reviewWeek, showReview } from "./review"

// Dec 20, 2026 is a Sunday
describe("which week to review (TY-19)", () => {
  it.each([
    ["Monday week, last day", "2026-12-20", 1, "2026-12-14"],
    ["Monday week, first day", "2026-12-21", 1, "2026-12-14"],
    ["Monday week, midweek", "2026-12-23", 1, "2026-12-14"],
    ["Sunday week, last day", "2026-12-19", 7, "2026-12-13"],
    ["Sunday week, first day", "2026-12-20", 7, "2026-12-13"],
  ])("%s", (_, today, start, week) => expect(reviewWeek(today, start)).toBe(week))

  it("the card shows from the last day through the second day of the next week, until it is reviewed", () => {
    const on = (d: string, reviewed: string | null = null) => showReview(`2026-12-${d}`, 1, reviewed)
    expect(["19", "20", "21", "22", "23"].map((d) => on(d))).toEqual([false, true, true, true, false])
    expect(on("21", "2026-12-14")).toBe(false)
    expect(on("21", "2026-12-07")).toBe(true)
  })

  it("names the week", () => {
    expect(reviewTitle("2026-12-14")).toBe("Weekly review · Dec 14 – 20")
    expect(reviewTitle("2026-12-28")).toBe("Weekly review · Dec 28 – Jan 3")
  })
})
