"use client"

import { useTheme } from "next-themes"
import { useEffect } from "react"

/** The theme saved on the account (user_settings.theme) wins over the device's local choice. */
export function ThemeSync({ theme }: { theme: string }) {
  const { theme: local, setTheme } = useTheme()
  useEffect(() => {
    if (local !== theme) setTheme(theme)
    // only when the account theme changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [theme])
  return null
}
