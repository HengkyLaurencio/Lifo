import { useSyncExternalStore } from "react"
import type { Snapshot } from "@/lib/newtab"
import type { Change } from "./queue"
import { defaults, readSettings, type Settings } from "./settings"
import type { Weather } from "./weather"

type State = {
  settings: Settings
  /** the connection code; undefined = not connected */
  code?: string
  snapshot?: Snapshot
  queue: Change[]
  /** when Lifo last answered */
  syncedAt: number
  weather: Record<string, Weather>
}

// Kept in chrome.storage (it survives "clear browsing data") and in memory; other open tabs and the worker hear about each change directly.
const initial = (): State => ({ settings: defaults(), queue: [], syncedAt: 0, weather: {} })
let state = initial()
const listeners = new Set<() => void>()
const channel = new BroadcastChannel("lifo-store")
const emit = () => listeners.forEach((l) => l())

/**
 * Each waiting change is stored under a key of its own, never as one list: a tab and the worker (XT-11) that add at the
 * same moment can't write over each other. `n` keeps the order.
 * shortcut: two tabs typing in the same note within a few milliseconds still end with the last one; compare keys on removal if that shows up.
 */
type Slot = { n: number; change: Change }
const QUEUE = "queue:"
const slotOf = (c: Change) => QUEUE + (c.op === "save-note" ? c.id : c.key)
let slots = new Map<string, Slot>()
const inOrder = () => [...slots.values()].sort((a, b) => a.n - b.n).map((s) => s.change)

/** What to write for the new queue; undefined = remove. */
function slotChanges(queue: Change[]) {
  const next = new Map(queue.map((c) => [slotOf(c), c]))
  const write: Record<string, Slot | undefined> = {}
  for (const k of slots.keys()) if (!next.has(k)) write[k] = undefined
  let n = Math.max(Date.now(), ...[...slots.values()].map((s) => s.n + 1))
  for (const [k, change] of next) {
    const old = slots.get(k)
    if (old?.change !== change) write[k] = { n: old?.n ?? n++, change }
  }
  return write
}

/** Counts the changes to memory, so a slow read of the storage never puts back something older. */
let changes = 0
function apply(write: Record<string, unknown>) {
  changes++
  const rest: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(write)) {
    if (!k.startsWith(QUEUE)) rest[k] = v
    else if (v) slots.set(k, v as Slot)
    else slots.delete(k)
  }
  state = { ...state, ...rest, queue: inOrder() }
  emit()
}

/** Reads everything again. The worker does so on every event: it hears nothing while it sleeps. */
export async function loadStore() {
  channel.onmessage = (e: MessageEvent<Record<string, unknown>>) => apply(e.data)
  let raw: Record<string, unknown>
  let before: number
  do {
    before = changes
    raw = await chrome.storage.local.get()
  } while (before !== changes)
  const { queue: old, ...rest } = raw
  slots = new Map()
  state = initial()
  apply({ ...rest, settings: readSettings(raw.settings) })
  // version 1.0 stored one list
  if (Array.isArray(old)) {
    await set({ queue: [...(old as Change[]), ...state.queue] })
    await chrome.storage.local.remove("queue")
  }
}

export const get = () => state

export async function set({ queue, ...rest }: Partial<State>) {
  const write: Record<string, unknown> = { ...rest, ...(queue && slotChanges(queue)) }
  apply(write)
  channel.postMessage(write)
  const gone = Object.keys(write).filter((k) => write[k] === undefined)
  await Promise.all([chrome.storage.local.set(write), gone.length && chrome.storage.local.remove(gone)])
}

export const useStore = () => useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), get)

export const editWidget = (id: string, change: object) =>
  set({ settings: { ...state.settings, widgets: state.settings.widgets.map((w) => (w.id === id ? { ...w, ...change } : w)) } })
