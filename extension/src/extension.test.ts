import { describe, expect, it } from "vitest"
import type { Snapshot } from "@/lib/newtab"
import { applyQueue, type Change, markSent, queueNote, settle } from "./queue"
import { quoteFor } from "./quotes"
import { defaults, newWidget, noteIdsOf, parseImport, readSettings, searchHref, searchUrl, webUrl, withoutPhotos } from "./settings"
import { isStale, MAX_AGE, parseWeather, skyOf } from "./weather"

const at = Date.parse("2026-12-21T03:00:00Z")
const N = "3f2c1a00-0000-4000-8000-000000000001"
const snap = (more: Partial<Snapshot> = {}): Snapshot => ({
  version: "1",
  day: "2026-12-21",
  timezone: "Asia/Jakarta",
  name: "Test",
  tasks: [{ id: "t1", title: "Old", dueDate: "2026-12-21", dueTime: null, priority: 0, done: false }],
  notes: [{ id: N, title: "Ideas", body: "one", updatedAt: "v1" }],
  ...more,
})
let n = 0
const uuid = () => `id${++n}`
const type = (q: Change[], body: string, base = "v1") => queueNote(q, { id: N, base, title: "Ideas", body }, at, uuid)

describe("queue", () => {
  it("shows waiting changes on top of Lifo's answer", () => {
    const q: Change[] = [
      { op: "add-task", key: "a", id: "t2", at, text: "Call the bank 2pm" },
      { op: "add-task", key: "b", id: "t3", at, text: "Later tomorrow" },
      { op: "set-done", key: "c", id: "t1", done: true },
      { op: "set-done", key: "d", id: "t2", done: true },
    ]
    const { tasks, notes } = applyQueue(snap(), type(q, "two"))
    expect(tasks.map((t) => [t.id, t.title, t.done])).toEqual([["t1", "Old", true], ["t2", "Call the bank", true]])
    expect(notes).toEqual([{ id: N, title: "Ideas", body: "two", updatedAt: "v1" }])
    // sent and answered, but not yet out of the queue: not shown twice
    const answered = snap({ tasks: [{ ...snap().tasks[0], id: "t2" }] })
    expect(applyQueue(answered, q).tasks).toHaveLength(1)
  })

  it("keeps one save per note, on the version the typing started from", () => {
    const q = type(type([], "tw"), "two", "v9")
    expect(q).toMatchObject([{ body: "two", base: "v1" }])
  })

  it("text typed while a save was on its way builds on the saved version", () => {
    const sent = type([], "two")
    const later = type(sent, "two three")
    const answer = snap({ notes: [{ id: N, title: "Ideas", body: "two", updatedAt: "v2" }] })
    expect(settle(sent, sent[0], answer, uuid)).toEqual([])
    expect(settle(later, sent[0], answer, uuid)).toMatchObject([{ body: "two three", base: "v2" }])
    // someone else edited right after the save: that is a conflict, not a version to build on
    const raced = snap({ notes: [{ id: N, title: "Ideas", body: "phone", updatedAt: "v3" }] })
    expect(settle(later, sent[0], raced, uuid)).toMatchObject([{ body: "two three", base: "v1" }])
    // the save became a copy: this text must not overwrite the other edit
    expect(settle(later, sent[0], { ...answer, copied: true }, uuid)).toMatchObject([{ body: "two three", base: "v1" }])
  })
})

it("remembers what was sent until an answer is seen", () => {
  let q = type([], "a")
  for (const text of ["b", "b", "c", "d"]) {
    q = markSent(q, q[0].key)
    q = type(q, text)
  }
  expect(q).toMatchObject([{ body: "d", base: "v1", sent: [{ body: "a" }, { body: "b" }, { body: "c" }] }])
})

