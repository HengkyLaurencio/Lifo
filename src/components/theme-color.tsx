"use client"

import { usePathname } from "next/navigation"
import { useEffect } from "react"

/** The phone's status bar matches the top of the page: the sky where there is one ([data-sky]), the canvas elsewhere. */
export function ThemeColor() {
  const pathname = usePathname()
  useEffect(() => {
    const root = document.documentElement
    const paint = () => {
      const color = getComputedStyle(root).getPropertyValue(document.querySelector("[data-sky]") ? "--sky-0" : "--canvas").trim()
      document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.getAttribute("content") !== color && m.setAttribute("content", color))
    }
    paint()
    const mo = new MutationObserver(paint)
    mo.observe(root, { attributeFilter: ["data-theme", "data-mood"] })
    return () => mo.disconnect()
  }, [pathname])
  return null
}
