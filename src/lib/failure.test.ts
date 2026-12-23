import { afterEach, describe, expect, it, vi } from "vitest"
import { failureMessage } from "./failure"

describe("failureMessage (OFF-03)", () => {
  afterEach(() => vi.unstubAllGlobals())
  it("tells offline, an old page and a server error apart", () => {
    expect(failureMessage(new TypeError("Failed to fetch"))).toMatch(/offline/)
    vi.stubGlobal("navigator", { onLine: false })
    expect(failureMessage(new Error("x"))).toMatch(/offline/)
    vi.stubGlobal("navigator", { onLine: true })
    expect(failureMessage(new Error("500"))).toBe("Something went wrong. Try again.")
    expect(failureMessage(Object.assign(new Error("x"), { name: "UnrecognizedActionError" }))).toMatch(/Reload/)
  })
  it("says nothing when the action redirected (locked)", () => {
    expect(failureMessage(Object.assign(new Error("x"), { digest: "NEXT_REDIRECT;replace;/unlock;307;" }))).toBeNull()
  })
})
