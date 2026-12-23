"use client"

import type { LucideIcon } from "lucide-react"
import { useRef, useState } from "react"
import { swipeOf } from "@/lib/swipe"
import { cn } from "@/lib/utils"

/**
 * CX-08: swipe left on a row (phones) to reveal its actions, swipe right to hide them.
 * Spread `handlers` on the row element and give it the `group` class.
 */
export function useSwipe() {
  const [open, setOpen] = useState(false)
  const from = useRef<{ x: number; y: number } | null>(null)
  return {
    open,
    handlers: {
      onTouchStart: (e: React.TouchEvent) => void (from.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }),
      onTouchEnd: (e: React.TouchEvent) => {
        if (!from.current) return
        const { clientX, clientY } = e.changedTouches[0]
        const swipe = swipeOf(clientX - from.current.x, clientY - from.current.y)
        from.current = null
        if (swipe) setOpen(swipe === "open")
      },
    },
  }
}

/** Shown on hover or keyboard focus (desktop) or after a swipe (phones). */
export function RowActions({ open, children, className }: { open?: boolean; children: React.ReactNode; className?: string }) {
  return (
    <span className={cn("flex-none items-center gap-1", open ? "flex" : "hidden group-focus-within:flex group-hover:flex", className)}>
      {children}
    </span>
  )
}

export function RowAction({ label, icon: Icon, onClick }: { label: string; icon: LucideIcon; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label.split(":")[0]}
      onClick={onClick}
      className="tap relative grid size-9 place-items-center rounded-full bg-sunken text-ink-muted press hover:bg-brand-soft hover:text-brand-ink focus-visible:bg-brand-soft focus-visible:text-brand-ink"
    >
      <Icon className="size-4" />
    </button>
  )
}
