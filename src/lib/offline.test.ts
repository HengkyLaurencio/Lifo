import { beforeEach, describe, expect, it } from "vitest"
import { drainQueue, orQueue, type Queued, readQueue } from "./offline"

const store = new Map<string, string>()
globalThis.localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
} as Storage

const task = (text: string) => ({ kind: "task" as const, text, listId: null, day: null })
const offline = () => Promise.reject(new TypeError("Failed to fetch"))

describe("offline queue", () => {
  beforeEach(() => store.clear())

  it("runs online calls directly with a client id", async () => {
    let got = ""
    const r = await orQueue(task("a"), async (id) => ((got = id), { ok: true }))
    expect(r).toEqual({ ok: true })
    expect(got).toMatch(/^[0-9a-f-]{36}$/)
    expect(readQueue()).toEqual([])
  })

  it("queues on a network error, keeping the same id for the replay", async () => {
    let first = ""
    const r = await orQueue(task("a"), (id) => ((first = id), offline()))
    expect(r).toEqual({ ok: true, queued: true })
    expect(readQueue()).toMatchObject([{ kind: "task", text: "a", id: first }])
  })

  it("does not swallow server errors", async () => {
    await expect(orQueue(task("a"), () => Promise.reject(new Error("boom")))).rejects.toThrow("boom")
    expect(readQueue()).toEqual([])
  })

  it("replays in order, stops while still offline, drops refused items", async () => {
    await orQueue(task("a"), offline)
    await orQueue(task("b"), offline)
    await orQueue(task("c"), offline)
    const seen: string[] = []
    const run = async (q: Queued) => {
      seen.push(q.kind === "task" ? q.text : "")
      if (q.kind === "task" && q.text === "b") return { ok: false as const, error: "bad" }
      if (q.kind === "task" && q.text === "c") throw new TypeError("Failed to fetch")
      return { ok: true as const }
    }
    expect(await drainQueue(run)).toEqual({ synced: 1, failed: ["bad"], left: 1, stuck: 0 })
    expect(seen).toEqual(["a", "b", "c"])
    expect(readQueue()).toMatchObject([{ text: "c" }])
    expect(await drainQueue(async () => ({ ok: true }))).toEqual({ synced: 1, failed: [], left: 0, stuck: 0 })
    expect(store.has("lifo:queue")).toBe(false)
  })

  it("keeps an item the server failed on, and still sends the rest (OFF-01)", async () => {
    await orQueue(task("a"), offline)
    await orQueue(task("b"), offline)
    const run = async (q: Queued) => (q.kind === "task" && q.text === "a" ? Promise.reject(new Error("500")) : { ok: true as const })
    expect(await drainQueue(run)).toEqual({ synced: 1, failed: [], left: 1, stuck: 1 })
    expect(readQueue()).toMatchObject([{ text: "a" }])
    expect(await drainQueue(async () => ({ ok: true }))).toMatchObject({ synced: 1, left: 0 })
  })

  it("stops, keeping everything, when the app is locked (the action redirects)", async () => {
    await orQueue(task("a"), offline)
    await orQueue(task("b"), offline)
    const seen: unknown[] = []
    const run = (q: Queued) => (seen.push(q), Promise.reject(Object.assign(new Error("NEXT_REDIRECT"), { digest: "NEXT_REDIRECT;replace;/unlock;307;" })))
    expect(await drainQueue(run)).toEqual({ synced: 0, failed: [], left: 2, stuck: 0 })
    expect(seen).toHaveLength(1)
  })

  it("keeps an item added while a sync is running (OFF-02)", async () => {
    await orQueue(task("a"), offline)
    let added = false
    const run = async () => {
      if (!added) await orQueue(task("b"), offline)
      added = true
      return { ok: true as const }
    }
    expect(await drainQueue(run)).toMatchObject({ synced: 2, left: 0 })

    await orQueue(task("c"), offline)
    expect(await drainQueue(async () => (await orQueue(task("d"), offline), Promise.reject(new TypeError("Failed to fetch"))))).toMatchObject({ left: 2 })
    expect(readQueue()).toMatchObject([{ text: "c" }, { text: "d" }])
  })
})
