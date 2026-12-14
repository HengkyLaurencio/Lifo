"use client"

import { useState } from "react"

/** Shows `value`; when it changes after an action (add, edit, show/hide), it pops in. No animation on first render. */
export function Pop({ value, className }: { value: string; className?: string }) {
  const [prev, setPrev] = useState(value)
  const [changes, setChanges] = useState(0)
  if (value !== prev) {
    setPrev(value)
    setChanges(changes + 1)
  }
  return (
    <span key={changes} className={changes ? `value-pop inline-block ${className ?? ""}` : className}>
      {value}
    </span>
  )
}
