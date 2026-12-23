"use client"

import { useCallback, useTransition } from "react"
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
