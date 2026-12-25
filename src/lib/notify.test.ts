import { describe, expect, it } from "vitest"
import { heldUntil, inQuietHours, notificationHref, quietEndsAt, remindsAbout, reminderAt, stripMoney, summaryText } from "./notify"

describe("quiet hours", () => {
  it("wraps past midnight", () => {
    expect(inQuietHours("23:30", "22:00:00", "06:00:00")).toBe(true)
    expect(inQuietHours("05:59", "22:00", "06:00")).toBe(true)
    expect(inQuietHours("06:00", "22:00", "06:00")).toBe(false)
    expect(inQuietHours("21:59", "22:00", "06:00")).toBe(false)
  })
  it("handles a same-day window and an empty one", () => {
    expect(inQuietHours("13:00", "12:00", "14:00")).toBe(true)
    expect(inQuietHours("14:00", "12:00", "14:00")).toBe(false)
    expect(inQuietHours("03:00", "00:00", "00:00")).toBe(false)
  })
  it("finds when the current quiet period ends (Asia/Jakarta = UTC+7)", () => {
    // 23:30 local → 06:00 next day local = 23:00 UTC same day
    expect(quietEndsAt(new Date("2026-12-08T16:30:00Z"), "Asia/Jakarta", "22:00", "06:00").toISOString()).toBe("2026-12-08T23:00:00.000Z")
    // 02:00 local → 06:00 same day local
    expect(quietEndsAt(new Date("2026-12-08T19:00:00Z"), "Asia/Jakarta", "22:00", "06:00").toISOString()).toBe("2026-12-08T23:00:00.000Z")
  })
})

describe("lock-screen text", () => {
  it("removes money amounts", () => {
    expect(stripMoney("Spotify Premium IDR 54,990 is billed tomorrow")).toBe("Spotify Premium is billed tomorrow")
    expect(stripMoney("Rent −IDR 3.5M due")).toBe("Rent due")
    expect(stripMoney("Today, 2:00 PM · Room 204")).toBe("Today, 2:00 PM · Room 204")
  })
})

describe("notificationHref", () => {
  const n = (sourceType: string | null, sourceId: string | null = "42") => notificationHref({ sourceType, sourceId, scheduledFor: new Date("2026-12-08T01:00:00Z") })
  it("opens the item itself (NTF-06)", () => {
    expect(n("tasks")).toBe("/todo?open=42")
    expect(n("subscriptions")).toBe("/finance/subscriptions?open=42")
    expect(n("debts")).toBe("/finance/debts?open=42")
    expect(n("wallets")).toBe("/finance/accounts?open=42")
    // a repeating event: the occurrence the reminder was about
    expect(n("events")).toBe("/agenda?open=42&from=2026-12-08T01:00:00.000Z")
  })
  it("opens the page when there is no single item", () => {
    expect(n("budgets")).toBe("/finance/budgets")
    expect(n("summary")).toBe("/todo")
    expect(n("backup")).toBe("/settings#data")
    expect(n(null)).toBe("/")
  })
})

describe("summaryText (TY-11)", () => {
  it("says what is left and what was spent", () => {
    expect(summaryText(3, 120_000)).toBe("3 tasks still open · IDR 120,000 spent today")
    expect(summaryText(1, 0)).toBe("1 task still open")
    expect(summaryText(0, 25_000)).toBe("All of today's tasks are done · IDR 25,000 spent today")
    expect(summaryText(0, 0)).toBeNull()
  })
  it("loses the amount on a lock screen", () => {
    expect(stripMoney(summaryText(3, 120_000)!)).toBe("3 tasks still open · spent today")
  })
})

describe("heldUntil (NTF-01)", () => {
  it("is the end of quiet hours for a reminder that fell inside them", () => {
    // 22:30 and 03:00 in Jakarta wait for 06:00 (23:00Z); noon doesn't wait
    expect(heldUntil(new Date("2026-12-08T15:30:00Z"), "Asia/Jakarta", "22:00", "06:00").toISOString()).toBe("2026-12-08T23:00:00.000Z")
    expect(heldUntil(new Date("2026-12-08T20:00:00Z"), "Asia/Jakarta", "22:00", "06:00").toISOString()).toBe("2026-12-08T23:00:00.000Z")
    expect(heldUntil(new Date("2026-12-08T05:00:00Z"), "Asia/Jakarta", "22:00", "06:00").toISOString()).toBe("2026-12-08T05:00:00.000Z")
  })
})

describe("reminderAt (NTF-03)", () => {
  const at = (due: string, days: number, now: string) => {
    const r = reminderAt(due, days, new Date(now), "Asia/Jakarta")
    return r && [r.day, r.at.toISOString()]
  }
  it("is 8:00 AM the planned number of days before", () => expect(at("2026-12-11", 3, "2026-12-07T17:05:00Z")).toEqual(["2026-12-08", "2026-12-08T01:00:00.000Z"]))
  it("is the next 8:00 AM when that has passed", () => {
    expect(at("2026-12-11", 3, "2026-12-08T17:05:00Z")).toEqual(["2026-12-09", "2026-12-09T01:00:00.000Z"])
    expect(at("2026-12-09", 1, "2026-12-08T17:05:00Z")).toEqual(["2026-12-09", "2026-12-09T01:00:00.000Z"])
  })
  it("is nothing after 8:00 AM on the due day", () => expect(at("2026-12-09", 1, "2026-12-09T02:00:00Z")).toBeNull())
})

describe("remindsAbout (NTF-04): which bill a sent reminder was about", () => {
  // weekly bill, reminded 7 days before and on the day: Dec 8 is both
  it("tells this week's bill from the next one", () => {
    expect(remindsAbout({ day: "2026-12-08", body: "Gym IDR 50,000 is billed today" }, "2026-12-08", 7)).toBe(true)
    expect(remindsAbout({ day: "2026-12-08", body: "Gym IDR 50,000 is billed today" }, "2026-12-15", 7)).toBe(false)
    expect(remindsAbout({ day: "2026-12-08", body: "Gym IDR 50,000 is billed on Tue, Dec 15" }, "2026-12-15", 7)).toBe(true)
    expect(remindsAbout({ day: "2026-12-08", body: "Gym IDR 50,000 is billed on Tue, Dec 15" }, "2026-12-22", 7)).toBe(false)
  })
})
