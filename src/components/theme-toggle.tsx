"use client"

import { useSyncExternalStore } from "react"
import { useTheme } from "next-themes"
import { Button } from "@/components/ui/button"

const OPTIONS = [
  ["light", "Light"],
  ["dark", "Dark"],
  ["system", "System"],
] as const

const noopSubscribe = () => () => {}

export function ThemeToggle({ onChange }: { onChange?: (theme: string) => void }) {
  const { theme: current, setTheme } = useTheme()
  // the theme is only known after hydration; the server renders with no option selected
  const hydrated = useSyncExternalStore(noopSubscribe, () => true, () => false)
  const theme = hydrated ? current : undefined
  return (
    <div role="radiogroup" aria-label="Theme" className="inline-flex gap-1 rounded-full bg-sunken p-1">
      {OPTIONS.map(([value, label]) => (
        <Button
          key={value}
          role="radio"
          aria-checked={theme === value}
          size="sm"
          variant={theme === value ? "primary" : "ghost"}
          onClick={() => {
            setTheme(value)
            onChange?.(value)
          }}
        >
          {label}
        </Button>
      ))}
    </div>
  )
}
