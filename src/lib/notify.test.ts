import { describe, expect, it } from "vitest"
import { inQuietHours, notificationHref, quietEndsAt, stripMoney, summaryText } from "./notify"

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
  it("maps sources to modules", () => {
    expect(notificationHref("tasks")).toBe("/todo")
    expect(notificationHref("subscriptions")).toBe("/finance/subscriptions")
    expect(notificationHref(null)).toBe("/")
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
