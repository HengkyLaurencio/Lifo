"use client"

import { PlusIcon, Trash2Icon } from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"
import { useRowSheet } from "@/components/use-open-param"
import { undoAction, useActionTransition } from "@/components/use-action-transition"
import { Segmented } from "@/components/segmented"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet"
import { formatIDR } from "@/lib/finance"
import { AmountInput } from "../finance-client"
import { DetailAmount, DetailView } from "@/components/detail-view"
import { LinkedItems } from "@/components/linked-items"
import { daysBetween, formatDue } from "@/lib/dates"
import { CYCLE_UNITS, type CycleUnit, OVERDUE_AFTER_DAYS } from "@/lib/subscriptions"
import { cn } from "@/lib/utils"
import { deleteSubscription, resolveCharge, saveSubscription, setSubscriptionStatus, undoCharge } from "./actions"
import { fieldError, fieldLabel, grabber, select } from "@/components/form"

type Tone = "brand" | "peach"
type Status = "active" | "paused" | "cancelled"
type Kind = "expense" | "income" | "transfer"
export type SubForm = {
  kind: Kind
  name: string
  amount: number | null
  cycleUnit: CycleUnit
  cycleCount: number
  nextBillingDate: string
  walletId: string
  toWalletId: string
  categoryId: string
  reminderDaysBefore: number
  tone: Tone
  trialEndsOn: string
}
export type SubView = {
  id: string
  name: string
  initial: string
  tone: Tone
  amount: number
  status: Status
  meta: string
  chip: { label: string; tone: "danger" | "peach" } | null
  /** the bill Paid/Skip acts on, when it is offered */
  confirmDue: string | null
  form: SubForm
  history: { dueDate: string; amount: number; status: "pending" | "paid" | "skipped" }[]
}
export type Choices = { wallets: { id: string; name: string }[]; categories: { id: string; name: string; kind: "income" | "expense" }[] }

const DONE: Record<Kind, string> = { expense: "Paid", income: "Received", transfer: "Moved" }

const UNIT_LABELS: Record<CycleUnit, string> = { week: "week(s)", month: "month(s)", year: "year(s)" }
const REMIND = [
  [0, "On the day only"],
  [1, "1 day before"],
  [2, "2 days before"],
  [3, "3 days before"],
  [7, "1 week before"],
] as const

/** SubscriptionList row (.hr-sub): initial logo, name, cycle + date, amount, due chip; Paid/Skip near the bill. */
export function SubscriptionRow({ sub, choices, today }: { sub: SubView; choices: Choices; today: string }) {
  const [sheet, setSheet] = useRowSheet(sub.id, true)
  const open = !!sheet
  const setOpen = (o: boolean) => setSheet(o || null)
  const [pending, start] = useActionTransition()
  const muted = sub.status !== "active"
  const resolve = (paid: boolean) =>
    sub.confirmDue &&
    start(async () => {
      const r = await resolveCharge(sub.id, sub.confirmDue!, paid)
      if (!r.ok) return void toast.error(r.error)
      toast(paid ? `${sub.name} ${DONE[sub.form.kind].toLowerCase()} · ${formatIDR(sub.amount)}` : `${sub.name} skipped`, {
        duration: 5000,
        action: r.chargeId ? { label: "Undo", onClick: () => undoAction(() => undoCharge(r.chargeId!)) } : undefined,
      })
    })
  return (
    <li className="flex flex-col gap-2 py-3 [&+&]:border-t [&+&]:border-line">
      <div className="flex items-center gap-3">
        <button type="button" onClick={() => setOpen(true)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
          <span
            aria-hidden="true"
            className={cn(
              "grid size-10 flex-none place-items-center rounded-md text-base font-bold",
              sub.tone === "peach" ? "bg-peach-soft text-peach-ink" : "bg-brand-soft text-brand-ink",
            )}
          >
            {sub.initial}
          </span>
          <span className="min-w-0 flex-1">
            <span className={cn("block truncate text-[15px] leading-[22px] font-semibold", muted && "text-ink-muted")}>{sub.name}</span>
            <span className="block truncate text-[13px] leading-[18px] font-medium text-ink-muted">{sub.meta}</span>
          </span>
        </button>
        <span className="flex flex-col items-end gap-1">
          <span className={cn("text-[15px] font-bold whitespace-nowrap tabular-nums", muted && "text-ink-muted")}>{formatIDR(sub.amount)}</span>
          {sub.chip && (
            <span
              className={cn(
                "inline-flex h-[22px] items-center rounded-full px-2 text-[11px] font-semibold whitespace-nowrap",
                sub.chip.tone === "danger" ? "bg-negative text-on-negative" : "bg-peach-soft text-peach-ink",
              )}
            >
              {sub.chip.label}
            </span>
          )}
        </span>
      </div>
      {sub.confirmDue && (
        <div className="flex justify-end gap-2">
          <Button size="sm" variant="ghost" disabled={pending} onClick={() => resolve(false)}>
            Skip
          </Button>
          <Button size="sm" variant="soft" disabled={pending} onClick={() => resolve(true)}>
            {DONE[sub.form.kind]}
          </Button>
        </div>
      )}
      <SubscriptionSheet key={String(open)} open={open} onOpenChange={setOpen} choices={choices} today={today} sub={sub} />
    </li>
  )
}

export function NewSubscriptionButton({ choices, today, initial, label }: { choices: Choices; today: string; initial: SubForm; label?: string }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      {/* the peach total card is this screen's highlight, so the main button is soft */}
      <Button variant="soft" size={label ? "sm" : "default"} aria-label={label && `Add ${initial.name} as a subscription`} onClick={() => setOpen(true)}>
        <PlusIcon /> {label ?? "Add recurring"}
      </Button>
      <SubscriptionSheet key={String(open)} open={open} onOpenChange={setOpen} choices={choices} today={today} initial={initial} />
    </>
  )
}

