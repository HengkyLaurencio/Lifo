import { removePushDevice, savePushDevice, tiePushDevice } from "@/app/(app)/notifications/actions"

/** The address the server has for this browser; sign-out clears it with the other `lifo:` keys. */
const ENDPOINT = "lifo:push"
/** The session the device belongs to: when that one ends, the server forgets the device (SEC-03). */
const SESSION = "lifo:push-session"

function remember(endpoint: string, sessionId: string) {
  localStorage.setItem(ENDPOINT, endpoint)
  localStorage.setItem(SESSION, sessionId)
}

function forget() {
  localStorage.removeItem(ENDPOINT)
  localStorage.removeItem(SESSION)
}

export const pushSupported = () =>
  typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window

/** base64url VAPID key → bytes (Safari wants a BufferSource, not the string). */
function keyBytes(b64: string) {
  const raw = atob(b64.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (b64.length % 4)) % 4))
  return Uint8Array.from(raw, (c) => c.charCodeAt(0))
}

export async function pushSubscription() {
  if (!pushSupported()) return null
  const reg = await navigator.serviceWorker.getRegistration()
  return (await reg?.pushManager.getSubscription()) ?? null
}

/** AC-11: ask permission, subscribe this browser and register it on the server. */
export async function enablePush(): Promise<"ok" | "denied" | "unsupported" | "error"> {
  if (!pushSupported()) return "unsupported"
  if ((await Notification.requestPermission()) !== "granted") return "denied"
  try {
    await navigator.serviceWorker.register("/sw.js")
    const reg = await navigator.serviceWorker.ready
    const sub =
      (await reg.pushManager.getSubscription()) ??
      (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!) }))
    const r = await savePushDevice(sub.toJSON())
    if (!r.ok) return "error"
    remember(sub.endpoint, r.sessionId)
    return "ok"
  } catch {
    return "error"
  }
}

/**
 * NTF-08: browsers sometimes change or drop the push address, and few tell the page. When the app opens and the
 * address isn't the one the server got, or the user signed in again since, register again. The server drops the old one when a push to it is refused.
 */
export async function refreshPush(sessionId: string) {
  if (!pushSupported() || Notification.permission !== "granted") return
  const known = localStorage.getItem(ENDPOINT)
  const now = (await pushSubscription())?.endpoint
  if (!known) {
    // turned on before this was kept, or by someone else who used this browser: the server knows which
    if (now && (await tiePushDevice(now)).ok) remember(now, sessionId)
    return
  }
  if (now !== known || localStorage.getItem(SESSION) !== sessionId) await enablePush()
}

/**
 * Signed out: this browser stops receiving pushes right away. The server dropped the device with its session.
 */
export async function releasePush() {
  forget()
  await (await pushSubscription())?.unsubscribe()
}

export async function disablePush() {
  forget()
  const sub = await pushSubscription()
  if (!sub) return
  await removePushDevice(sub.endpoint)
  await sub.unsubscribe()
}
