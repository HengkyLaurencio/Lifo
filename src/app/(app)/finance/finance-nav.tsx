"use client"

import { ChevronLeftIcon, ChevronRightIcon, PlusIcon } from "lucide-react"
import Link from "next/link"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { Segmented } from "@/components/segmented"
import { ADD_EVENT } from "@/components/shell/quick-add"
import { FINANCE_PLAN } from "@/components/shell/nav-items"
import { Button, buttonVariants } from "@/components/ui/button"
import { addMonths, formatMonth } from "@/lib/finance"

const PLAN_TABS = FINANCE_PLAN.map((n) => [n.href, n.href === "/finance/subscriptions" ? "Bills" : n.label] as const)

/**
 * The Finance header row: month switcher (pages that read `?month=` pass `month`), "New transaction"
 * (QuickAdd's TransactionSheet), and Budgets / Bills / Goals tabs on the Plan pages (phones; the top nav lists them on desktop).
 */
export function FinanceNav({ current, month }: { current: string; month?: string }) {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const to = (m: string) => {
    const next = new URLSearchParams(params)
    next.set("month", m.slice(0, 7))
    return `${pathname}?${next}`
  }
  const nav = buttonVariants({ variant: "ghost", size: "icon" })
  const plan = PLAN_TABS.some(([href]) => href === current)
  return (
    <div className="flex flex-col gap-3">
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
      {plan && <Segmented label="Plan" options={PLAN_TABS} value={current} onChange={(href) => router.push(href)} className="self-start md:hidden" />}
    </div>
  )
}
