"use client"

import { MoreHorizontalIcon, PlusIcon, Trash2Icon } from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"
import { useRowSheet } from "@/components/use-open-param"
import { useActionTransition } from "@/components/use-action-transition"
import { fieldError, fieldLabel, grabber, select, sheetBody } from "@/components/form"
import { Segmented } from "@/components/segmented"
import { DetailAmount, DetailView } from "@/components/detail-view"
import { LinkedItems } from "@/components/linked-items"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet"
import { formatDue } from "@/lib/dates"
import { formatIDR } from "@/lib/finance"
import { dueChip } from "@/lib/subscriptions"
import { cn } from "@/lib/utils"
import { AmountInput } from "../finance-client"
import { MoneyDialog } from "../money-dialog"
import { type HistoryItem, ItemHistory } from "../parts"
import { deleteDebt, recordRepayment, saveDebt, setDebtSettled } from "./actions"

type Direction = "i_owe" | "owed_to_me"
type Wallet = { id: string; name: string }
export type DebtView = {
  id: string
  direction: Direction
  person: string
  amount: number
  dueDate: string | null
  note: string | null
  paid: number
  settled: boolean
  history: HistoryItem[]
}

export function NewDebtButton() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button variant="primary" onClick={() => setOpen(true)}>
        <PlusIcon /> Add debt
      </Button>
      <DebtSheet key={String(open)} open={open} onOpenChange={setOpen} />
    </>
  )
}

/** FN-23: who, how much is left, due chip; opens its detail (CX-07); record a repayment, settle, edit, delete. */
export function DebtRow({ debt, wallets, today }: { debt: DebtView; wallets: Wallet[]; today: string }) {
  const [sheet, setSheet] = useRowSheet<"view" | "edit">(debt.id, "view")
  const [paying, setPaying] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [pending, start] = useActionTransition()
  const left = Math.max(debt.amount - debt.paid, 0)
  const chip = !debt.settled && debt.dueDate ? dueChip(debt.dueDate, today) : null
  const owe = debt.direction === "i_owe"
  const act = (fn: () => Promise<unknown>, done: string) =>
    start(async () => {
      await fn()
      toast.success(done)
    })
  return (
    <li className={cn("flex flex-col gap-2 py-3 [&+&]:border-t [&+&]:border-line", debt.settled && "opacity-60")}>
      <div className="flex items-center gap-3">
        <button type="button" onClick={() => setSheet("view")} className="min-w-0 flex-1 text-left">
          <span className="block truncate text-[15px] leading-[22px] font-semibold">{debt.person}</span>
          <span className="block truncate text-[13px] leading-[18px] text-ink-muted">
            {debt.settled ? "Settled" : debt.paid ? `${formatIDR(debt.paid)} of ${formatIDR(debt.amount)} paid back` : formatIDR(debt.amount)}
            {!debt.settled && debt.dueDate ? ` · due ${formatDue(debt.dueDate, null, today)}` : ""}
            {debt.note ? ` · ${debt.note}` : ""}
          </span>
        </button>
        <span className="flex flex-col items-end gap-1">
          <span className="text-[15px] font-bold tabular-nums">{formatIDR(left)}</span>
          {chip && (
            <span
              className={cn(
                "inline-flex h-[22px] items-center rounded-full px-2 text-[11px] font-semibold whitespace-nowrap",
                chip.tone === "danger" ? "bg-negative text-on-negative" : "bg-peach-soft text-peach-ink",
              )}
            >
              {chip.label}
            </span>
          )}
        </span>
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="ghost" size="icon" aria-label={`${debt.person} options`} />}>
            <MoreHorizontalIcon />
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-44">
            <DropdownMenuItem onClick={() => setSheet("edit")}>Edit</DropdownMenuItem>
            <DropdownMenuItem onClick={() => act(() => setDebtSettled(debt.id, !debt.settled), debt.settled ? "Reopened" : "Marked as settled")}>
              {debt.settled ? "Reopen" : "Mark as settled"}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setDeleting(true)}>Delete</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {!debt.settled && wallets.length > 0 && (
        <div className="flex justify-end">
          <Button size="sm" variant="soft" onClick={() => setPaying(true)}>
            {owe ? "Pay back" : "Got paid back"}
          </Button>
        </div>
      )}
      <DebtSheet
        key={String(sheet)}
        open={!!sheet}
        onOpenChange={(o) => !o && setSheet(null)}
        debt={debt}
        startIn={sheet ?? "view"}
        today={today}
        primary={
          !debt.settled &&
          wallets.length > 0 && (
            <Button type="button" variant="primary" onClick={() => (setSheet(null), setPaying(true))}>
              Record payment
            </Button>
          )
        }
        secondary={
          <Button type="button" variant="ghost" onClick={() => (setSheet(null), setDeleting(true))}>
            <Trash2Icon /> Delete
          </Button>
        }
      />
      <Dialog open={deleting} onOpenChange={setDeleting}>
        <DialogContent>
          <DialogTitle className="text-xl leading-7 font-bold">Delete this debt?</DialogTitle>
          <DialogDescription className="text-sm text-ink-muted">Repayments already logged stay in Finance. This can&apos;t be undone.</DialogDescription>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setDeleting(false)}>
              Keep it
            </Button>
            <Button variant="destructive" disabled={pending} onClick={() => act(() => deleteDebt(debt.id), "Debt deleted")}>
              Delete
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      {paying && (
        <MoneyDialog
          open
          onOpenChange={setPaying}
          title={owe ? `Pay back ${debt.person}` : `${debt.person} paid back`}
          description={`Logged as ${owe ? "spending" : "income"} in the Debts category. Paying it all settles the debt.`}
          accountLabel={owe ? "Paid from" : "Into"}
          wallets={wallets}
          today={today}
          initialAmount={left}
          submit="Record"
          done="Repayment recorded"
          onSubmit={(m) => recordRepayment(debt.id, m)}
        />
      )}
    </li>
  )
}

