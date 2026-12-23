// The service worker (public/sw.js), run in a sandbox with fake caches and network.
import { readFileSync } from "node:fs"
import vm from "node:vm"
import { beforeEach, describe, expect, it } from "vitest"

const ORIGIN = "https://lifo.test"
const code = readFileSync("public/sw.js", "utf8")
const keyOf = (r: string | { url: string }) => new URL(typeof r === "string" ? r : r.url, ORIGIN).href
const html = (body = "<p>page</p>") => new Response(body, { headers: { "content-type": "text/html" } })

let stores: Map<string, Map<string, Response>>
let network: string[]
let online: boolean
let respond: (url: string) => Response

const caches = {
  open: async (name: string) => {
    if (!stores.has(name)) stores.set(name, new Map())
    const m = stores.get(name)!
    return {
      match: async (r: string | { url: string }) => m.get(keyOf(r))?.clone(),
      put: async (r: string | { url: string }, res: Response) => void m.set(keyOf(r), res),
      delete: async (r: string | { url: string }) => m.delete(keyOf(r)),
      keys: async () => [...m.keys()].map((url) => ({ url })),
      addAll: async (urls: string[]) => urls.forEach((u) => m.set(keyOf(u), html("offline page"))),
    }
  },
  match: async (r: string | { url: string }) => [...stores.values()].map((m) => m.get(keyOf(r))).find(Boolean)?.clone(),
  keys: async () => [...stores.keys()],
  delete: async (name: string) => stores.delete(name),
}

/** A fresh worker, as after the browser stopped the idle one; the caches stay. */
function start() {
  const on: Record<string, (e: unknown) => void> = {}
  const self = { location: new URL(ORIGIN), addEventListener: (t: string, f: (e: unknown) => void) => (on[t] = f), skipWaiting() {}, clients: { claim() {} } }
  const fetch = async (r: string | { url: string }) => {
    network.push(new URL(keyOf(r)).pathname)
    if (!online) throw new TypeError("Failed to fetch")
    return respond(keyOf(r))
  }
  vm.runInNewContext(code, { self, caches, fetch, Response, URL, Date, Promise, console })
  const run = async (type: string, e: object) => {
    const waits: Promise<unknown>[] = []
    let answer: Promise<Response> | undefined
    on[type]({ ...e, waitUntil: (p: Promise<unknown>) => waits.push(p), respondWith: (p: Promise<Response>) => (answer = p) })
    const res = await answer
    await Promise.all(waits)
    return res
  }
  return {
    install: () => run("install", {}),
    message: (type: string) => run("message", { data: { type } }),
    open: async (path: string) => (await run("fetch", { request: { url: ORIGIN + path, method: "GET", mode: "navigate" } }))!.text(),
  }
}

beforeEach(() => {
  stores = new Map()
  network = []
  online = true
  respond = () => html()
})

describe("offline pages", () => {
  it("are shown only within a minute of use, and never after a lock or sign-out", async () => {
    const sw = start()
    await sw.install()
    respond = () => html("my balance")
    await sw.open("/finance")
    await sw.message("alive")
    online = false
    expect(await sw.open("/finance")).toBe("my balance")

    const pages = stores.get("lifo-pages")!
    pages.set(keyOf("/__lifo/alive"), new Response(String(Date.now() - 61_000)))
    expect(await sw.open("/finance")).toBe("offline page")

    await sw.message("alive")
    await sw.message("locked")
    expect(await sw.open("/finance")).toBe("offline page")

    await sw.message("signed-out")
    await sw.message("alive")
    expect(await sw.open("/finance")).toBe("offline page")
  })
})

describe("refreshing the offline pages (OFF-08)", () => {
  it("waits 10 minutes, also after the browser restarted the worker", async () => {
    await start().message("warm")
    const first = network.length
    expect(first).toBeGreaterThan(0)
    await start().message("warm")
    expect(network.length).toBe(first)
  })

  it("removes old build files that no saved page uses", async () => {
    const old = new Date(Date.now() - 40 * 86_400_000).toUTCString()
    const put = async (name: string, date: string) => (await caches.open("lifo-v4")).put(`/_next/static/chunks/${name}.js`, new Response("", { headers: { date } }))
    await put("used", old)
    await put("gone", old)
    await put("lazy", new Date().toUTCString())
    respond = () => html('<script src="/_next/static/chunks/used.js"></script>')
    await start().message("warm")
    const left = [...stores.get("lifo-v4")!.keys()].map((u) => u.split("/").pop())
    expect(left).toEqual(["used.js", "lazy.js"])
  })

  it("removes nothing while offline", async () => {
    await (await caches.open("lifo-v4")).put("/_next/static/chunks/a.js", new Response("", { headers: { date: new Date(0).toUTCString() } }))
    online = false
    await start().message("warm")
    expect(stores.get("lifo-v4")!.size).toBe(1)
  })
})
