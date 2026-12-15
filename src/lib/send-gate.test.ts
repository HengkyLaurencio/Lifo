import { describe, expect, it } from "vitest"
import { canSkip, clampNext } from "./send-gate"

const t = 1_800_000_000_000
const MIN = 60_000

describe("send gate", () => {
  it("runs when nothing was saved yet", () => {
    expect(canSkip({}, t)).toBe(false)
    expect(canSkip({ next: t + MIN }, t)).toBe(false)
  })

  it("skips before the next due time when nobody was active since the check", () => {
    expect(canSkip({ next: t + 5 * MIN, checked: t - MIN }, t)).toBe(true)
    expect(canSkip({ next: t + 5 * MIN, checked: t - MIN, active: t - 2 * MIN }, t)).toBe(true)
  })

  it("runs once more after activity, and when the next due time is reached", () => {
    expect(canSkip({ next: t + 5 * MIN, checked: t - MIN, active: t - 30_000 }, t)).toBe(false)
    expect(canSkip({ next: t, checked: t - MIN }, t)).toBe(false)
  })

  it("waits at least a minute and at most an hour", () => {
    expect(clampNext(t, t - MIN)).toBe(t + MIN)
    expect(clampNext(t, t + 10 * MIN)).toBe(t + 10 * MIN)
    expect(clampNext(t, t + 5 * 60 * MIN)).toBe(t + 60 * MIN)
    expect(clampNext(t, undefined)).toBe(t + 60 * MIN)
  })
})
