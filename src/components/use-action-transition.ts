"use client"

import { addTransitionType, startTransition, useCallback, useTransition } from "react"
import { toast } from "sonner"
import { failureMessage } from "@/lib/failure"

function report(e: unknown) {
  const message = failureMessage(e)
  if (message) toast.error(message)
  if (message && !message.startsWith("You seem")) console.error(e)
}

/**
 * useTransition for server actions. A plain transition hands a rejected action (offline, a server error,
 * a page older than the last deploy) to the error boundary, which replaces the page; this shows a toast instead.
 */
export function useActionTransition() {
  const [pending, start] = useTransition()
  const run = useCallback(
    (fn: () => unknown) =>
      start(async () => {
        addTransitionType("save") // no page crossfade when it refreshes (template.tsx)
        try {
          await fn()
        } catch (e) {
          report(e)
        }
      }),
    [],
  )
  return [pending, run] as const
}

/** The Undo button of a toast: runs the action and says so when it fails, instead of failing silently. */
export function undoAction(fn: () => unknown) {
  startTransition(async () => {
    addTransitionType("save")
    try {
      const r = (await fn()) as { ok?: boolean; error?: string } | undefined | void
      if (r && r.ok === false) toast.error(r.error ?? "Couldn't undo. Try again.")
    } catch (e) {
      report(e)
    }
  })
}
