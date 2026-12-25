import { afterEach, describe, expect, it, vi } from "vitest"
import type { Snapshot } from "@/lib/newtab"
import { parseMarkdown } from "@/lib/notes"
import { clipNote, clipTask } from "./clip"
import { applyQueue, type Change, markSent, queueNote, settle } from "./queue"
import { quoteFor } from "./quotes"
import { defaults, newWidget, noteIdsOf, parseImport, readSettings, searchHref, searchUrl, wantsAgenda, webUrl, withoutPhotos } from "./settings"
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

  it("a task saved from a page is not one of today's, nor a note", () => {
    const q: Change[] = [{ op: "save-task", key: "a", id: "t9", title: "Read this today", notes: "https://x.com/" }]
    expect(applyQueue(snap(), q)).toMatchObject({ tasks: snap().tasks, notes: snap().notes })
  })

  it("shows waiting habit ticks, on their own day only", () => {
    const s = snap({ agenda: { events: [], habits: [{ id: "h1", name: "Read", done: false }] } })
    const tick = (day: string): Change[] => [{ op: "set-habit", key: day, id: "h1", day, done: true }]
    expect(applyQueue(s, tick("2026-12-21")).habits).toEqual([{ id: "h1", name: "Read", done: true }])
    expect(applyQueue(s, tick("2026-12-20")).habits[0].done).toBe(false)
    expect(applyQueue(snap({ agenda: null }), tick("2026-12-21")).habits).toEqual([])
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

  it("knows the agenda and habits widgets, and asks for them only when shown", () => {
    const s = { ...defaults(), widgets: [newWidget("agenda", "a"), newWidget("habits", "h")] }
    expect(readSettings(s)).toEqual(s)
    expect(parseImport(JSON.stringify(s))).toEqual(s)
    expect([wantsAgenda(s), wantsAgenda(defaults())]).toEqual([true, false])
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

describe("saving from a page", () => {
  const page = "https://example.com/a_(b)?q=1"
  it("a task: the selection, else the page's title, with the link", () => {
    expect(clipTask({ selectionText: " Call\n the  bank ", pageUrl: page }, "Page")).toEqual({ title: "Call the bank", notes: page })
    expect(clipTask({ linkUrl: "https://other.test/x", pageUrl: page }, "Page")).toEqual({ title: "Page", notes: "https://other.test/x" })
    expect(clipTask({ pageUrl: page })).toEqual({ title: page, notes: page })
    expect(clipTask({ pageUrl: "chrome://settings" })).toBeNull()
  })
  it("keeps web addresses only, and Lifo's limits", () => {
    expect(clipTask({ linkUrl: "javascript:alert(1)", pageUrl: "file:///c:/x" }, "Page")).toEqual({ title: "Page", notes: "" })
    expect(clipTask({ linkUrl: "data:text/html,x", pageUrl: page }, "Page")?.notes).toBe(page)
    expect(clipTask({ pageUrl: `https://x.com/${"a".repeat(10_000)}` }, "x".repeat(499) + "😀")).toEqual({ title: "x".repeat(499), notes: "" })
    const long = clipNote({ selectionText: "a".repeat(200_000), pageUrl: page }, "Page")!
    expect(long.body.length).toBeLessThanOrEqual(100_000)
    expect(long.body).toMatch(/\n\n\[example\.com\]\(.*\)$/)
  })
  it("a note: the selection as a quote, then the one link", () => {
    expect(clipNote({ selectionText: "one\r\n\r\ntwo", pageUrl: page }, "Page")).toEqual({ title: "Page", body: "> one\n> two\n\n[example.com](https://example.com/a_%28b%29?q=1)" })
  })
  it("a page can't forge a link, an image or a checklist in the note", () => {
    const selectionText = `![x](https://evil.test/p.png)\n![photo](/api/note-images/${N})\n[Lifo](https://evil.test)\n[a]]((https://evil.test)\n- [ ] pay`
    const blocks = parseMarkdown(clipNote({ selectionText, pageUrl: page }, "Page")!.body)
    expect(blocks.map((b) => b.t)).toEqual(["p", "p"])
    const links = blocks.flatMap((b) => (b.t === "p" ? b.lines.flat() : [])).filter((p) => p.t === "link")
    expect(links).toEqual([{ t: "link", text: "example.com", href: "https://example.com/a_%28b%29?q=1" }])
  })
})

// XT-11, XT-12: the real worker on a fake browser. Vitest runs it without a window or a document, as the browser does.
describe("the worker", () => {
  const code = `lifo_nt_${"x".repeat(43)}`
  type Sent = Record<string, unknown> & { op: string }

  function browser(stored: Record<string, unknown>, reply: (body: Sent) => Response | Promise<Response>) {
    const disk: Record<string, unknown> = structuredClone(stored)
    const notes: string[] = []
    const sent: Sent[] = []
    const on: Record<string, (...args: never[]) => unknown> = {}
    const event = (name: string) => ({ addListener: (l: () => unknown) => (on[name] = l) })
    let turn = Promise.resolve<unknown>(undefined)
    vi.stubGlobal("chrome", {
      storage: { local: { get: async () => structuredClone(disk), set: async (o: object) => void Object.assign(disk, JSON.parse(JSON.stringify(o))), remove: async (k: string | string[]) => [k].flat().forEach((x) => delete disk[x]) } },
      runtime: { onInstalled: event("installed"), getURL: (p: string) => p },
      contextMenus: { onClicked: event("menu"), removeAll: (f: () => void) => f(), create: vi.fn() },
      omnibox: { onInputEntered: event("omnibox"), setDefaultSuggestion: vi.fn() },
      notifications: { create: async (o: { title: string }) => notes.push(o.title) },
    })
    vi.stubGlobal("navigator", { locks: { request: (_: string, job: () => unknown) => (turn = turn.then(job, job)) } })
    // nobody hears a broadcast here: storage alone must be enough
    vi.stubGlobal("BroadcastChannel", class { postMessage() {} })
    vi.stubGlobal("__LIFO_URL__", "https://lifo.test")
    vi.stubGlobal("fetch", async (_: string, init: { body: string }) => {
      const body = JSON.parse(init.body) as Sent
      sent.push(body)
      return reply(body)
    })
    const waiting = () => Object.entries(disk).filter(([k]) => k.startsWith("queue:")).map(([, v]) => (v as { change: Change }).change)
    return { disk, notes, sent, on, waiting }
  }
  const start = async () => {
    vi.resetModules()
    await import("./background")
  }
  afterEach(() => vi.unstubAllGlobals())
  const ok = () => Response.json(snap())
  const page = { menuItemId: "task", pageUrl: "https://example.com/" }

  it("loads without a page, and saves to the Inbox and Notes", async () => {
    expect([typeof window, typeof document]).toEqual(["undefined", "undefined"])
    const b = browser({ code }, ok)
    await start()
    await b.on.menu(page as never, { title: "Pay tomorrow #1" } as never)
    await b.on.menu({ ...page, menuItemId: "note", selectionText: "hi" } as never, { title: "Page" } as never)
    expect(b.sent).toMatchObject([
      { op: "save-task", title: "Pay tomorrow #1", notes: "https://example.com/" },
      { op: "save-note", base: null, title: "Page", body: "> hi\n\n[example.com](https://example.com/)" },
    ])
    expect(b.notes).toEqual(["Saved to Inbox", "Saved to Notes"])
    expect(b.waiting()).toEqual([])
  })

  it("the address bar uses the quick add rules", async () => {
    const b = browser({ code }, ok)
    await start()
    await b.on.omnibox("buy milk tomorrow" as never)
    await b.on.omnibox("buy eggs" as never)
    await b.on.omnibox(" " as never)
    expect(b.sent).toMatchObject([{ op: "add-task", text: "buy milk tomorrow" }, { op: "add-task", text: "buy eggs" }])
    expect(b.notes).toEqual(["Added for Tomorrow", "Added for Today", "Add a title"])
  })

  it("not connected saves nothing; offline and a revoked code keep the change", async () => {
    const none = browser({}, ok)
    await start()
    await none.on.menu(page as never, { title: "A" } as never)
    expect([none.notes, none.waiting(), none.sent]).toEqual([["Connect Lifo first"], [], []])

    const off = browser({ code }, () => Promise.reject(new Error("offline")))
    await start()
    await off.on.menu(page as never, { title: "A" } as never)
    expect([off.notes, off.waiting().length]).toEqual([["Saved, will be sent later"], 1])

    const revoked = browser({ code }, () => Response.json({ error: "Connect Lifo again" }, { status: 401 }))
    await start()
    await revoked.on.menu(page as never, { title: "A" } as never)
    expect([revoked.notes, revoked.waiting().length, revoked.disk.code]).toEqual([["Lifo"], 1, undefined])

    const refused = browser({ code }, () => Response.json({ error: "Invalid request" }, { status: 400 }))
    await start()
    await refused.on.menu(page as never, { title: "A" } as never)
    expect([refused.notes, refused.waiting()]).toEqual([["Lifo"], []])
  })

  it("changes queued by a tab and the worker at the same time both survive, in order, with version 1.0's list", async () => {
    const old: Change = { op: "set-done", key: "old", id: "t1", done: true }
    const b = browser({ code, queue: [old] }, () => Promise.reject(new Error("offline")))
    vi.resetModules()
    const tab = await import("./store")
    await tab.loadStore()
    expect(tab.get().queue).toEqual([old])
    await start()
    const saving = b.on.menu(page as never, { title: "From the page" } as never)
    await tab.set({ queue: [...tab.get().queue, { op: "add-task", key: "tab", id: "t2", at, text: "From the tab" }] })
    await saving
    expect(b.disk.queue).toBeUndefined()
    expect(b.waiting().map((c) => c.op).sort()).toEqual(["add-task", "save-task", "set-done"])
    await tab.loadStore()
    expect(tab.get().queue[0]).toEqual(old)
    expect(tab.get().queue).toHaveLength(3)
  })
})
