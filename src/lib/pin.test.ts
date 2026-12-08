import { describe, expect, it } from "vitest"
import { lockState, pinFailureOutcome, pinSchema } from "./pin"

describe("pinSchema", () => {
  it.each(["482915", "102938", "000123", "135790"])("menerima %s", (p) => {
    expect(pinSchema.safeParse(p).success).toBe(true)
  })
  it.each(["111111", "000000", "123456", "456789", "987654", "12345", "1234567", "12a456", ""])("menolak %s", (p) => {
    expect(pinSchema.safeParse(p).success).toBe(false)
  })
})

describe("pinFailureOutcome", () => {
  it("1–4 salah: sisa percobaan", () => {
    expect(pinFailureOutcome(1)).toEqual({ endSession: false, message: "PIN salah. 9 percobaan lagi sebelum keluar." })
  })
  it("salah ke-5: pesan kunci", () => {
    expect(pinFailureOutcome(5).message).toMatch(/5 menit/)
    expect(pinFailureOutcome(5).endSession).toBe(false)
  })
  it("salah ke-6–9: tetap masuk", () => {
    expect(pinFailureOutcome(9).endSession).toBe(false)
  })
  it("salah ke-10 (atau lebih, dari percobaan paralel): sesi diakhiri", () => {
    expect(pinFailureOutcome(10).endSession).toBe(true)
    expect(pinFailureOutcome(13).endSession).toBe(true)
  })
})

describe("lockState", () => {
  const now = new Date("2026-12-08T10:00:00Z")
  const ago = (s: number) => new Date(now.getTime() - s * 1000)
  it("tanpa PIN", () => {
    expect(lockState({ hasPin: false, unlockedAt: null, lastSeenAt: null, now })).toBe("no-pin")
  })
  it("belum pernah dibuka", () => {
    expect(lockState({ hasPin: true, unlockedAt: null, lastSeenAt: ago(1), now })).toBe("locked")
  })
  it("aktif < 1 menit lalu: terbuka", () => {
    expect(lockState({ hasPin: true, unlockedAt: ago(600), lastSeenAt: ago(59), now })).toBe("unlocked")
  })
  it("≥ 1 menit tanpa aktivitas: terkunci", () => {
    expect(lockState({ hasPin: true, unlockedAt: ago(600), lastSeenAt: ago(60), now })).toBe("locked")
  })
})
