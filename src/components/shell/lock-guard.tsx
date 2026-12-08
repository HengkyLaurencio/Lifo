"use client"

import { useRouter } from "next/navigation"
import { useEffect } from "react"

/**
 * Keep the session unlocked while the tab is visible (30s heartbeat). When the tab is hidden
 * the heartbeat stops, so ≥ 1 minute in the background makes the server lock the session.
 * The server decides; the client only follows.
 */
export function LockGuard() {
  const router = useRouter()
  useEffect(() => {
    const beat = async () => {
      if (document.visibilityState !== "visible") return
      const res = await fetch("/api/heartbeat", { method: "POST" }).catch(() => null)
      if (!res?.ok) return // offline: ignore; the server still refuses data while locked
      const { state } = (await res.json()) as { state: string }
      if (state === "locked") router.replace("/unlock")
      else if (state === "signed-out") router.replace("/sign-in")
      else if (state === "no-pin") router.replace("/create-pin")
    }
    const id = setInterval(beat, 30_000)
    document.addEventListener("visibilitychange", beat)
    return () => {
      clearInterval(id)
      document.removeEventListener("visibilitychange", beat)
    }
  }, [router])
  return null
}
