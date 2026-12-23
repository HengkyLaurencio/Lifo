"use client"

import { useRouter } from "next/navigation"
import { useEffect } from "react"
import { toast } from "sonner"
import { createTransaction } from "@/app/(app)/finance/actions"
import { saveNote } from "@/app/(app)/notes/actions"
import { createTask, quickAddTask } from "@/app/(app)/todo/actions"
import { drainQueue, isNetworkError, NOTE_DRAFT, openDrafts, type Queued } from "@/lib/offline"

const replay = (q: Queued) =>
  q.kind === "task"
    ? quickAddTask(q.text, q.listId, q.day, { id: q.id, at: q.at })
    : q.kind === "task-full"
      ? createTask(q.input, q.id)
      : createTransaction(q.input, q.id)

/** Note drafts left on this device (written offline, then the editor was closed). Last write wins. */
async function syncDrafts() {
  let synced = 0
  for (const key of Object.keys(localStorage)) {
    if (!key.startsWith(NOTE_DRAFT) || openDrafts.has(key)) continue
    let d: { title: string; body: string; at: number }
    try {
      d = JSON.parse(localStorage.getItem(key)!)
    } catch {
      continue
    }
    const id = key.slice(NOTE_DRAFT.length)
    try {
      let r = await saveNote(id === "new" ? null : id, d, d.at)
      // the note was deleted elsewhere: keep the text as a new note rather than lose it
      if (!r.ok && id !== "new") r = await saveNote(null, d)
      if (!r?.ok) continue
      localStorage.removeItem(key)
      if (!r.stale) synced++
    } catch (e) {
      if (isNetworkError(e)) break
    }
  }
  return synced
}

let running = false

/** Replays offline adds once the app is online and unlocked (mounted inside the unlocked layout). */
export function OfflineSync() {
  const router = useRouter()
  useEffect(() => {
    const sync = async () => {
      if (running || !navigator.onLine) return
      running = true
      try {
        const q = await drainQueue(replay)
        const notes = await syncDrafts()
        const n = q.synced + notes
        if (n) toast.success(`Synced ${n} offline ${n === 1 ? "change" : "changes"}`)
        for (const error of q.failed) toast.error(`An offline change wasn't saved: ${error}`)
        if (q.stuck) toast.error(`${q.stuck} offline ${q.stuck === 1 ? "change is" : "changes are"} still waiting. Reload Lifo to try again.`)
        if (n || q.failed.length) router.refresh()
      } finally {
        running = false
      }
    }
    void sync()
    window.addEventListener("online", sync)
    return () => window.removeEventListener("online", sync)
  }, [router])
  return null
}
