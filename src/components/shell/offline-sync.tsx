"use client"

import { useRouter } from "next/navigation"
import { useEffect } from "react"
import { toast } from "sonner"
import { createTransaction } from "@/app/(app)/finance/actions"
import { saveNote } from "@/app/(app)/notes/actions"
import { createTask, quickAddTask } from "@/app/(app)/todo/actions"
import { claimDevice } from "@/lib/device-data"
import { drainQueue, isNetworkError, isRedirect, NOTE_COPIED, NOTE_DRAFT, type NoteDraft, openDrafts, type Queued } from "@/lib/offline"
import { refreshPush } from "@/lib/push-client"

const replay = (q: Queued) =>
  q.kind === "task"
    ? quickAddTask(q.text, q.listId, q.day, { id: q.id, at: q.at })
    : q.kind === "task-full"
      ? createTask(q.input, q.id)
      : createTransaction(q.input, q.id)

/** Note drafts left on this device (written offline, then the editor was closed). A note that changed elsewhere meanwhile keeps both texts. */
async function syncDrafts() {
  let synced = 0
  for (const key of Object.keys(localStorage)) {
    if (!key.startsWith(NOTE_DRAFT) || openDrafts.has(key)) continue
    let d: NoteDraft
    try {
      d = JSON.parse(localStorage.getItem(key)!)
    } catch {
      continue
    }
    const id = key.slice(NOTE_DRAFT.length)
    try {
      const text = { title: d.title, body: d.body }
      const r =
        id === "new" ? await saveNote(null, text) : await saveNote(id, text, { base: d.base ?? "", copyId: d.copyId ?? crypto.randomUUID(), sent: d.sent ?? [] })
      if (!r?.ok) continue
      localStorage.removeItem(key)
      synced++
      if (r.copied) toast.info(NOTE_COPIED)
    } catch (e) {
      if (isNetworkError(e) || isRedirect(e)) break
    }
  }
  return synced
}

let running = false

/** Replays offline adds once the app is online and unlocked (mounted inside the unlocked layout). */
export function OfflineSync({ userId, sessionId }: { userId: string; sessionId: string }) {
  const router = useRouter()
  useEffect(() => {
    claimDevice(userId)
    void refreshPush(sessionId).catch(() => {}) // tried again the next time the app opens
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
  }, [router, userId, sessionId])
  return null
}
