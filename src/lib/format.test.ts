import { describe, expect, it } from "vitest"
import { formatLongDate, greeting, hourIn, initials } from "./format"

describe("greeting", () => {
  it.each([
    [4, "Selamat pagi"],
    [10, "Selamat pagi"],
    [11, "Selamat siang"],
    [15, "Selamat sore"],
    [18, "Selamat malam"],
    [3, "Selamat malam"],
  ])("jam %i → %s", (h, g) => expect(greeting(h)).toBe(g))
})

describe("zona waktu", () => {
  const d = new Date("2026-12-08T00:30:00Z") // 07.30 WIB
  it("hourIn Asia/Jakarta", () => expect(hourIn(d, "Asia/Jakarta")).toBe(7))
  it("tanggal panjang id-ID", () => expect(formatLongDate(d, "Asia/Jakarta")).toBe("Selasa, 8 Des 2026"))
})

describe("initials", () => {
  it("dua kata", () => expect(initials("Rina Kusuma")).toBe("RK"))
  it("satu kata", () => expect(initials("dimas")).toBe("DI"))
})