/** SB-01 form; on an existing subscription also SB-06 pause/resume/cancel and delete. */
function SubscriptionSheet({
  open,
  onOpenChange,
  choices,
  today,
  sub,
  initial,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  choices: Choices
  today: string
  sub?: SubView
  initial?: SubForm
}) {
  const [f, setF] = useState<SubForm>(sub?.form ?? initial!)
  const [error, setError] = useState<{ text?: string; field?: string }>({})
  const [cancelling, setCancelling] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [endedOn, setEndedOn] = useState(today)
  const [pending, start] = useActionTransition()
  const [mode, setMode] = useState<"view" | "edit">(sub ? "view" : "edit") // CX-07
  const viewing = !!sub && mode === "view"
  const set = (patch: Partial<SubForm>) => setF({ ...f, ...patch })
  const transfer = f.kind === "transfer"
  const categories = choices.categories.filter((c) => c.kind === (f.kind === "income" ? "income" : "expense"))
  const setKind = (kind: Kind) =>
    set({
      kind,
      categoryId: kind === "transfer" ? "" : (categories.find((c) => c.id === f.categoryId && kind === f.kind) ?? choices.categories.find((c) => c.kind === (kind === "income" ? "income" : "expense")))?.id ?? "",
      toWalletId: kind === "transfer" ? (f.toWalletId || (choices.wallets.find((w) => w.id !== f.walletId)?.id ?? "")) : "",
    })
  const err = (field: string) => (error.field === field ? <span className={fieldError}>{error.text}</span> : null)
  // an archived paying account stays selectable for the subscription that uses it
  const wallets =
    f.walletId && !choices.wallets.some((w) => w.id === f.walletId) ? [...choices.wallets, { id: f.walletId, name: "Archived account" }] : choices.wallets

  const run = (fn: () => Promise<{ ok: boolean; error?: string; field?: string }>, done: string, stay = false) =>
    start(async () => {
      const r = await fn()
      if (!r.ok) return setError({ text: r.error, field: r.field })
      setCancelling(false)
      setDeleting(false)
      if (stay) setMode("view")
      else onOpenChange(false)
      toast.success(done)
    })

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="mx-auto max-h-[90dvh] max-w-lg gap-4 overflow-y-auto px-5 pt-3">
        {grabber}
        <SheetTitle className="text-xl leading-7 font-bold text-ink">{viewing ? sub.name : sub ? "Edit recurring" : "Add recurring"}</SheetTitle>
        <SheetDescription className="sr-only">A bill, a regular income or a regular transfer: name, amount, cycle and next date</SheetDescription>
        {viewing ? (
          <DetailView
            hero={<DetailAmount tone={sub.form.kind === "income" ? "positive" : undefined}>{formatIDR(sub.amount)}</DetailAmount>}
            rows={[
              ["Repeats", sub.meta],
              ["Status", sub.status[0].toUpperCase() + sub.status.slice(1)],
              [transfer ? "From" : "Account", choices.wallets.find((w) => w.id === sub.form.walletId)?.name ?? "Archived account"],
              ["To", transfer && choices.wallets.find((w) => w.id === sub.form.toWalletId)?.name],
              ["Category", choices.categories.find((c) => c.id === sub.form.categoryId)?.name],
              ["Reminder", REMIND.find(([d]) => d === sub.form.reminderDaysBefore)?.[1]],
              ["Trial ends", sub.form.trialEndsOn && formatDue(sub.form.trialEndsOn, null, today)],
            ]}
            onEdit={() => setMode("edit")}
          >
            <LinkedItems kind="subscription" id={sub.id} />
          </DetailView>
        ) : (
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault()
            run(
              () =>
                saveSubscription(sub?.id ?? null, {
                  ...f,
                  amount: f.amount ?? 0,
                  toWalletId: transfer ? f.toWalletId || null : null,
                  categoryId: transfer ? null : f.categoryId || null,
                }),
              sub ? "Saved" : "Added",
              !!sub,
            )
          }}
        >
          <Segmented
            label="Kind"
            full
            value={f.kind}
            onChange={setKind}
            options={[
              ["expense", "Bill"],
              ["income", "Income"],
              ["transfer", "Transfer"],
            ]}
          />
          <label className="flex flex-col gap-1.5">
            <span className={fieldLabel}>Name</span>
            <Input value={f.name} maxLength={80} placeholder={f.kind === "income" ? "e.g. Salary" : transfer ? "e.g. Monthly savings" : "e.g. Spotify Premium"} autoFocus={!sub} onChange={(e) => set({ name: e.target.value })} />
          </label>
          <AmountInput value={f.amount} onChange={(amount) => set({ amount })} />
          {err("amount")}
          {sub && f.amount !== sub.amount && <span className="-mt-2 text-xs leading-4 text-ink-muted">The new amount applies from the next one; past ones keep theirs.</span>}
          <div className="flex flex-col gap-1.5">
            <span className={fieldLabel}>Repeats every</span>
            <div className="grid grid-cols-[80px_1fr] gap-3">
              <Input
                aria-label="Every how many"
                inputMode="numeric"
                value={String(f.cycleCount)}
                onChange={(e) => set({ cycleCount: Math.min(Number(e.target.value.replace(/\D/g, "")) || 1, 52) })}
              />
              <select aria-label="Cycle" className={select} value={f.cycleUnit} onChange={(e) => set({ cycleUnit: e.target.value as CycleUnit })}>
                {CYCLE_UNITS.map((u) => (
                  <option key={u} value={u}>
                    {UNIT_LABELS[u]}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1.5">
              <span className={fieldLabel}>Next date</span>
              <input type="date" required className={select} value={f.nextBillingDate} onChange={(e) => set({ nextBillingDate: e.target.value })} />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className={fieldLabel}>Remind me</span>
              <select className={select} value={f.reminderDaysBefore} onChange={(e) => set({ reminderDaysBefore: Number(e.target.value) })}>
                {REMIND.map(([v, label]) => (
                  <option key={v} value={v}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1.5">
              <span className={fieldLabel}>{f.kind === "income" ? "Into" : "From"}</span>
              <select className={select} value={f.walletId} onChange={(e) => set({ walletId: e.target.value })}>
                {wallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
              {err("walletId")}
            </label>
            {transfer ? (
              <label className="flex flex-col gap-1.5">
                <span className={fieldLabel}>To</span>
                <select className={select} value={f.toWalletId} onChange={(e) => set({ toWalletId: e.target.value })}>
                  <option value="">Pick an account</option>
                  {wallets
                    .filter((w) => w.id !== f.walletId)
                    .map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                </select>
                {err("toWalletId")}
              </label>
            ) : (
              <label className="flex flex-col gap-1.5">
                <span className={fieldLabel}>Category</span>
                <select className={select} value={f.categoryId} onChange={(e) => set({ categoryId: e.target.value })}>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                {err("categoryId")}
              </label>
            )}
          </div>
          {f.kind === "expense" && (
          <label className="flex flex-col gap-1.5">
            <span className={fieldLabel}>Free trial ends (optional)</span>
            <input type="date" className={select} value={f.trialEndsOn} onChange={(e) => set({ trialEndsOn: e.target.value })} />
            <span className="text-xs leading-4 text-ink-muted">We remind you before the trial turns into a paid plan.</span>
          </label>
          )}
          <div className="flex flex-col gap-1.5">
            <span className={fieldLabel}>Logo color</span>
            <Segmented label="Logo color" full value={f.tone} onChange={(tone) => set({ tone })} options={[["brand", "Teal"], ["peach", "Peach"]]} />
          </div>
          <p role="alert" className="min-h-4 text-xs text-negative">
            {error.field ? null : error.text}
          </p>
          <div className="flex gap-2">
            {sub && (
              <Button type="button" variant="ghost" disabled={pending} onClick={() => (setF(sub.form), setError({}), setMode("view"))}>
                Cancel
              </Button>
            )}
            <Button type="submit" variant="primary" className="flex-1" disabled={pending || !f.name.trim() || !f.amount}>
              Save
            </Button>
          </div>
        </form>
        )}
        {viewing && (
          <div className="flex flex-wrap gap-2 border-t border-line pt-4">
            {sub.status === "active" && (
              <Button variant="default" disabled={pending} onClick={() => run(() => setSubscriptionStatus(sub.id, "paused"), "Subscription paused")}>
                Pause
              </Button>
            )}
            {sub.status !== "active" && (
              <Button variant="default" disabled={pending} onClick={() => run(() => setSubscriptionStatus(sub.id, "active"), "Subscription resumed")}>
                Resume
              </Button>
            )}
            {sub.status !== "cancelled" && (
              <Button variant="default" disabled={pending} onClick={() => setCancelling(true)}>
                Cancel subscription
              </Button>
            )}
            <Button variant="ghost" className="ml-auto" disabled={pending} onClick={() => setDeleting(true)}>
              <Trash2Icon /> Delete
            </Button>
          </div>
        )}
        {viewing && sub.history.length > 0 && (
          <section aria-labelledby="history-title" className="flex flex-col gap-1 border-t border-line pt-4">
            <h3 id="history-title" className={fieldLabel}>
              Billing history
            </h3>
            <ul>
              {sub.history.map((c) => {
                const late = c.status === "pending" && daysBetween(c.dueDate, today) > OVERDUE_AFTER_DAYS
                return (
                  <li key={c.dueDate} className="flex min-h-11 items-center gap-3 text-sm">
                    <span className="flex-1 font-semibold">{formatDue(c.dueDate, null, today)}</span>
                    <span className="tabular-nums">{formatIDR(c.amount)}</span>
                    <span
                      className={cn(
                        "inline-flex h-6 w-20 items-center justify-center rounded-full text-xs font-semibold",
                        c.status === "paid" && "bg-brand-soft text-brand-ink",
                        c.status === "skipped" && "bg-sunken text-ink-muted",
                        c.status === "pending" && (late ? "bg-negative text-on-negative" : "bg-peach-soft text-peach-ink"),
                      )}
                    >
                      {late ? "Overdue" : c.status[0].toUpperCase() + c.status.slice(1)}
                    </span>
                  </li>
                )
              })}
            </ul>
          </section>
        )}
        {sub && (
          <>
            <Dialog open={cancelling} onOpenChange={setCancelling}>
              <DialogContent>
                <DialogTitle className="text-xl leading-7 font-bold">Cancel {sub.name}?</DialogTitle>
                <DialogDescription className="text-sm text-ink-muted">It stops now: no more reminders, and it leaves the monthly total.</DialogDescription>
                <label className="flex flex-col gap-1.5">
                  <span className={fieldLabel}>End date</span>
                  <input type="date" className={select} value={endedOn} onChange={(e) => setEndedOn(e.target.value)} />
                </label>
                <div className="flex justify-end gap-2">
                  <Button variant="ghost" onClick={() => setCancelling(false)}>
                    Keep it
                  </Button>
                  <Button
                    variant="destructive"
                    disabled={pending || !endedOn}
                    onClick={() => run(() => setSubscriptionStatus(sub.id, "cancelled", endedOn), "Subscription cancelled")}
                  >
                    Cancel subscription
                  </Button>
                </div>
              </DialogContent>
            </Dialog>
            <Dialog open={deleting} onOpenChange={setDeleting}>
              <DialogContent>
                <DialogTitle className="text-xl leading-7 font-bold">Delete {sub.name}?</DialogTitle>
                <DialogDescription className="text-sm text-ink-muted">
                  Its bill history is deleted too. Transactions already logged stay in Finance. This can&apos;t be undone.
                </DialogDescription>
                <div className="flex justify-end gap-2">
                  <Button variant="ghost" onClick={() => setDeleting(false)}>
                    Keep it
                  </Button>
                  <Button variant="destructive" disabled={pending} onClick={() => run(() => deleteSubscription(sub.id), "Subscription deleted")}>
                    Delete
                  </Button>
                </div>
              </DialogContent>
            </Dialog>
          </>
        )}
      </SheetContent>
    </Sheet>
  )
}
