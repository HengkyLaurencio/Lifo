import { useSyncExternalStore } from "react"
import type { NewTabRequest, Snapshot } from "@/lib/newtab"
import { type Change, markSent, NOTE_WAIT, queueNote, settle } from "./queue"
import { noteIdsOf, wantsAgenda } from "./settings"
import { get, loadStore, set } from "./store"

// Lifo is asked on open, on return, after a change and on refresh. Never on a timer: a new tab left open costs nothing.
const MIN_GAP = 30_000
const KEEPALIVE_MAX = 60_000 // bytes; the browser refuses more than 64 KB

const uuid = () => crypto.randomUUID()

/** How a message reaches the user: a toast on the page, a system notification from the worker, which has no page (XT-11). */
type Say = Record<"error" | "info", (text: string) => unknown>
let say: Say
export const speakWith = (s: Say) => void (say = s)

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

/** The answer always holds what the page shows. */
const wants = () => ({ noteIds: noteIdsOf(get().settings), agenda: wantsAgenda(get().settings) || undefined })
/** A widget for events or habits was just added: "nothing changed" would leave it empty. */
const agendaMissing = () => wantsAgenda(get().settings) && get().snapshot?.agenda === undefined

const keep = (s: Snapshot) => set({ snapshot: s, syncedAt: Date.now() })

/** The code was revoked: forget the copy of the data, but not what was never sent. */
function disconnected() {
  void set({ code: undefined, snapshot: undefined, syncedAt: 0 })
  setStatus("ok")
  say.error(`Lifo is disconnected. Connect it again in settings.${get().queue.some(ready) ? " What wasn't sent yet is kept here." : ""}`)
}

/** Changes Lifo turned down, by key. */
const refused = new Set<string>()

/** Handles the answer to one change, and stores it before anyone else may send. false = Lifo wasn't reached (or refused the code): stop and keep the rest. */
async function finish(c: Change, r: Answer<Snapshot>) {
  if (r.ok) {
    if (r.data.copied) say.info("This note was also changed in Lifo. Your version was saved as a copy.")
    await Promise.all([set({ queue: settle(get().queue, c, r.data, uuid) }), keep(r.data)])
    return true
  }
  if (r.status === 401) return (disconnected(), false)
  if (r.status !== 400) return false
  refused.add(c.key)
  say.error(r.error)
  await set({ queue: get().queue.filter((x) => x.key !== c.key) })
  return true
}

// a note that isn't on the page comes last, so it never pushes out one that is
const request = (c: Change) => ({ ...c, ...wants(), noteIds: [...new Set([...wants().noteIds, ...(c.op === "save-note" ? [c.id] : [])])].slice(0, 10) })

/** A new note without any text yet has nothing to send. */
const ready = (c: Change) => c.op !== "save-note" || c.base !== null || !!(c.title.trim() || c.body.trim())

/** Sends what is waiting, in order. Notes still being typed wait, unless `all`. Returns how many went out, or null when stopped. */
async function flush(all: boolean) {
  let sent = 0
  await loadStore() // another tab or the worker may have sent some of it just now
  for (;;) {
    const c = get().queue.find((x) => ready(x) && (all || x.op !== "save-note" || Date.now() - x.at >= NOTE_WAIT))
    if (!c || !get().code) return sent
    void set({ queue: markSent(get().queue, c.key) })
    if (!(await finish(c, await post<Snapshot>(request(c))))) return null
    sent++
  }
}

/** One tab talks to Lifo at a time. `force` skips the 30-second gap and the "nothing changed" shortcut. */
export const sync = (force = false) =>
  navigator.locks.request("lifo-sync", async () => {
    if (!get().code) return
    const recent = () => !force && !agendaMissing() && Date.now() - get().syncedAt < MIN_GAP
    if (recent() && !get().queue.some(ready)) return
    setStatus("busy")
    const sent = await flush(force)
    if (sent === null) return setStatus(get().code ? "offline" : "ok")
    if (sent && !force && !agendaMissing()) return setStatus("ok") // each answer was already a fresh copy
    if (recent()) return setStatus("ok")
    const s = get().snapshot
    const r = await post<Snapshot | { unchanged: true }>({
      op: "sync",
      version: s?.version ?? null,
      day: s?.day ?? "",
      timezone: s?.timezone ?? "",
      force: force || !s || agendaMissing(),
      ...wants(),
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

/** Queues a change and sends it. "waiting": Lifo wasn't reached (or refused the code), so it goes with a later sync. */
export async function send(c: Change): Promise<"sent" | "waiting" | "refused"> {
  void set({ queue: [...get().queue, c] })
  await push()
  return get().queue.some((x) => x.key === c.key) ? "waiting" : refused.has(c.key) ? "refused" : "sent"
}

export const newTask = (text: string): Change => ({ op: "add-task", key: uuid(), id: uuid(), at: Date.now(), text })
export const addTask = (text: string) => void send(newTask(text))
export const setDone = (id: string, done: boolean) => void send({ op: "set-done", key: uuid(), id, done })
export const setHabit = (id: string, day: string, done: boolean) => void send({ op: "set-habit", key: uuid(), id, day, done })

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
  const r = await post<Snapshot>({ op: "sync", version: null, day: "", timezone: "", force: true, ...wants() }, code)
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
  if (!r.ok) say.info("Lifo can't be reached. Revoke this browser in Lifo's settings too.")
}

export async function listNotes() {
  const r = await post<{ notes: { id: string; title: string }[] }>({ op: "list-notes" })
  return r.ok ? r.data.notes : null
}
