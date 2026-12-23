import { beforeEach, expect, it, vi } from "vitest"
import { savePushDevice, tiePushDevice } from "@/app/(app)/notifications/actions"
import { disablePush, refreshPush } from "./push-client"

vi.mock("@/app/(app)/notifications/actions", () => ({ savePushDevice: vi.fn(async () => ({ ok: true, sessionId: "s1" })), removePushDevice: vi.fn(), tiePushDevice: vi.fn(async () => ({ ok: true })) }))

const store = new Map<string, string>()
let endpoint: string | null
const sub = (e: string) => ({ endpoint: e, toJSON: () => ({ endpoint: e }), unsubscribe: async () => void (endpoint = null) })
const pushManager = { getSubscription: async () => (endpoint ? sub(endpoint) : null), subscribe: async () => sub((endpoint = "https://push.test/new")) }
const reg = { pushManager }
vi.stubEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY", "AAAA")
vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) })
vi.stubGlobal("navigator", { serviceWorker: { getRegistration: async () => reg, register: async () => reg, ready: Promise.resolve(reg) } })
vi.stubGlobal("Notification", { permission: "granted", requestPermission: async () => "granted" })
vi.stubGlobal("window", { PushManager: {}, Notification })

beforeEach(() => {
  store.clear()
  vi.mocked(savePushDevice).mockClear()
  vi.mocked(tiePushDevice).mockClear()
})

it("registers again when the browser changed or dropped the push address (NTF-08)", async () => {
  store.set("lifo:push", "https://push.test/old")
  store.set("lifo:push-session", "s1")
  endpoint = "https://push.test/changed"
  await refreshPush("s1")
  expect(savePushDevice).toHaveBeenLastCalledWith({ endpoint: "https://push.test/changed" })

  endpoint = null
  await refreshPush("s1")
  expect(savePushDevice).toHaveBeenLastCalledWith({ endpoint: "https://push.test/new" })

  await refreshPush("s1") // nothing changed since
  expect(savePushDevice).toHaveBeenCalledTimes(2)
})

it("leaves a browser alone where push is off", async () => {
  endpoint = null
  await refreshPush("s1")
  store.set("lifo:push", "https://push.test/old")
  await disablePush()
  await refreshPush("s1")
  expect(savePushDevice).not.toHaveBeenCalled()
  expect(tiePushDevice).not.toHaveBeenCalled()
})

it("registers again after a new sign-in: the old session took the device with it (SEC-03)", async () => {
  store.set("lifo:push", "https://push.test/a")
  store.set("lifo:push-session", "s1")
  endpoint = "https://push.test/a"
  vi.mocked(savePushDevice).mockResolvedValueOnce({ ok: true, sessionId: "s2" })
  await refreshPush("s2")
  await refreshPush("s2")
  expect(savePushDevice).toHaveBeenCalledTimes(1)
})

it("only ties a device from before this was kept, it never turns push on (SEC-03)", async () => {
  endpoint = "https://push.test/a"
  vi.mocked(tiePushDevice).mockResolvedValueOnce({ ok: false, error: "Not registered" })
  await refreshPush("s1")
  expect(store.has("lifo:push")).toBe(false)
  await refreshPush("s1")
  await refreshPush("s1")
  expect(tiePushDevice).toHaveBeenCalledTimes(2)
  expect(savePushDevice).not.toHaveBeenCalled()
})
