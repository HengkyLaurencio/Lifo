"use client"

import { MoreHorizontalIcon, PlusIcon } from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"
import { useActionTransition } from "@/components/use-action-transition"
import { fieldError, fieldLabel, grabber, select, sheetBody } from "@/components/form"
import { Segmented } from "@/components/segmented"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet"
import { formatDue } from "@/lib/dates"
import { formatIDR } from "@/lib/finance"
import { cn } from "@/lib/utils"
import { AmountInput } from "../finance-client"
import { MoneyDialog } from "../money-dialog"
import { moveGoalMoney, saveGoal, setGoalArchived } from "./actions"
import { Pop } from "@/components/pop"

type Tone = "brand" | "peach"
type Wallet = { id: string; name: string }
export type GoalView = {
  id: string
  name: string
  targetAmount: number
  targetDate: string | null
  walletId: string | null
  tone: Tone
  saved: number
  archived: boolean
}

export function NewGoalButton({ wallets }: { wallets: Wallet[] }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button variant="primary" onClick={() => setOpen(true)}>
        <PlusIcon /> New goal
      </Button>
      <GoalSheet key={String(open)} open={open} onOpenChange={setOpen} wallets={wallets} />
    </>
  )
}

/** FN-22: progress bar, what is left, and per month needed to reach the date. */
export function GoalRow({ goal, wallets, today }: { goal: GoalView; wallets: Wallet[]; today: string }) {
  const [editing, setEditing] = useState(false)
  const [moving, setMoving] = useState<"in" | "out" | null>(null)
  const [, start] = useActionTransition()
  const pct = Math.min(100, Math.round((Math.max(goal.saved, 0) / goal.targetAmount) * 100))
  const left = Math.max(goal.targetAmount - goal.saved, 0)
  const months = goal.targetDate ? Math.max(1, (Number(goal.targetDate.slice(0, 4)) - Number(today.slice(0, 4))) * 12 + Number(goal.targetDate.slice(5, 7)) - Number(today.slice(5, 7))) : null
  const others = wallets.filter((w) => w.id !== goal.walletId)
  const account = wallets.find((w) => w.id === goal.walletId)?.name ?? "an archived account"
  return (
    <li className={cn("flex flex-col gap-2 py-4 [&+&]:border-t [&+&]:border-line", goal.archived && "opacity-60")}>
      <div className="flex items-center gap-3">
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] leading-[22px] font-semibold">{goal.name}</span>
          <span className="block text-[13px] leading-[18px] text-ink-muted">
            In {account}
            {goal.targetDate ? ` · by ${formatDue(goal.targetDate, null, today)}` : ""}
          </span>
        </span>
        <span className="text-right">
          <span className="block text-[15px] font-bold tabular-nums"><Pop value={formatIDR(goal.saved)} /></span>
          <span className="block text-xs text-ink-muted tabular-nums">of {formatIDR(goal.targetAmount)}</span>
        </span>
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="ghost" size="icon" aria-label={`${goal.name} options`} />}>
            <MoreHorizontalIcon />
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-44">
            <DropdownMenuItem onClick={() => setEditing(true)}>Edit</DropdownMenuItem>
            {!goal.archived && goal.saved > 0 && <DropdownMenuItem onClick={() => setMoving("out")}>Take money out</DropdownMenuItem>}
            <DropdownMenuItem
              onClick={() =>
                start(async () => {
                  await setGoalArchived(goal.id, !goal.archived)
                  toast.success(goal.archived ? "Goal restored" : "Goal archived")
                })
              }
            >
              {goal.archived ? "Restore" : "Archive"}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <div
        role="progressbar"
        aria-label={`${goal.name} progress`}
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        className="h-2 rounded-full bg-sunken"
      >
        <div className={cn("h-1.5 rounded-full transition-[width] duration-500 ease-out", goal.tone === "peach" ? "bg-peach-ink" : "bg-orange")} style={{ width: `${pct}%` }} />
      </div>
      <div className="flex items-center justify-between gap-3">
        <span className="text-[13px] text-ink-muted tabular-nums">
          {left === 0 ? "Reached 🎉" : `${pct}% · ${formatIDR(left)} to go${months ? ` · ${formatIDR(Math.ceil(left / months))} a month` : ""}`}
        </span>
        {!goal.archived && goal.walletId && (
          <Button size="sm" variant="soft" onClick={() => setMoving("in")} disabled={!others.length}>
            Add money
          </Button>
        )}
      </div>
      <GoalSheet key={String(editing)} open={editing} onOpenChange={setEditing} wallets={wallets} goal={goal} />
      {moving && (
        <MoneyDialog
          open
          onOpenChange={(o) => !o && setMoving(null)}
          title={moving === "in" ? `Add to ${goal.name}` : `Take from ${goal.name}`}
          description={`A transfer ${moving === "in" ? `into ${account}` : `out of ${account}`}, counted toward this goal.`}
          accountLabel={moving === "in" ? "From" : "To"}
          wallets={others}
          today={today}
          initialAmount={moving === "in" && months ? Math.ceil(left / months) : null}
          submit={moving === "in" ? "Add" : "Take out"}
          done={moving === "in" ? "Added to goal" : "Taken from goal"}
          onSubmit={(m) => moveGoalMoney(goal.id, { ...m, withdraw: moving === "out" })}
        />
      )}
    </li>
  )
}

