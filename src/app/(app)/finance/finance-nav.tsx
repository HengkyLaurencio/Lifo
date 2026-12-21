"use client"

import { ChevronLeftIcon, ChevronRightIcon, PlusIcon } from "lucide-react"
import Link from "next/link"
import { usePathname, useSearchParams } from "next/navigation"
import { useLayoutEffect, useRef } from "react"
import { ADD_EVENT } from "@/components/shell/quick-add"
import { FINANCE_NAV } from "@/components/shell/nav-items"
import { SlidingPill } from "@/components/sliding-pill"
import { Button, buttonVariants } from "@/components/ui/button"
import { addMonths, formatMonth } from "@/lib/finance"

/** ≥768px: Finance's sections beside the page (finance/layout.tsx). */
export function FinanceMenu() {
  const pathname = usePathname()
  return (
    // 78px: the top nav's height
    <nav aria-label="Finance" className="sticky top-[calc(var(--vv-top)+78px)] hidden self-start pt-4 md:block">
      <div className="relative isolate flex flex-col gap-0.5">
        <SlidingPill className="rounded-md bg-surface shadow-card" />
        {FINANCE_NAV.map(({ href, label, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            data-tab
            aria-current={pathname === href ? "page" : undefined}
            className="flex h-11 items-center gap-3 px-3 text-sm font-semibold whitespace-nowrap text-ink-muted transition-colors duration-300 hover:text-ink aria-[current=page]:text-ink"
          >
            <Icon className="size-5 flex-none" strokeWidth={1.75} aria-hidden="true" />
            {label}
          </Link>
        ))}
      </div>
    </nav>
  )
}

/** Phones: the same sections as a scrolling row in the sticky header (PageHeader's `tabs`). */
export function FinanceTabs() {
  const pathname = usePathname()
  const ref = useRef<HTMLElement>(null)
  // each page mounts its own row: start with the active tab in the middle
  useLayoutEffect(() => {
    const row = ref.current
    const tab = row?.querySelector<HTMLElement>('[aria-current="page"]')
    if (row && tab) row.scrollLeft = tab.offsetLeft - (row.clientWidth - tab.offsetWidth) / 2
  }, [pathname])
  return (
    <nav ref={ref} aria-label="Finance" className="-mx-4 w-[calc(100%+2rem)] flex-none overflow-x-auto px-4 [scrollbar-width:none] md:hidden">
      <div className="relative isolate flex w-max min-w-full gap-5 border-b border-line">
        <SlidingPill className="border-b-2 border-orange" />
        {FINANCE_NAV.map(({ href, label }) => (
          <Link
            key={href}
            href={href}
            data-tab
            aria-current={pathname === href ? "page" : undefined}
            className="flex h-11 items-center text-sm font-semibold whitespace-nowrap text-ink-muted transition-colors duration-300 aria-[current=page]:text-ink"
          >
            {href === "/finance/subscriptions" ? "Bills" : label}
          </Link>
        ))}
      </div>
    </nav>
  )
}

/**
 * The Finance header row: month switcher (pages that read `?month=` pass `month`), and "New transaction"
 * (QuickAdd's TransactionSheet).
 */
export function FinanceNav({ month }: { month?: string }) {
  const pathname = usePathname()
  const params = useSearchParams()
  const to = (m: string) => {
    const next = new URLSearchParams(params)
    next.set("month", m.slice(0, 7))
    return `${pathname}?${next}`
  }
  const nav = buttonVariants({ variant: "ghost", size: "icon" })
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      {month ? (
        <div className="flex items-center gap-1">
          <Link href={to(addMonths(month, -1))} className={nav} aria-label="Previous month">
            <ChevronLeftIcon />
          </Link>
          <p className="min-w-24 text-center text-base leading-6 font-bold" aria-live="polite">
            {formatMonth(month, "short")} {month.slice(0, 4)}
          </p>
          <Link href={to(addMonths(month, 1))} className={nav} aria-label="Next month">
            <ChevronRightIcon />
          </Link>
        </div>
      ) : (
        <span />
      )}
      <Button variant="primary" onClick={() => window.dispatchEvent(new CustomEvent(ADD_EVENT, { detail: "transaction" }))}>
        <PlusIcon /> New transaction
      </Button>
    </div>
  )
}
