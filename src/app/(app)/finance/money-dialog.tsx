"use client"

import { useState } from "react"
import { toast } from "sonner"
import { useActionTransition } from "@/components/use-action-transition"
import { fieldError, fieldLabel, select } from "@/components/form"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { AmountInput } from "./finance-client"

type Move = { amount: number; walletId: string; occurredOn: string }
type Result = { ok: boolean; error?: string; field?: string }

/** Amount + account + date, for goal deposits/withdrawals and debt repayments. */
export function MoneyDialog({
  open,
  onOpenChange,
  title,
  description,
  accountLabel,
  wallets,
  today,
  initialAmount = null,
  submit,
  done,
  onSubmit,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  title: string
  description: string
  accountLabel: string
  wallets: { id: string; name: string }[]
  today: string
  initialAmount?: number | null
  submit: string
  done: string
  onSubmit: (m: Move) => Promise<Result>
}) {
  const [amount, setAmount] = useState<number | null>(initialAmount)
  const [walletId, setWalletId] = useState(wallets[0]?.id ?? "")
  const [occurredOn, setOccurredOn] = useState(today)
  const [error, setError] = useState<{ text?: string; field?: string }>({})
  const [pending, start] = useActionTransition()
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogTitle className="text-xl leading-7 font-bold">{title}</DialogTitle>
        <DialogDescription className="text-sm text-ink-muted">{description}</DialogDescription>
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault()
            start(async () => {
              const r = await onSubmit({ amount: amount ?? 0, walletId, occurredOn })
              if (!r.ok) return setError({ text: r.error, field: r.field })
              onOpenChange(false)
              toast.success(done)
            })
          }}
        >
          <AmountInput value={amount} onChange={setAmount} error={error.field === "amount" ? error.text : undefined} />
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1.5">
              <span className={fieldLabel}>{accountLabel}</span>
              <select className={select} value={walletId} onChange={(e) => setWalletId(e.target.value)}>
                {wallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
              {error.field === "walletId" && <span className={fieldError}>{error.text}</span>}
            </label>
            <label className="flex flex-col gap-1.5">
              <span className={fieldLabel}>Date</span>
              <input type="date" required className={select} value={occurredOn} onChange={(e) => setOccurredOn(e.target.value)} />
            </label>
          </div>
          <p role="alert" className="min-h-4 text-xs text-negative">
            {error.field === "amount" || error.field === "walletId" ? null : error.text}
          </p>
          <Button type="submit" variant="primary" disabled={pending || !amount || !walletId}>
            {submit}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  )
}
