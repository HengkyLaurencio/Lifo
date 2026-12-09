import { describe, expect, it } from "vitest"
import { actionRef, pushActions, readActionRef } from "./notify-action"

const U = "0190a0b0-0000-7000-8000-000000000001"
const N = "0190a0b0-0000-7000-8000-000000000002"

describe("AC-22 action refs", () => {
  it("round-trips and rejects tampering or another secret", () => {
    const ref = actionRef(U, N, "s3cret")!
    expect(readActionRef(ref, "s3cret")).toEqual({ userId: U, notificationId: N })
    expect(readActionRef(ref, "other")).toBeNull()
    expect(readActionRef(ref.replace(U, N), "s3cret")).toBeNull()
    expect(readActionRef(`${ref}x`, "s3cret")).toBeNull()
    expect(readActionRef(42, "s3cret")).toBeNull()
  })
  it("is off without a secret", () => {
    expect(actionRef(U, N, "")).toBeNull()
    expect(readActionRef(`${U}.${N}.abc`, "")).toBeNull()
  })
  it("offers the buttons per source", () => {
    expect(pushActions("tasks").map((a) => a.action)).toEqual(["done", "snooze"])
    expect(pushActions("subscriptions").map((a) => a.action)).toEqual(["paid", "skip"])
    expect(pushActions("events")).toEqual([])
    expect(pushActions("events", true).map((a) => a.action)).toEqual(["notes"])
    expect(pushActions("budgets")).toEqual([])
  })
})
