"use client"

import { useTheme } from "next-themes"
import { useEffect, useRef } from "react"
import { AUTO_KEY, moodIn, resolveTheme, TZ_KEY } from "@/lib/mood"

/** Applies a theme choice on this device, and leaves what the next page load needs for the inline script (lib/mood.ts). */
export function applyTheme(theme: string, timezone: string, setTheme: (t: string) => void) {
  const mood = moodIn(new Date(), timezone)
  document.documentElement.setAttribute("data-mood", mood)
  try {
    localStorage.setItem(TZ_KEY, timezone)
    if (theme === "auto") localStorage.setItem(AUTO_KEY, "1")
    else localStorage.removeItem(AUTO_KEY)
  } catch {}
  setTheme(resolveTheme(theme, mood))
}

/** The theme saved on the account (user_settings.theme) wins over the device's local choice; the sky follows the clock. */
export function ThemeSync({ theme, timezone }: { theme: string; timezone: string }) {
  const { setTheme } = useTheme()
  const set = useRef(setTheme)
  useEffect(() => void (set.current = setTheme))
  useEffect(() => {
    const tick = () => applyTheme(theme, timezone, set.current)
    tick()
    const id = setInterval(tick, 30_000)
    document.addEventListener("visibilitychange", tick)
    return () => {
      clearInterval(id)
      document.removeEventListener("visibilitychange", tick)
    }
  }, [theme, timezone])
  return null
}
