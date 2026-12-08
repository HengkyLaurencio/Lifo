"use client"

import { useEffect } from "react"

/** Registers /sw.js so Lifo can be installed and receive push (AC-11). */
export function ServiceWorkerRegister() {
  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {})
  }, [])
  return null
}
