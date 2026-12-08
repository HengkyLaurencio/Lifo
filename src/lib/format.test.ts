import { describe, expect, it } from "vitest"
import { formatDateTime, formatLongDate, greeting, hourIn, initials } from "./format"

describe("greeting", () => {
  it.each([
    [4, "Good morning"],
    [11, "Good morning"],
    [12, "Good afternoon"],
    [17, "Good afternoon"],
    [18, "Good evening"],
    [3, "Good evening"],
  ])("hour %i → %s", (h, g) => expect(greeting(h)).toBe(g))
})

describe("time zone", () => {
  const d = new Date("2026-12-08T00:30:00Z") // 07:30 in Jakarta
  it("hourIn Asia/Jakarta", () => expect(hourIn(d, "Asia/Jakarta")).toBe(7))
  it("long date en-US", () => expect(formatLongDate(d, "Asia/Jakarta")).toBe("Tuesday, Dec 8, 2026"))
  it("date + time en-US", () => expect(formatDateTime(d, "Asia/Jakarta")).toBe("Dec 8, 7:30 AM"))
})

describe("initials", () => {
  it("two words", () => expect(initials("Rina Kusuma")).toBe("RK"))
  it("one word", () => expect(initials("dimas")).toBe("DI"))
})
