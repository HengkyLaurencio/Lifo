"use client"

import { useRouter } from "next/navigation"
import { useEffect } from "react"

/**
 * Jaga sesi tetap terbuka selama tab terlihat (heartbeat 30 dtk). Saat tab disembunyikan
 * heartbeat berhenti, sehingga ≥ 1 menit di latar belakang membuat server mengunci sesi.
 * Server yang memutuskan; client hanya mengikuti.
 */
export function LockGuard() {
  const router = useRouter()
  useEffect(() => {
    const beat = async () => {
      if (document.visibilityState !== "visible") return
      const res = await fetch("/api/heartbeat", { method: "POST" }).catch(() => null)
      if (!res?.ok) return // offline: biarkan, server tetap menolak data bila terkunci
      const { state } = (await res.json()) as { state: string }
      if (state === "locked") router.replace("/kunci")
      else if (state === "signed-out") router.replace("/masuk")
      else if (state === "no-pin") router.replace("/buat-pin")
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
