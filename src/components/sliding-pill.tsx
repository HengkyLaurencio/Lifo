"use client"

import { useId, useLayoutEffect, useRef } from "react"
import { cn } from "@/lib/utils"

const ACTIVE = '[aria-current="page"], [aria-pressed="true"]'

/**
 * The active-item highlight of a tab group, as one element that slides between items.
 * Put it first inside the group's container (which needs `relative isolate`); it follows the item with
 * aria-current="page" / aria-pressed="true". Tab links carry `data-tab` so a tap moves it before the navigation finishes.
 * `target` narrows what it covers inside the item (e.g. "svg" for the bottom nav's icon circle); `pad` grows it.
 */
export function SlidingPill({ className, target, pad = 0 }: { className?: string; target?: string; pad?: number }) {
  const ref = useRef<HTMLSpanElement>(null)
  const name = `pills-${useId().replace(/[^a-zA-Z0-9]/g, "")}`

  useLayoutEffect(() => {
    const pill = ref.current
    const box = pill?.parentElement
    if (!pill || !box) return
    // its own view-transition layer, shown live: a page crossfade would otherwise leave a ghost of the moving pill
    if (!box.style.viewTransitionName) box.style.viewTransitionName = name
    box.style.setProperty("view-transition-class", "live")
    let first = true
    const place = (item: Element | null) => {
      const el = item && target ? item.querySelector(target) : item
      if (!el || !el.getClientRects().length) {
        pill.style.opacity = "0"
        return
      }
      const r = el.getBoundingClientRect()
      const b = box.getBoundingClientRect()
      const k = b.width / box.offsetWidth || 1 // inside a dialog that is still zooming in
      // no slide from the corner on first paint
      pill.style.transitionDuration = first ? "0s" : ""
      pill.style.opacity = "1"
      pill.style.width = `${r.width / k + pad * 2}px`
      pill.style.height = `${r.height / k + pad * 2}px`
      pill.style.transform = `translate(${(r.left - b.left) / k + box.scrollLeft - pad}px, ${(r.top - b.top) / k + box.scrollTop - pad}px)`
      first = false
    }
    const sync = () => place(box.querySelector(ACTIVE))
    sync()
    // tap feedback: the tapped tab turns active now (pill and text together); React sets the same aria-current when the route commits
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element).closest("a[data-tab]")
      if (!a || !box.contains(a) || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey) return
      box.querySelectorAll('a[data-tab][aria-current="page"]').forEach((o) => o !== a && o.removeAttribute("aria-current"))
      a.setAttribute("aria-current", "page")
    }
    const mo = new MutationObserver(sync)
    mo.observe(box, { subtree: true, childList: true, attributeFilter: ["aria-current", "aria-pressed"] })
    const ro = new ResizeObserver(sync)
    ro.observe(box)
    box.addEventListener("click", onClick)
    return () => {
      mo.disconnect()
      ro.disconnect()
      box.removeEventListener("click", onClick)
    }
  }, [target, pad, name])

  return (
    <span
      ref={ref}
      aria-hidden="true"
      className={cn(
        "pointer-events-none absolute top-0 left-0 -z-10 opacity-0 transition-[transform,width,height,opacity] duration-300 ease-[cubic-bezier(0.2,0,0,1)]",
        className,
      )}
    />
  )
}
