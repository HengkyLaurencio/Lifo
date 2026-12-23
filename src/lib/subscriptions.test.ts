import { describe, expect, it } from "vitest"
import { anchorDay, canConfirm, cycleLabel, dueChip, monthlyCost, nextBillingDate, passedDates, reminderDates, suggestSubscriptions, dueSoon } from "./subscriptions"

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

describe("suggestSubscriptions (SB-10)", () => {
  const row = (note: string | null, amount: number, occurredOn: string) => ({ note, amount, occurredOn, walletId: "w", categoryId: "c" })
  it("finds a monthly charge that is not a subscription yet", () => {
    const rows = [row("Netflix", 54_000, "2026-10-05"), row("Netflix", 54_000, "2026-11-05"), row(" netflix ", 54_000, "2026-12-05")]
    expect(suggestSubscriptions(rows, [], "2026-12-09")).toEqual([
      { name: "netflix", amount: 54_000, cycleUnit: "month", nextBillingDate: "2027-01-05", walletId: "w", categoryId: "c", times: 3 },
    ])
  })
  it("finds weekly ones and rolls the next date past today", () => {
    const rows = [row("Gym", 50_000, "2026-11-20"), row("Gym", 50_000, "2026-11-27")]
    expect(suggestSubscriptions(rows, [], "2026-12-09")[0]).toMatchObject({ cycleUnit: "week", nextBillingDate: "2026-12-11" })
  })
  it("skips irregular, one-off, unnamed and already covered spending", () => {
    const rows = [
      row("Coffee", 25_000, "2026-11-01"),
      row("Coffee", 25_000, "2026-11-12"),
      row("Spotify Premium", 54_990, "2026-10-08"),
      row("Spotify Premium", 54_990, "2026-11-08"),
      row(null, 10_000, "2026-10-01"),
      row(null, 10_000, "2026-11-01"),
      row("Laptop", 9_000_000, "2026-11-03"),
    ]
    expect(suggestSubscriptions(rows, ["spotify premium"], "2026-12-09")).toEqual([])
  })
})

describe("anchorDay (FIN-02)", () => {
  it("keeps the 31st when an edit doesn't change the date", () => {
    expect(anchorDay("2027-02-28", { date: "2027-02-28", day: 31 })).toBe(31)
    expect(anchorDay("2028-02-29", { date: "2028-02-29", day: 30 })).toBe(30)
  })
  it("follows a new date, and ignores a day that doesn't fit the date", () => {
    expect(anchorDay("2027-02-28")).toBe(28)
    expect(anchorDay("2027-03-15", { date: "2027-02-28", day: 31 })).toBe(15)
    expect(anchorDay("2027-03-15", { date: "2027-03-15", day: 9 })).toBe(15) // was weekly
    expect(anchorDay("2027-03-15", { date: "2027-03-15", day: null })).toBe(15)
  })
})

describe("dueSoon (FIN-16)", () => {
  const bill = { id: "a", name: "Rent", kind: "expense", status: "active", amount: 100, nextBillingDate: "2026-12-30" }
  it("lists active bills up to a week ahead, late ones first", () => {
    const subs = [bill, { ...bill, id: "b", name: "Wifi", nextBillingDate: "2027-01-20" }, { ...bill, id: "c", name: "Later", nextBillingDate: "2026-12-31" }]
    // Wifi still has an unpaid December bill
    expect(dueSoon(subs, [{ subscriptionId: "b", dueDate: "2026-12-20" }], "2026-12-23").map((b) => [b.name, b.due])).toEqual([
      ["Wifi", "2026-12-20"],
      ["Rent", "2026-12-30"],
    ])
  })
  it("leaves out income, transfers and paused bills", () =>
    expect(dueSoon([{ ...bill, kind: "income" }, { ...bill, kind: "transfer" }, { ...bill, status: "paused" }], [], "2026-12-30")).toEqual([]))
})

describe("passedDates (FIN-15)", () => {
  const rent = { nextBillingDate: "2026-10-31", cycleUnit: "month" as const, cycleCount: 1, billingAnchorDay: 31 }
  it("lists the dates before today and keeps the day of month", () =>
    expect(passedDates(rent, "2026-12-31")).toEqual({ passed: ["2026-10-31", "2026-11-30"], next: "2026-12-31" }))
  it("is empty for a date that hasn't passed", () => expect(passedDates(rent, "2026-10-31")).toEqual({ passed: [], next: "2026-10-31" }))
})
