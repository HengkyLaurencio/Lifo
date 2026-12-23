import { NOTE_DRAFT, readQueue } from "./offline"

const OWNER = "lifo:user"
/** Only the look of the page (lib/mood.ts); the sign-in screen uses it too. */
const KEEP = ["lifo:tz", "lifo:auto"]

/** Adds and note texts that exist only on this device. */
export function unsyncedCount() {
  return readQueue().length + Object.keys(localStorage).filter((k) => k.startsWith(NOTE_DRAFT)).length
}

/** Sign-out: drafts, the offline queue, last-used choices and the Assistant chat. */
export function clearDeviceData() {
  for (const store of [localStorage, sessionStorage])
    for (const k of Object.keys(store)) if (k.startsWith("lifo:") && !KEEP.includes(k)) store.removeItem(k)
}

/** A session can also end by itself; then the data stays for its owner, and goes when someone else signs in. */
export function claimDevice(userId: string) {
  const owner = localStorage.getItem(OWNER)
  if (owner && owner !== userId) clearDeviceData()
  localStorage.setItem(OWNER, userId)
}
