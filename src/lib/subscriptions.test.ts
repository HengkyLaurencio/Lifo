import { describe, expect, it } from "vitest"
import { canConfirm, cycleLabel, dueChip, monthlyCost, nextBillingDate, reminderDates } from "./subscriptions"

describe("nextBillingDate", () => {
  it("moves one cycle from the billing date", () => {
    expect(nextBillingDate("2026-12-10", "month", 1, 10)).toBe("2027-01-10")
    expect(nextBillingDate("2026-12-10", "week", 1, 10)).toBe("2026-12-17")
    expect(nextBillingDate("2026-12-10", "week", 2, 10)).toBe("2026-12-24")
    expect(nextBillingDate("2026-12-10", "year", 1, 10)).toBe("2027-12-10")
    expect(nextBillingDate("2026-11-15", "month", 3, 15)).toBe("2027-02-15")
  })

  it("bills a subscription on the 31st on Feb 28/29, then back on the 31st", () => {
    expect(nextBillingDate("2027-01-31", "month", 1, 31)).toBe("2027-02-28")
    expect(nextBillingDate("2028-01-31", "month", 1, 31)).toBe("2028-02-29")
    expect(nextBillingDate("2027-02-28", "month", 1, 31)).toBe("2027-03-31")
    expect(nextBillingDate("2027-03-31", "month", 1, 31)).toBe("2027-04-30")
    expect(nextBillingDate("2028-02-29", "year", 1, 29)).toBe("2029-02-28")
  })
})

describe("monthlyCost", () => {
  it("adds up a mix of weekly, monthly and yearly cycles", () => {
    const total = Math.round(
      monthlyCost(54_990, "month", 1) + // Spotify
        monthlyCost(1_200_000, "year", 1) + // 100,000 / month
        monthlyCost(30_000, "week", 1) + // 130,000 / month
        monthlyCost(90_000, "month", 3), // 30,000 / month
    )
    expect(total).toBe(54_990 + 100_000 + 130_000 + 30_000)
  })
})

describe("chips and labels", () => {
  const today = "2026-12-08"
  it.each([
    ["2026-12-08", { label: "Today", tone: "danger" }],
    ["2026-12-07", { label: "Yesterday", tone: "danger" }],
    ["2026-12-05", { label: "3 days ago", tone: "danger" }],
    ["2026-12-04", { label: "Overdue", tone: "danger" }],
    ["2026-12-09", { label: "Tomorrow", tone: "peach" }],
    ["2026-12-12", { label: "in 4 days", tone: "peach" }],
    ["2026-12-16", null],
  ])("%s", (due, chip) => expect(dueChip(due, today)).toEqual(chip))

  it("offers Paid/Skip from 7 days before", () => {
    expect(canConfirm("2026-12-15", today)).toBe(true)
    expect(canConfirm("2026-12-16", today)).toBe(false)
    expect(canConfirm("2026-11-30", today)).toBe(true)
  })

  it("labels cycles and reminder days", () => {
    expect(cycleLabel("month", 1)).toBe("Monthly")
    expect(cycleLabel("week", 2)).toBe("Every 2 weeks")
    expect(reminderDates("2026-12-10", 1)).toEqual(["2026-12-09", "2026-12-10"])
    expect(reminderDates("2026-12-10", 0)).toEqual(["2026-12-10"])
  })
})
