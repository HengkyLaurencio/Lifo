"use client"

import { useSearchParams } from "next/navigation"
import { useState } from "react"

/** The item the address asks to open (`?open=<id>`, from lib/item-href.ts), and a way to drop it once its sheet is closed. */
export function useOpenParam() {
  const id = useSearchParams().get("open")
  const clear = () => {
    const url = new URL(location.href)
    if (!url.searchParams.has("open")) return
    url.searchParams.delete("open")
    window.history.replaceState(null, "", url) // Next keeps useSearchParams in step, without a request
  }
  return [id, clear] as const
}

/**
 * The sheet of one row: opened by a tap, or by the address (then as `asLinked`). Following a link from an open
 * sheet to another item on the page shows only that one.
 */
export function useRowSheet<S>(id: string, asLinked: S) {
  const [tapped, setTapped] = useState<S | null>(null)
  const [linked, clear] = useOpenParam()
  const sheet = !linked ? tapped : linked === id ? (tapped ?? asLinked) : null
  const setSheet = (s: S | null) => {
    setTapped(s)
    if (!s || linked !== id) clear()
  }
  return [sheet, setSheet] as const
}
