import { beforeEach, describe, expect, it } from "vitest"
import { claimDevice, clearDeviceData, unsyncedCount } from "./device-data"

const fake = () => {
  const s: Record<string, string> = {}
  const m = { getItem: (k: string) => s[k] ?? null, setItem: (k: string, v: string) => void (s[k] = v), removeItem: (k: string) => void delete s[k] }
  // like the real one: keys are own enumerable properties, methods are not
  for (const [k, value] of Object.entries(m)) Object.defineProperty(s, k, { value })
  return s as unknown as Storage
}

describe("device data (SEC-02)", () => {
  beforeEach(() => {
    globalThis.localStorage = fake()
    globalThis.sessionStorage = fake()
    localStorage.setItem("lifo:queue", JSON.stringify([{ id: "1" }, { id: "2" }]))
    localStorage.setItem("lifo:note:new", "{}")
    localStorage.setItem("lifo:form-draft:transaction", "{}")
    localStorage.setItem("lifo:last:wallet", "w1")
    localStorage.setItem("lifo:tz", "Asia/Jakarta")
    localStorage.setItem("theme", "dark")
    sessionStorage.setItem("lifo:assistant", "[]")
  })
  it("counts what was never sent", () => expect(unsyncedCount()).toBe(3))
  it("forgets everything private, and keeps the look of the sign-in page", () => {
    clearDeviceData()
    expect(Object.keys(localStorage).sort()).toEqual(["lifo:tz", "theme"])
    expect(Object.keys(sessionStorage)).toEqual([])
  })
  it("never hands one account's drafts to the next", () => {
    claimDevice("a") // first visit since this was added: the drafts are theirs
    claimDevice("a")
    expect(unsyncedCount()).toBe(3)
    claimDevice("b")
    expect(unsyncedCount()).toBe(0)
    expect(localStorage.getItem("lifo:user")).toBe("b")
  })
})
