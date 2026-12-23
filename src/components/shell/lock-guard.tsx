"use client"

import { useRouter } from "next/navigation"
import { useEffect } from "react"
import { tellServiceWorker } from "@/lib/offline"
import { releasePush } from "@/lib/push-client"
import { unlockHref } from "@/lib/return-path"

const IDLE_LOCK_MS = 60_000 // as in lib/pin.ts and public/sw.js; importing it from there would pull zod into every page
import { CHAT_KEY } from "@/components/assistant-chat"

/**
 * Keep the session unlocked while the tab is visible (30s heartbeat). When the tab is hidden
 * the heartbeat stops, so ≥ 1 minute in the background makes the server lock the session.
 * The server decides; the client only follows. The service worker mirrors the same rule to
 * decide whether cached pages may be shown offline (public/sw.js). Offline nobody can check the PIN,
 * so after a minute away the open page is replaced by the offline screen.
 */
export function LockGuard() {
  const router = useRouter()
  useEffect(() => {
    let lastSeen = Date.now()
    const beat = async () => {
      if (document.visibilityState !== "visible") return
      const away = Date.now() - lastSeen // also grows while a laptop sleeps with the tab open
      const res = await fetch("/api/heartbeat", { method: "POST" }).catch(() => null)
      if (!res?.ok && away >= IDLE_LOCK_MS) {
        tellServiceWorker("locked")
        sessionStorage.removeItem(CHAT_KEY)
        location.replace(unlockHref(location.pathname + location.search)) // a full load: the service worker answers with /offline.html
        return
      }
      lastSeen = Date.now()
      // offline but still in use: cached pages stay readable; the server checks again once online
      if (!res?.ok) return tellServiceWorker("alive")
      const { state } = (await res.json()) as { state: string }
      if (state === "unlocked") return (tellServiceWorker("alive"), tellServiceWorker("warm"))
      tellServiceWorker(state === "signed-out" ? "signed-out" : "locked")
      sessionStorage.removeItem(CHAT_KEY) // AI: the chat lives only while the app is unlocked
      if (state === "locked") router.replace(unlockHref(location.pathname + location.search))
      else if (state === "signed-out") {
        void releasePush().catch(() => {}) // also after "Sign out" from another device
        router.replace("/sign-in")
      }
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
