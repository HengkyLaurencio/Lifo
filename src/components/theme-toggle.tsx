"use client"

import { useTheme } from "next-themes"
import { useState } from "react"
import { Segmented } from "@/components/segmented"
import { applyTheme } from "@/components/shell/theme-sync"

const OPTIONS = [
  ["auto", "Auto"],
  ["light", "Light"],
  ["dark", "Dark"],
  ["system", "System"],
] as const

/** AC-07. `saved` is the account's choice: next-themes only knows the light or dark that Auto stands for right now. */
export function ThemeToggle({ saved, timezone, onChange }: { saved: string; timezone: string; onChange?: (theme: string) => void }) {
  const { setTheme } = useTheme()
  const [theme, pick] = useState(saved)
  return (
    <Segmented
      label="Theme"
      full
      options={OPTIONS}
      value={theme as (typeof OPTIONS)[number][0]}
      onChange={(t) => {
        pick(t)
        applyTheme(t, timezone, setTheme)
        onChange?.(t)
      }}
    />
  )
}
