"use client"

import { useEffect, useRef } from "react"
import { toast } from "sonner"

const PREFIX = "lifo:form-draft:"

/** CX-05: last account/calendar/list picked, per device. */
export function lastUsed(key: string): string | null {
  return typeof localStorage === "undefined" ? null : localStorage.getItem(`lifo:last:${key}`)
}
export function rememberLast(key: string, id: string | null | undefined) {
  if (id) localStorage.setItem(`lifo:last:${key}`, id)
}

/**
 * CX-04 for new-item forms: while open, a changed form is kept as a draft; reopening restores it.
 * `key` null = editing an existing item (no draft). Call `clear()` after a successful save.
 */
export function useFormDraft<T>(key: string | null, open: boolean, value: T, dirty: boolean, restore: (v: T) => void) {
  const restored = useRef(false)
  const k = key && PREFIX + key

  useEffect(() => {
    if (!k || !open || restored.current) return
    restored.current = true
    const saved = localStorage.getItem(k)
    if (saved) restore(JSON.parse(saved) as T)
  }, [k, open, restore])

  useEffect(() => {
    if (!k || !open) return
    if (dirty) localStorage.setItem(k, JSON.stringify(value))
  }, [k, open, dirty, value])

  return {
    clear: () => k && localStorage.removeItem(k),
    /** Closing with unsaved input: the draft stays; the toast offers to discard it. */
    onClose: () => {
      restored.current = false
      if (!k || !dirty) return
      toast("Draft kept", { action: { label: "Discard", onClick: () => localStorage.removeItem(k) } })
    },
  }
}
