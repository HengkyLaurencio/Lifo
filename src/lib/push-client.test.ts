import { beforeEach, expect, it, vi } from "vitest"
import { savePushDevice } from "@/app/(app)/notifications/actions"
import { disablePush, refreshPush } from "./push-client"

vi.mock("@/app/(app)/notifications/actions", () => ({ savePushDevice: vi.fn(async () => ({ ok: true })), removePushDevice: vi.fn() }))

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
})

it("registers again when the browser changed or dropped the push address (NTF-08)", async () => {
  store.set("lifo:push", "https://push.test/old")
  endpoint = "https://push.test/changed"
  await refreshPush()
  expect(savePushDevice).toHaveBeenLastCalledWith({ endpoint: "https://push.test/changed" })

  endpoint = null
  await refreshPush()
  expect(savePushDevice).toHaveBeenLastCalledWith({ endpoint: "https://push.test/new" })

  await refreshPush() // nothing changed since
  expect(savePushDevice).toHaveBeenCalledTimes(2)
})

it("leaves a browser alone where push is off", async () => {
  endpoint = null
  await refreshPush()
  store.set("lifo:push", "https://push.test/old")
  await disablePush()
  await refreshPush()
  expect(savePushDevice).not.toHaveBeenCalled()
})
