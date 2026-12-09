"use client"

import { ChevronDownIcon } from "lucide-react"
import Link from "next/link"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"

export const FINANCE_SECTIONS = [
  ["/finance", "Overview"],
  ["/finance/transactions", "Transactions"],
  ["/finance/accounts", "Accounts"],
  ["/finance/budgets", "Budgets"],
  ["/finance/subscriptions", "Bills & Subscriptions"],
  ["/finance/goals", "Goals"],
  ["/finance/debts", "Debts"],
  ["/finance/report", "Report"],
  ["/finance/categories", "Categories"],
] as const
export type FinanceSection = (typeof FINANCE_SECTIONS)[number][0]

/** FN-13: the Finance section picker (links, so each section keeps its own URL). */
export function FinanceNav({ current }: { current: FinanceSection }) {
  const label = FINANCE_SECTIONS.find(([href]) => href === current)?.[1]
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`Finance section: ${label}`}
        className="inline-flex h-10 items-center gap-2 self-start rounded-full bg-sunken px-4 text-sm font-semibold text-ink transition-colors duration-150 hover:bg-line"
      >
        {label}
        <ChevronDownIcon className="size-4 text-ink-muted" aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-56">
        {FINANCE_SECTIONS.map(([href, name]) => (
          <DropdownMenuItem key={href} render={<Link href={href} aria-current={href === current ? "page" : undefined} />} className="aria-[current=page]:font-semibold aria-[current=page]:text-brand-ink">
            {name}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
