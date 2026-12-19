"use client"

import { Children, useState } from "react"
import { Button } from "@/components/ui/button"

/** A list that starts with its first `max` items; the rest opens in place. */
export function ShowMore({ max, label, className, children }: { max: number; label: string; className?: string; children: React.ReactNode }) {
  const [all, setAll] = useState(false)
  const items = Children.toArray(children)
  return (
    <>
      <ul aria-label={label} className={className}>
        {all ? items : items.slice(0, max)}
      </ul>
      {items.length > max && (
        <Button variant="ghost" size="sm" className="-ml-3 self-start" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? "Show less" : `Show all ${items.length}`}
        </Button>
      )}
    </>
  )
}
