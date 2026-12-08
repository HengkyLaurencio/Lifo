"use client"

import { cn } from "@/lib/utils"

/** Segmented (design-system/components/Segmented): 2–4 options in a sunken pill track. */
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
  return (
    <div role="group" aria-label={label} className={cn("inline-flex gap-1 rounded-full bg-sunken p-1", full && "flex", className)}>
      {options.map(([v, text]) => (
        <button
          key={v}
          type="button"
          aria-pressed={v === value}
          onClick={() => onChange(v)}
          className={cn(
            "h-9 rounded-full px-4 text-sm font-semibold whitespace-nowrap text-ink-muted transition-colors duration-150 aria-pressed:bg-surface aria-pressed:text-ink aria-pressed:shadow-card",
            full && "flex-1 px-2",
          )}
        >
          {text}
        </button>
      ))}
    </div>
  )
}
