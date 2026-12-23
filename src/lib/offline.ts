// Offline writes (cross-module "Offline" rule): adds made without a connection wait in localStorage
// and are replayed in order once online. Each item carries a client id, so a replay never duplicates.
import type { TransactionInput } from "@/app/(app)/finance/actions"
import type { NewTaskInput } from "@/app/(app)/todo/actions"

type TaskAdd = { kind: "task"; text: string; listId: string | null; day: "today" | "tomorrow" | null }
type TaskCreate = { kind: "task-full"; input: NewTaskInput }
type TransactionAdd = { kind: "transaction"; input: TransactionInput }
type QueuedInput = TaskAdd | TaskCreate | TransactionAdd
export type Queued = QueuedInput & { id: string; at: number }

const KEY = "lifo:queue"
export const OFFLINE_SAVED = "Saved offline · syncs when you're back online"
/** sessionStorage: the Assistant chat; LockGuard clears it when the app locks. */
export const CHAT_KEY = "lifo:assistant"
export const NOTE_DRAFT = "lifo:note:"
export const NOTE_COPIED = "This note was also changed on another device. Your version was saved as a copy."
/** A note kept on this device until the server has it. `base`, `copyId` and `sent`: see syncOutcome (existing notes only). */
export type NoteDraft = { title: string; body: string; at: number; base?: string; copyId?: string; sent?: { title: string; body: string }[] }
/** Note drafts an open editor is saving itself; the background sync leaves them alone. */
export const openDrafts = new Set<string>()

export function readQueue(): Queued[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "[]")
  } catch {
    return []
  }
}
const writeQueue = (q: Queued[]) => (q.length ? localStorage.setItem(KEY, JSON.stringify(q)) : localStorage.removeItem(KEY))

/** The request never reached the server (as opposed to the server answering with an error). */
export const isNetworkError = (e: unknown) => globalThis.navigator?.onLine === false || e instanceof TypeError

/** The server action redirected instead of answering: the app is locked or signed out. */
export const isRedirect = (e: unknown) => String((e as { digest?: unknown } | null)?.digest).startsWith("NEXT_REDIRECT")

type Result = { ok: true } | { ok: false; error: string }

/** Run `call` with a fresh client id; if the network is down, queue the item instead. */
export async function orQueue(item: QueuedInput, call: (id: string, at: number) => Promise<Result>): Promise<Result & { queued?: true }> {
  const full: Queued = { ...item, id: crypto.randomUUID(), at: Date.now() }
  try {
    return await call(full.id, full.at)
  } catch (e) {
    if (!isNetworkError(e)) throw e
    writeQueue([...readQueue(), full])
    return { ok: true, queued: true }
  }
}

/**
 * Replay in order. Still offline or locked stops the run. An item the server refuses is dropped and reported;
 * one it failed on (a 5xx, a page older than the last deploy) stays for the next run (`stuck`), so nothing is lost.
 */
export async function drainQueue(run: (q: Queued) => Promise<Result>) {
  let synced = 0
  const failed: string[] = []
  const stuck = new Set<string>()
  // read again each time: items can be added while one is on its way
  const next = () => readQueue().find((x) => !stuck.has(x.id))
  for (let item = next(); item; item = next()) {
    const { id } = item
    let r: Result
    try {
      r = await run(item)
    } catch (e) {
      if (isNetworkError(e) || isRedirect(e)) break
      stuck.add(id)
      continue
    }
    if (!r) break
    if (r.ok) synced++
    else failed.push(r.error)
    writeQueue(readQueue().filter((x) => x.id !== id))
  }
  return { synced, failed, left: readQueue().length, stuck: stuck.size }
}

export function tellServiceWorker(type: "alive" | "locked" | "signed-out" | "warm") {
  if (typeof navigator !== "undefined") navigator.serviceWorker?.controller?.postMessage({ type })
}
