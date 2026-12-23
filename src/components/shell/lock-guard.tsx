"use client"

import { useRouter } from "next/navigation"
import { useEffect } from "react"
import { guardStep } from "@/lib/lock"
import { tellServiceWorker } from "@/lib/offline"
import { releasePush } from "@/lib/push-client"
import { unlockHref } from "@/lib/return-path"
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
      const state = res?.ok ? ((await res.json()) as { state: string }).state : null
      const step = guardStep(state, away)
      if (step === "cover") {
        tellServiceWorker("locked")
        sessionStorage.removeItem(CHAT_KEY)
        location.replace(unlockHref(location.pathname + location.search)) // a full load: the service worker answers with /offline.html
        return
      }
      lastSeen = Date.now()
      // offline but still in use: cached pages stay readable; the server checks again once online
      if (step === "stay") {
        tellServiceWorker("alive")
        if (state) tellServiceWorker("warm")
        return
      }
      tellServiceWorker(step === "sign-in" ? "signed-out" : "locked")
      sessionStorage.removeItem(CHAT_KEY) // AI: the chat lives only while the app is unlocked
      if (step === "unlock") router.replace(unlockHref(location.pathname + location.search))
      else if (step === "sign-in") {
        void releasePush().catch(() => {}) // also after "Sign out" from another device
        router.replace("/sign-in")
      }
      else router.replace("/create-pin")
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
