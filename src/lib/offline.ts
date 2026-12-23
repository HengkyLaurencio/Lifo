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
export const NOTE_DRAFT = "lifo:note:"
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
 * Replay in order. "keep" (still offline) stops the run so the order holds; an item the server
 * refuses is dropped and reported, so one bad item can't block the rest forever.
 */
export async function drainQueue(run: (q: Queued) => Promise<Result>) {
  let synced = 0
  const failed: string[] = []
  // read again each time: items can be added while one is on its way
  for (let item = readQueue()[0]; item; item = readQueue()[0]) {
    const { id } = item
    let r: Result
    try {
      r = await run(item)
    } catch (e) {
      if (isNetworkError(e)) break
      r = { ok: false, error: "Could not be saved" }
    }
    if (!r) break // the server redirected (e.g. locked): try again after unlocking
    if (r.ok) synced++
    else failed.push(r.error)
    writeQueue(readQueue().filter((x) => x.id !== id))
  }
  return { synced, failed, left: readQueue().length }
}

export function tellServiceWorker(type: "alive" | "locked" | "signed-out" | "warm") {
  if (typeof navigator !== "undefined") navigator.serviceWorker?.controller?.postMessage({ type })
}
