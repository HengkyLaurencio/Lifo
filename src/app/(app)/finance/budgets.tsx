"use client"

import { useState } from "react"
import { CategoryIcon } from "@/components/category-icon"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { budgetProgress, formatIDR } from "@/lib/finance"
import { cn } from "@/lib/utils"
import { copyBudgets, setBudget } from "./actions"
import { AmountInput, type Tone, useAction } from "./finance-client"

/** FN-06: one category's budget for the month: teal progress, red past 100%. */
export function BudgetRow({
  categoryId,
  name,
  icon,
  tone,
  spent,
  limit,
  month,
  monthLabel,
}: {
  categoryId: string
  name: string
  icon: string | null
  tone: Tone
  spent: number
  limit: number | null
  month: string
  monthLabel: string
}) {
  const [open, setOpen] = useState(false)
  const [amount, setAmount] = useState(limit)
  const [pending, run] = useAction()
  const p = limit ? budgetProgress(spent, limit) : null
  return (
    <li className="flex flex-col gap-2 py-3 [&+&]:border-t [&+&]:border-line">
      <div className="flex items-center gap-3">
        <CategoryIcon icon={icon} tone={tone} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] leading-[22px] font-semibold">{name}</span>
          <span className="block text-[13px] leading-[18px] text-ink-muted tabular-nums">
            {limit ? `${formatIDR(spent)} / ${formatIDR(limit)}` : `${formatIDR(spent)} spent · no budget`}
          </span>
        </span>
        <Button
          size="sm"
          variant={limit ? "ghost" : "soft"}
          onClick={() => {
            setAmount(limit)
            setOpen(true)
          }}
        >
          {limit ? "Edit" : "Set budget"}
        </Button>
      </div>
      {p && (
        <div className="flex items-center gap-3">
          <div
            role="progressbar"
            aria-label={`${name} budget`}
            aria-valuenow={p.pct}
            aria-valuemin={0}
            aria-valuemax={100}
            className="h-1.5 flex-1 overflow-hidden rounded-full bg-sunken"
          >
            <span className={cn("block h-full rounded-full transition-[width] duration-500 ease-out", p.over ? "bg-negative" : "bg-orange")} style={{ width: `${Math.min(p.pct, 100)}%` }} />
          </div>
          <span className={cn("w-12 text-right text-[13px] font-bold tabular-nums", p.over && "text-negative")}>{p.pct}%</span>
        </div>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogTitle className="text-xl leading-7 font-bold">{name} budget</DialogTitle>
          <DialogDescription className="text-sm text-ink-muted">Limit for {monthLabel}.</DialogDescription>
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault()
              run(() => setBudget(categoryId, month, amount), "Budget saved", () => setOpen(false))
            }}
          >
            <AmountInput value={amount} onChange={setAmount} label="Monthly limit" />
            <div className="flex justify-between gap-2">
              {limit ? (
                <Button type="button" variant="ghost" disabled={pending} onClick={() => run(() => setBudget(categoryId, month, null), "Budget removed", () => setOpen(false))}>
                  Remove
                </Button>
              ) : (
                <span />
              )}
              <Button type="submit" variant="primary" disabled={pending || !amount}>
                Save
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </li>
  )
}

export function CopyBudgetsButton({ month, from }: { month: string; from: string }) {
  const [pending, run] = useAction()
  return (
    <Button variant="soft" disabled={pending} onClick={() => run(() => copyBudgets(month), "Budgets copied")}>
      Copy from {from}
    </Button>
  )
}
