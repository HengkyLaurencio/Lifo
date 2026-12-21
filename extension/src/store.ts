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

// Kept in chrome.storage (it survives "clear browsing data") and in memory; other open tabs hear about each change directly.
let state: State = { settings: defaults(), queue: [], syncedAt: 0, weather: {} }
const listeners = new Set<() => void>()
const channel = new BroadcastChannel("lifo-store")
const emit = () => listeners.forEach((l) => l())

export async function loadStore() {
  const raw = await chrome.storage.local.get()
  state = { ...state, ...raw, settings: readSettings(raw.settings) }
  channel.onmessage = (e: MessageEvent<Partial<State>>) => {
    state = { ...state, ...e.data }
    emit()
  }
}

export const get = () => state

export function set(change: Partial<State>) {
  state = { ...state, ...change }
  emit()
  channel.postMessage(change)
  const gone = Object.keys(change).filter((k) => change[k as keyof State] === undefined)
  if (gone.length) void chrome.storage.local.remove(gone)
  return chrome.storage.local.set(change)
}

export const useStore = () => useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), get)

export const editWidget = (id: string, change: object) =>
  set({ settings: { ...state.settings, widgets: state.settings.widgets.map((w) => (w.id === id ? { ...w, ...change } : w)) } })
