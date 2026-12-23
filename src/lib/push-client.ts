import { removePushDevice, savePushDevice } from "@/app/(app)/notifications/actions"

/** The address the server has for this browser; sign-out clears it with the other `lifo:` keys. */
const ENDPOINT = "lifo:push"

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
    if (!(await savePushDevice(sub.toJSON())).ok) return "error"
    localStorage.setItem(ENDPOINT, sub.endpoint)
    return "ok"
  } catch {
    return "error"
  }
}

/**
 * NTF-08: browsers sometimes change or drop the push address, and few tell the page. When the app opens and the
 * address isn't the one the server got, register again. The server drops the old one when a push to it is refused.
 */
export async function refreshPush() {
  if (!pushSupported() || Notification.permission !== "granted") return
  const known = localStorage.getItem(ENDPOINT)
  const now = (await pushSubscription())?.endpoint
  // turned on before this was kept: only note it, the device may have been removed in Settings since
  if (!known) return void (now && localStorage.setItem(ENDPOINT, now))
  if (now !== known) await enablePush()
}

/**
 * Signed out: this browser stops receiving pushes right away. The server drops the device when its next push is refused (410).
 */
export async function releasePush() {
  localStorage.removeItem(ENDPOINT)
  await (await pushSubscription())?.unsubscribe()
}

export async function disablePush() {
  localStorage.removeItem(ENDPOINT)
  const sub = await pushSubscription()
  if (!sub) return
  await removePushDevice(sub.endpoint)
  await sub.unsubscribe()
}