/** The form, and for an existing debt its read-only detail (`primary` and `secondary` are that view's buttons). */
function DebtSheet({
  open,
  onOpenChange,
  debt,
  startIn = "edit",
  today = "",
  primary,
  secondary,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  debt?: DebtView
  startIn?: "view" | "edit"
  today?: string
  primary?: React.ReactNode
  secondary?: React.ReactNode
}) {
  const saved = () => ({
    direction: debt?.direction ?? ("i_owe" as Direction),
    person: debt?.person ?? "",
    amount: debt?.amount ?? (null as number | null),
    dueDate: debt?.dueDate ?? "",
    note: debt?.note ?? "",
  })
  const [f, setF] = useState(saved)
  const [mode, setMode] = useState(startIn)
  const [error, setError] = useState<{ text?: string; field?: string }>({})
  const [pending, start] = useActionTransition()
  const set = (p: Partial<typeof f>) => (setF({ ...f, ...p }), setError({}))
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className={sheetBody}>
        {grabber}
        <SheetTitle className="text-xl leading-7 font-bold text-ink">{!debt ? "Add debt" : mode === "view" ? debt.person : "Edit debt"}</SheetTitle>
        <SheetDescription className="sr-only">Who, how much, and when it is due</SheetDescription>
        {debt && mode === "view" ? (
          <DetailView
            hero={<DetailAmount>{formatIDR(Math.max(debt.amount - debt.paid, 0))}</DetailAmount>}
            rows={[
              ["Direction", debt.direction === "i_owe" ? "I owe" : "Owed to me"],
              ["Amount", formatIDR(debt.amount)],
              ["Paid back", debt.paid > 0 && formatIDR(debt.paid)],
              ["Due", debt.dueDate && formatDue(debt.dueDate, null, today)],
              ["Status", debt.settled ? "Settled" : "Open"],
              ["Note", debt.note],
            ]}
            primary={primary}
            secondary={secondary}
            onEdit={() => (setF(saved()), setMode("edit"))}
          >
            <ItemHistory title="Repayments" items={debt.history} today={today} />
            <LinkedItems kind="debt" id={debt.id} />
          </DetailView>
        ) : (
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault()
            start(async () => {
              const r = await saveDebt(debt?.id ?? null, { ...f, amount: f.amount ?? 0 })
              if (!r.ok) return setError({ text: r.error, field: r.field })
              if (debt) setMode("view")
              else onOpenChange(false)
              toast.success(debt ? "Debt saved" : "Debt added")
            })
          }}
        >
          <Segmented
            label="Direction"
            full
            value={f.direction}
            onChange={(direction) => set({ direction })}
            options={[
              ["i_owe", "I owe"],
              ["owed_to_me", "Owed to me"],
            ]}
          />
          <label className="flex flex-col gap-1.5">
            <span className={fieldLabel}>{f.direction === "i_owe" ? "Who you owe" : "Who owes you"}</span>
            <Input value={f.person} maxLength={60} placeholder="e.g. Budi" autoFocus={!debt} onChange={(e) => set({ person: e.target.value })} />
            {error.field === "person" && <span className={fieldError}>{error.text}</span>}
          </label>
          <AmountInput value={f.amount} onChange={(amount) => set({ amount })} error={error.field === "amount" ? error.text : undefined} />
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1.5">
              <span className={fieldLabel}>Due (optional)</span>
              <input type="date" className={select} value={f.dueDate} onChange={(e) => set({ dueDate: e.target.value })} />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className={fieldLabel}>Note</span>
              <Input value={f.note} maxLength={500} placeholder="e.g. Concert tickets" onChange={(e) => set({ note: e.target.value })} />
            </label>
          </div>
          <p role="alert" className="min-h-4 text-xs text-negative">
            {error.field === "person" || error.field === "amount" ? null : error.text}
          </p>
          <div className="flex gap-2">
            {debt && (
              <Button type="button" variant="ghost" disabled={pending} onClick={() => (setError({}), setMode("view"))}>
                Cancel
              </Button>
            )}
            <Button type="submit" variant="primary" className="flex-1" disabled={pending || !f.person.trim() || !f.amount}>
              Save
            </Button>
          </div>
        </form>
        )}
      </SheetContent>
    </Sheet>
  )
}
