"use client"

import { useEffect } from "react"
import { syncStaleCalendars } from "@/app/(app)/settings/google-actions"

/** AG-11: the page shows Lifo's copy at once; changes from Google follow. Offline or a failed sync stays quiet, the copy is still there. */
export function GoogleSync() {
  useEffect(() => {
    syncStaleCalendars().catch(() => {})
  }, [])
  return null
}
