"use client"

import { useEffect, useState } from "react"

// Rows rendered from server data remount on every refresh, so "new" = an id never shown before that appears right after the user submitted a form.
const seen = new Set<string>()
let lastSubmit = -Infinity
if (typeof window !== "undefined") document.addEventListener("submit", () => (lastSubmit = performance.now()), true)

/** True for a row the user just added: gets the `item-new` enter animation. Nothing animates on a plain page load. */
export function useJustAdded(id: string) {
  const [fresh] = useState(() => typeof window !== "undefined" && !seen.has(id) && performance.now() - lastSubmit < 4000)
  useEffect(() => void seen.add(id), [id])
  return fresh
}
