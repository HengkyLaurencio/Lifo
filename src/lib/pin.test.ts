import { describe, expect, it } from "vitest"
import { lockState, pinFailureOutcome, pinSchema } from "./pin"

describe("pinSchema", () => {
  it.each(["482915", "102938", "000123", "135790", "112233"])("accepts %s", (p) => {
    expect(pinSchema.safeParse(p).success).toBe(true)
  })
  it.each(["111111", "000000", "123456", "456789", "987654", "12345", "1234567", "12a456", ""])("rejects %s", (p) => {
    expect(pinSchema.safeParse(p).success).toBe(false)
  })
})

describe("pinFailureOutcome", () => {
  it("1–4 wrong: attempts left", () => {
    expect(pinFailureOutcome(1)).toEqual({ endSession: false, message: "Wrong PIN. 9 attempts left before sign-out." })
    expect(pinFailureOutcome(9).message).toBe("Wrong PIN. 1 attempt left before sign-out.")
  })
  it("5th wrong: lock message", () => {
    expect(pinFailureOutcome(5).message).toMatch(/5 minutes/)
    expect(pinFailureOutcome(5).endSession).toBe(false)
  })
  it("6th–9th wrong: still signed in", () => {
    expect(pinFailureOutcome(9).endSession).toBe(false)
  })
  it("10th wrong (or more, from parallel attempts): session ends", () => {
    expect(pinFailureOutcome(10).endSession).toBe(true)
    expect(pinFailureOutcome(13).endSession).toBe(true)
  })
})

describe("lockState", () => {
  const now = new Date("2026-12-08T10:00:00Z")
  const ago = (s: number) => new Date(now.getTime() - s * 1000)
  it("no PIN yet", () => {
    expect(lockState({ hasPin: false, unlockedAt: null, lastSeenAt: null, now })).toBe("no-pin")
  })
  it("never unlocked", () => {
    expect(lockState({ hasPin: true, unlockedAt: null, lastSeenAt: ago(1), now })).toBe("locked")
  })
  it("active < 1 minute ago: unlocked", () => {
    expect(lockState({ hasPin: true, unlockedAt: ago(600), lastSeenAt: ago(59), now })).toBe("unlocked")
  })
  it("≥ 1 minute idle: locked", () => {
    expect(lockState({ hasPin: true, unlockedAt: ago(600), lastSeenAt: ago(60), now })).toBe("locked")
  })
})