function GoalSheet({ open, onOpenChange, wallets, goal }: { open: boolean; onOpenChange: (o: boolean) => void; wallets: Wallet[]; goal?: GoalView }) {
  const [f, setF] = useState({
    name: goal?.name ?? "",
    targetAmount: goal?.targetAmount ?? (null as number | null),
    targetDate: goal?.targetDate ?? "",
    walletId: goal?.walletId ?? wallets[0]?.id ?? "",
    tone: goal?.tone ?? ("brand" as Tone),
  })
  const [error, setError] = useState<{ text?: string; field?: string }>({})
  const [pending, start] = useActionTransition()
  const set = (p: Partial<typeof f>) => (setF({ ...f, ...p }), setError({}))
  const err = (k: string) => (error.field === k ? <span className={fieldError}>{error.text}</span> : null)
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className={sheetBody}>
        {grabber}
        <SheetTitle className="text-xl leading-7 font-bold text-ink">{goal ? "Edit goal" : "New goal"}</SheetTitle>
        <SheetDescription className="sr-only">Name, target amount, date and the account the savings sit in</SheetDescription>
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault()
            start(async () => {
              const r = await saveGoal(goal?.id ?? null, { ...f, targetAmount: f.targetAmount ?? 0 })
              if (!r.ok) return setError({ text: r.error, field: r.field })
              onOpenChange(false)
              toast.success(goal ? "Goal saved" : "Goal added")
            })
          }}
        >
          <label className="flex flex-col gap-1.5">
            <span className={fieldLabel}>Name</span>
            <Input value={f.name} maxLength={60} placeholder="e.g. Emergency fund, New laptop" autoFocus={!goal} onChange={(e) => set({ name: e.target.value })} />
            {err("name")}
          </label>
          <AmountInput label="Target" value={f.targetAmount} onChange={(targetAmount) => set({ targetAmount })} error={error.field === "targetAmount" ? error.text : undefined} />
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1.5">
              <span className={fieldLabel}>Saved in</span>
              <select className={select} value={f.walletId} onChange={(e) => set({ walletId: e.target.value })}>
                {wallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
              {err("walletId")}
            </label>
            <label className="flex flex-col gap-1.5">
              <span className={fieldLabel}>By (optional)</span>
              <input type="date" className={select} value={f.targetDate} onChange={(e) => set({ targetDate: e.target.value })} />
            </label>
          </div>
          <div className="flex flex-col gap-1.5">
            <span className={fieldLabel}>Color</span>
            <Segmented label="Color" full value={f.tone} onChange={(tone) => set({ tone })} options={[["brand", "Teal"], ["peach", "Peach"]]} />
          </div>
          <p role="alert" className="min-h-4 text-xs text-negative">
            {error.field ? null : error.text}
          </p>
          <Button type="submit" variant="primary" disabled={pending || !f.name.trim() || !f.targetAmount}>
            Save
          </Button>
        </form>
      </SheetContent>
    </Sheet>
  )
}
