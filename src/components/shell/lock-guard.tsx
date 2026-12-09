"use client"

import { useRouter } from "next/navigation"
import { useEffect } from "react"
import { tellServiceWorker } from "@/lib/offline"

/**
 * Keep the session unlocked while the tab is visible (30s heartbeat). When the tab is hidden
 * the heartbeat stops, so ≥ 1 minute in the background makes the server lock the session.
 * The server decides; the client only follows. The service worker mirrors the same rule to
 * decide whether cached pages may be shown offline (public/sw.js).
 */
export function LockGuard() {
  const router = useRouter()
  useEffect(() => {
    const beat = async () => {
      if (document.visibilityState !== "visible") return
      const res = await fetch("/api/heartbeat", { method: "POST" }).catch(() => null)
      // offline: still in use, so cached pages stay readable; the server checks again once online
      if (!res?.ok) return tellServiceWorker("alive")
      const { state } = (await res.json()) as { state: string }
      if (state === "unlocked") return (tellServiceWorker("alive"), tellServiceWorker("warm"))
      tellServiceWorker(state === "signed-out" ? "signed-out" : "locked")
      if (state === "locked") router.replace("/unlock")
      else if (state === "signed-out") router.replace("/sign-in")
      else if (state === "no-pin") router.replace("/create-pin")
    }
    void beat()
    const id = setInterval(beat, 30_000)
    document.addEventListener("visibilitychange", beat)
    return () => {
      clearInterval(id)
      document.removeEventListener("visibilitychange", beat)
    }
  }, [router])
  return null
}
