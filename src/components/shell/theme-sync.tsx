"use client"

import { useTheme } from "next-themes"
import { useEffect } from "react"

/** Tema tersimpan di akun (user_settings.theme) menang atas pilihan lokal perangkat. */
export function ThemeSync({ theme }: { theme: string }) {
  const { theme: local, setTheme } = useTheme()
  useEffect(() => {
    if (local !== theme) setTheme(theme)
    // hanya saat tema akun berubah
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [theme])
  return null
}
