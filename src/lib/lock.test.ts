import { describe, expect, it } from "vitest"
import { guardStep, IDLE_LOCK_MS } from "./lock"

describe("guardStep", () => {
  it("covers the page offline only after a minute away", () => {
    expect(guardStep(null, IDLE_LOCK_MS - 1)).toBe("stay")
    expect(guardStep(null, IDLE_LOCK_MS)).toBe("cover")
  })
  it("follows the server when it answers, however long the page was away", () => {
    expect(guardStep("unlocked", 10 * IDLE_LOCK_MS)).toBe("stay")
    expect(guardStep("locked", 0)).toBe("unlock")
    expect(guardStep("signed-out", 0)).toBe("sign-in")
    expect(guardStep("no-pin", 0)).toBe("create-pin")
  })
  it("locks on an answer it does not know", () => {
    expect(guardStep("something new", 0)).toBe("unlock")
  })
})
