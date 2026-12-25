import { describe, expect, it } from "vitest"
import { isUnchanged, newTabRequest } from "./newtab"

const now = new Date("2026-12-21T16:30:00Z") // 23:30 in Jakarta
const r = { version: "5", day: "2026-12-21", timezone: "Asia/Jakarta" }

describe("isUnchanged", () => {
  it("lets the database sleep on the same marker and the same day", () => {
    expect(isUnchanged(r, "5", now)).toBe(true)
  })
  it("reads again after activity, on a new day, on force, and without Redis", () => {
    expect(isUnchanged(r, "6", now)).toBe(false)
    expect(isUnchanged(r, "5", new Date("2026-12-21T17:30:00Z"))).toBe(false)
    expect(isUnchanged({ ...r, force: true }, "5", now)).toBe(false)
    expect(isUnchanged({ ...r, version: null }, null, now)).toBe(false)
    expect(isUnchanged({ ...r, timezone: "Nowhere" }, "5", now)).toBe(false)
  })
})

it("accepts only the known operations", () => {
  expect(newTabRequest.safeParse({ op: "list-notes" }).success).toBe(true)
  expect(newTabRequest.safeParse({ op: "transactions" }).success).toBe(false)
  expect(newTabRequest.safeParse({ op: "set-done", id: "1", done: true, noteIds: [] }).success).toBe(false)
  const save = { op: "save-task", id: crypto.randomUUID(), title: "a", notes: "", noteIds: [] }
  expect(newTabRequest.safeParse(save).success).toBe(true) // agenda is optional: version 1.0 never sends it
  for (const bad of [{ title: " " }, { title: "a".repeat(501) }, { notes: "a".repeat(10_001) }]) expect(newTabRequest.safeParse({ ...save, ...bad }).success).toBe(false)
  expect(newTabRequest.safeParse({ op: "set-habit", id: save.id, day: "today", done: true, noteIds: [] }).success).toBe(false)
})
