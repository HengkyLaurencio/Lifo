"use client"

import { useEffect } from "react"

/**
 * The on-screen keyboard. iOS doesn't shrink the layout when it opens, it only shifts the visible area, so fixed
 * sheets and sticky headers would stay behind at the top. This keeps CSS vars on <html> for the visible area:
 * --vv-top / --vv-h / --vv-bottom (px), and `data-typing` while a text field has focus on a touch screen
 * (the bottom nav and floating buttons step aside then). Android resizes the layout itself (viewport
 * interactive-widget=resizes-content), where these vars just match the window.
 */
export function KeyboardViewport() {
  useEffect(() => {
    const root = document.documentElement
    const vv = window.visualViewport
    let frame = 0
    const update = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        if (!vv) return
        root.style.setProperty("--vv-top", `${vv.offsetTop}px`)
        root.style.setProperty("--vv-h", `${vv.height}px`)
        root.style.setProperty("--vv-bottom", `${Math.max(0, window.innerHeight - vv.height - vv.offsetTop)}px`)
      })
    }
    const touch = window.matchMedia("(pointer: coarse)")
    const editable = (el: EventTarget | null) =>
      el instanceof HTMLElement &&
      (el.isContentEditable || el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && !/^(checkbox|radio|button|submit|reset|file|range|color|date|time|month|week|datetime-local)$/.test(el.type)))
    let typed: ReturnType<typeof setTimeout>
    const onFocus = () => {
      clearTimeout(typed)
      if (touch.matches && editable(document.activeElement)) root.setAttribute("data-typing", "")
      // late: a tap that ends the typing moves focus first, and the nav coming back under the finger would take it
      else typed = setTimeout(() => root.removeAttribute("data-typing"), 300)
    }

    update()
    vv?.addEventListener("resize", update)
    vv?.addEventListener("scroll", update)
    document.addEventListener("focusin", onFocus)
    // focusout fires before the next field gets focus: check once focus has settled
    const onBlur = () => setTimeout(onFocus)
    document.addEventListener("focusout", onBlur)
    return () => {
      cancelAnimationFrame(frame)
      clearTimeout(typed)
      vv?.removeEventListener("resize", update)
      vv?.removeEventListener("scroll", update)
      document.removeEventListener("focusin", onFocus)
      document.removeEventListener("focusout", onBlur)
    }
  }, [])
  return null
}