describe("settings", () => {
  it("keeps what it can read, and starts with the defaults", () => {
    expect(readSettings(undefined)).toEqual(defaults())
    expect(readSettings({ widgets: [newWidget("quote", "q"), { type: "nba", id: "x" }] }).widgets.map((w) => w.type)).toEqual(["quote"])
    expect(readSettings({ widgets: [] }).widgets).toEqual([])
  })

  it("imports a whole right file or nothing", () => {
    const s = { ...defaults(), widgets: [{ ...newWidget("links", "l"), links: [{ name: "GitHub", url: "https://github.com" }] }] }
    expect(parseImport(JSON.stringify(s))).toEqual(s)
    expect(parseImport("{")).toBeNull()
    expect(parseImport(JSON.stringify({ ...s, version: 2 }))).toBeNull()
    expect(parseImport(JSON.stringify({ ...s, widgets: [s.widgets[0], s.widgets[0]] }))).toBeNull()
    expect(parseImport(JSON.stringify(s).replace("https://github.com", "javascript:alert(1)"))).toBeNull()
  })

  it("asks for at most 10 notes", () => {
    const widgets = Array.from({ length: 12 }, (_, i) => ({ ...newWidget("note", `n${i}`), noteId: `3f2c1a00-0000-4000-8000-${String(i).padStart(12, "0")}` }))
    expect(noteIdsOf({ ...defaults(), widgets } as never)).toHaveLength(10)
  })
})

describe("addresses", () => {
  it("accepts web addresses only", () => {
    expect(webUrl.parse(" github.com/a ")).toBe("https://github.com/a")
    expect(webUrl.parse("localhost:3000")).toBe("https://localhost:3000")
    for (const bad of ["javascript:alert(1)", "file:///c:/x", "data:text/html,x", "chrome://settings", ""]) expect(webUrl.safeParse(bad).success, bad).toBe(false)
    expect(searchUrl.safeParse("https://x.com/search").success).toBe(false)
  })
  it("puts the encoded text in the search address", () => {
    expect(searchHref({ engine: "duckduckgo", custom: "" }, "a&b $& c")).toBe("https://duckduckgo.com/?q=a%26b%20%24%26%20c")
    expect(searchHref({ engine: "custom", custom: "https://x.com/?s=%s" }, "hi")).toBe("https://x.com/?s=hi")
    expect(searchHref({ engine: "custom", custom: "" }, "hi")).toContain("google")
  })
})

describe("weather", () => {
  const raw = {
    current: { temperature_2m: 28.6, weather_code: 2 },
    daily: { time: ["d0", "d1", "d2", "d3"], weather_code: [0, 61, 95, 3], temperature_2m_max: [31, 30.4, 29, 32], temperature_2m_min: [24, 23.6, 23, 24] },
  }
  it("reads now and the next 3 days", () => {
    const w = parseWeather(raw, 5)
    expect(w).toMatchObject({ at: 5, now: 29, code: 2 })
    expect(w.days[0]).toEqual({ date: "d1", code: 61, max: 30, min: 24 })
    expect(w.days).toHaveLength(3)
    expect(() => parseWeather({ error: true }, 5)).toThrow()
  })
  it("is fetched again after 30 minutes", () => {
    const w = parseWeather(raw, 1000)
    expect([isStale(undefined, 0), isStale(w, 1000 + MAX_AGE), isStale(w, 1001 + MAX_AGE)]).toEqual([true, false, true])
  })
  it("names the sky", () => {
    expect([0, 2, 3, 48, 55, 65, 77, 81, 86, 96].map((c) => skyOf(c).sky)).toEqual(["clear", "partly", "cloudy", "fog", "drizzle", "rain", "snow", "rain", "snow", "storm"])
  })
})

it("has one quote a day", () => {
  expect(quoteFor("2026-12-21")).toBe(quoteFor("2026-12-21"))
  expect(quoteFor("2026-12-21")).not.toBe(quoteFor("2026-12-22"))
})

it("turns photos into links without moving any line", () => {
  const body = `a\n![photo](/api/note-images/${N})\n- [ ] b`
  expect(withoutPhotos(body, "https://lifo/n")).toBe("a\n[Photo in Lifo](https://lifo/n)\n- [ ] b")
})
