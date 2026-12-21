import { useSyncExternalStore } from "react"
import { toast } from "sonner"
import type { NewTabRequest, Snapshot } from "@/lib/newtab"
import { type Change, markSent, NOTE_WAIT, queueNote, settle } from "./queue"
import { noteIdsOf } from "./settings"
import { get, set } from "./store"

// Lifo is asked on open, on return, after a change and on refresh. Never on a timer: a new tab left open costs nothing.
const MIN_GAP = 30_000
const KEEPALIVE_MAX = 60_000 // bytes; the browser refuses more than 64 KB

const uuid = () => crypto.randomUUID()

type Status = "ok" | "busy" | "offline"
let status: Status = "ok"
const listeners = new Set<() => void>()
const setStatus = (s: Status) => {
  status = s
  listeners.forEach((l) => l())
}
export const useStatus = () => useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => status)

type Answer<T> = { ok: true; data: T } | { ok: false; error: string; status: number }

async function post<T>(body: NewTabRequest | object, code = get().code, keepalive = false): Promise<Answer<T>> {
  try {
    const res = await fetch(`${__LIFO_URL__}/api/newtab`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${code}` },
      body: JSON.stringify(body),
      credentials: "omit",
      keepalive,
      signal: AbortSignal.timeout(20_000),
    })
    const data = (await res.json()) as T & { error?: string }
    return res.ok ? { ok: true, data } : { ok: false, status: res.status, error: data.error ?? "Could not be saved" }
  } catch {
    return { ok: false, status: 0, error: "Lifo can't be reached" }
  }
}

const keep = (s: Snapshot) => set({ snapshot: s, syncedAt: Date.now() })

/** The code was revoked: forget the copy of the data, but not what was never sent. */
function disconnected() {
  void set({ code: undefined, snapshot: undefined, syncedAt: 0 })
  setStatus("ok")
  toast.error("Lifo is disconnected. Connect it again in settings.")
}

/** Handles the answer to one change. false = Lifo wasn't reached (or refused the code): stop and keep the rest. */
function finish(c: Change, r: Answer<Snapshot>) {
  if (r.ok) {
    void set({ queue: settle(get().queue, c, r.data, uuid) })
    void keep(r.data)
    if (r.data.copied) toast.info("This note was also changed in Lifo. Your version was saved as a copy.")
    return true
  }
  if (r.status === 401) return (disconnected(), false)
  if (r.status !== 400) return false
  void set({ queue: get().queue.filter((x) => x.key !== c.key) })
  toast.error(r.error)
  return true
}

const request = (c: Change) => {
  return { ...c, noteIds: [...new Set([...noteIdsOf(get().settings), ...(c.op === "save-note" ? [c.id] : [])])].slice(-10) }
}

/** A new note without any text yet has nothing to send. */
const ready = (c: Change) => c.op !== "save-note" || c.base !== null || !!(c.title.trim() || c.body.trim())

/** Sends what is waiting, in order. Notes still being typed wait, unless `all`. Returns how many went out, or null when stopped. */
async function flush(all: boolean) {
  let sent = 0
  for (;;) {
    const c = get().queue.find((x) => ready(x) && (all || x.op !== "save-note" || Date.now() - x.at >= NOTE_WAIT))
    if (!c || !get().code) return sent
    void set({ queue: markSent(get().queue, c.key) })
    if (!finish(c, await post<Snapshot>(request(c)))) return null
    sent++
  }
}

/** One tab talks to Lifo at a time. `force` skips the 30-second gap and the "nothing changed" shortcut. */
export const sync = (force = false) =>
  navigator.locks.request("lifo-sync", async () => {
    if (!get().code) return
    if (!force && Date.now() - get().syncedAt < MIN_GAP && !get().queue.some(ready)) return
    setStatus("busy")
    const sent = await flush(force)
    if (sent === null) return setStatus(get().code ? "offline" : "ok")
    if (sent && !force) return setStatus("ok") // each answer was already a fresh copy
    if (!force && Date.now() - get().syncedAt < MIN_GAP) return setStatus("ok")
    const s = get().snapshot
    const r = await post<Snapshot | { unchanged: true }>({
      op: "sync",
      version: s?.version ?? null,
      day: s?.day ?? "",
      timezone: s?.timezone ?? "",
      force: force || !s,
      noteIds: noteIdsOf(get().settings),
    } satisfies NewTabRequest)
    if (!r.ok) return r.status === 401 ? disconnected() : setStatus("offline")
    if ("unchanged" in r.data) void set({ syncedAt: Date.now() })
    else void keep(r.data)
    setStatus("ok")
  })

const push = () =>
  navigator.locks.request("lifo-sync", async () => {
    setStatus("busy")
    const sent = await flush(false)
    setStatus(sent === null && get().code ? "offline" : "ok")
  })

export function addTask(text: string) {
  void set({ queue: [...get().queue, { op: "add-task", key: uuid(), id: uuid(), at: Date.now(), text }] })
  void push()
}

export function setDone(id: string, done: boolean) {
  void set({ queue: [...get().queue, { op: "set-done", key: uuid(), id, done }] })
  void push()
}

let noteTimer: ReturnType<typeof setTimeout> | undefined
export function saveNote(note: { id: string; base: string | null; title: string; body: string }) {
  void set({ queue: queueNote(get().queue, note, Date.now(), uuid) })
  clearTimeout(noteTimer)
  noteTimer = setTimeout(() => void push(), NOTE_WAIT + 50)
}

/**
 * The page is going away, so there is no time to wait for the lock: waiting notes go out at once and outlive the page.
 * They also stay queued until an answer is seen; sending the same text twice is harmless.
 */
function leave() {
  if (!get().code) return
  for (const c of get().queue) {
    if (c.op !== "save-note" || !ready(c)) continue
    const body = request(c)
    void set({ queue: markSent(get().queue, c.key) })
    if (new Blob([JSON.stringify(body)]).size < KEEPALIVE_MAX) void post<Snapshot>(body, undefined, true).then((r) => finish(c, r))
  }
}

export function startSync() {
  void sync()
  document.addEventListener("visibilitychange", () => (document.visibilityState === "visible" ? void sync() : leave()))
  addEventListener("online", () => void sync())
}

export async function connect(code: string): Promise<string | null> {
  const r = await post<Snapshot>({ op: "sync", version: null, day: "", timezone: "", force: true, noteIds: noteIdsOf(get().settings) }, code)
  if (!r.ok) return r.status === 401 ? "This code doesn't work. Create a new one in Lifo." : r.error
  await set({ code })
  await keep(r.data)
  void sync() // anything kept from an earlier connection
  return null
}

/** Also removes the connection in Lifo; if that can't be reached, it can still be revoked there. */
export async function disconnect() {
  await sync(true)
  if (get().queue.some(ready) && !confirm("Some changes were not sent to Lifo yet and will be lost. Disconnect anyway?")) return
  const r = await post({ op: "disconnect" })
  await set({ code: undefined, snapshot: undefined, queue: [], syncedAt: 0 })
  if (!r.ok) toast.info("Lifo can't be reached. Revoke this browser in Lifo's settings too.")
}

export async function listNotes() {
  const r = await post<{ notes: { id: string; title: string }[] }>({ op: "list-notes" })
  return r.ok ? r.data.notes : null
}
