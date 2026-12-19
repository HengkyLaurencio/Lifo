"use client"

import { useState } from "react"
import { SlidingPill } from "@/components/sliding-pill"
import { cn } from "@/lib/utils"

/** Segmented: 2–4 options in a sunken pill track. */
export function Segmented<T extends string | number>({
  label,
  options,
  value,
  onChange,
  full,
  className,
}: {
  label: string
  options: readonly (readonly [T, string])[]
  value: T
  onChange: (v: T) => void
  full?: boolean
  className?: string
}) {
  // the pill moves on tap, also when onChange navigates and `value` only changes after the route commits
  const [picked, setPicked] = useState(value)
  const [prev, setPrev] = useState(value)
  if (value !== prev) {
    setPrev(value)
    setPicked(value)
  }
  return (
    <div role="group" aria-label={label} className={cn("relative isolate inline-flex gap-1 rounded-full bg-sunken p-1", full && "flex", className)}>
      <SlidingPill className="rounded-full bg-surface shadow-card" />
      {options.map(([v, text]) => (
        <button
          key={v}
          type="button"
          aria-pressed={v === picked}
          onClick={() => {
            setPicked(v)
            onChange(v)
          }}
          className={cn(
            "tap relative h-9 rounded-full px-4 text-sm font-semibold whitespace-nowrap text-ink-muted press duration-300 aria-pressed:text-ink",
            full && "flex-1 px-2",
          )}
        >
          {text}
        </button>
      ))}
    </div>
  )
}
