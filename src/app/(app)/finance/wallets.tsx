"use client"

import { MoreHorizontalIcon, PlusIcon } from "lucide-react"
import Link from "next/link"
import { useState } from "react"
import { toast } from "sonner"
import { useOpenParam } from "@/components/use-open-param"
import { undoAction, useActionTransition } from "@/components/use-action-transition"
import { fieldLabel, hint, select } from "@/components/form"
import { DetailAmount, DetailView } from "@/components/detail-view"
import { LinkedItems } from "@/components/linked-items"
import { Button, buttonVariants } from "@/components/ui/button"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { amountValue, formatIDR, groupDigits, typeAmount, WALLET_LABELS, WALLET_TYPES, type WalletType } from "@/lib/finance"
import { cn } from "@/lib/utils"
import { adjustBalance, saveWallet, setTransactionDeleted, setWalletArchived } from "./actions"
import { useAction } from "./finance-client"

export type WalletView = {
  id: string
  name: string
  type: WalletType
  openingBalance: number
  balance: number
  archived: boolean
  statementDay?: number | null
  dueDay?: number | null
}
const ordinal = (n: number) => `${n}${[, "st", "nd", "rd"][(n % 100 >> 3) ^ 1 && n % 10] || "th"}`
const dayOptions = Array.from({ length: 31 }, (_, i) => i + 1)

const minus = /^\s*[-−]/

/** The text of an amount that may start with a minus; `value` is null while it is empty or unfinished. */
function useSignedAmount(initial?: number) {
  const [text, setText] = useState(initial === undefined ? "" : (initial < 0 ? "-" : "") + groupDigits(Math.abs(initial)))
  const digits = text.replace(minus, "")
  const amount = /^0+$/.test(digits) ? 0 : amountValue(digits)
  return {
    text,
    empty: !digits,
    value: amount === null ? null : minus.test(text) ? -amount : amount,
    change: (next: string) => setText((minus.test(next) ? "-" : "") + typeAmount(digits, next.replace(minus, ""))),
  }
}

function WalletForm({ wallet, onDone, onCancel, submit }: { wallet?: WalletView; onDone?: () => void; onCancel?: () => void; submit: string }) {
  const [name, setName] = useState(wallet?.name ?? "")
  const [type, setType] = useState<WalletType>(wallet?.type ?? "bank")
  const opening = useSignedAmount(wallet?.openingBalance)
  const [statementDay, setStatementDay] = useState(wallet?.statementDay ?? null)
  const [dueDay, setDueDay] = useState(wallet?.dueDay ?? null)
  const [error, setError] = useState<string>()
  const [pending, start] = useActionTransition()
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault()
        if (opening.value === null && !opening.empty) return setError("Enter the balance as a number, e.g. 1.5jt or 1,500,000")
        start(async () => {
          const r = await saveWallet(wallet?.id ?? null, { name, type, openingBalance: opening.value ?? 0, statementDay, dueDay })
          if (!r.ok) return setError(r.error)
          onDone?.()
          toast.success(wallet ? "Account saved" : "Account added")
        })
      }}
    >
      <label className="flex flex-col gap-1.5">
        <span className={fieldLabel}>Name</span>
        <Input value={name} maxLength={50} placeholder="e.g. BCA, GoPay, Cash" onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="flex flex-col gap-1.5">
        <span className={fieldLabel}>Type</span>
        <select className={select} value={type} onChange={(e) => setType(e.target.value as WalletType)}>
          {WALLET_TYPES.map((t) => (
            <option key={t} value={t}>
              {WALLET_LABELS[t]}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1.5">
        <span className={fieldLabel}>{wallet ? "Opening balance" : "Current balance"}</span>
        <Input
          inputMode="numeric"
          value={opening.text}
          placeholder="0"
          onChange={(e) => opening.change(e.target.value)}
        />
        <span className="text-xs leading-4 text-ink-muted">In rupiah. Start with − for a credit card you owe.</span>
      </label>
      {type === "credit" && (
        <div className="grid grid-cols-2 gap-3">
          {(
            [
              ["Statement day", statementDay, setStatementDay],
              ["Payment due day", dueDay, setDueDay],
            ] as const
          ).map(([text, v, setV]) => (
            <label key={text} className="flex flex-col gap-1.5">
              <span className={fieldLabel}>{text}</span>
              <select className={select} value={v ?? ""} onChange={(e) => setV(e.target.value ? Number(e.target.value) : null)}>
                <option value="">Not set</option>
                {dayOptions.map((d) => (
                  <option key={d} value={d}>
                    {ordinal(d)} of the month
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
      )}
      <p role="alert" className="min-h-4 text-xs text-negative">
        {error}
      </p>
      <div className="flex justify-end gap-2">
        {onCancel && (
          <Button type="button" variant="ghost" disabled={pending} onClick={onCancel}>
            Cancel
          </Button>
        )}
        <Button type="submit" variant="primary" disabled={pending || !name.trim()}>
          {submit}
        </Button>
      </div>
    </form>
  )
}

/** FN-28: the real balance of an account; the difference becomes an ordinary transaction. A card is asked for what is owed. */
function BalanceForm({ wallet, onSaved, onCancel }: { wallet: WalletView; onSaved: () => void; onCancel: () => void }) {
  const card = wallet.type === "credit"
  const real = useSignedAmount()
  // the same id when a save is repeated, a new one for another amount
  const [id, setId] = useState(() => crypto.randomUUID())
  const [error, setError] = useState<string>()
  const [pending, start] = useActionTransition()
  const off = real.value === null ? null : real.value - (card ? -wallet.balance : wallet.balance)
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault()
        const { value } = real
        if (value === null) return setError("Enter the balance as a number, e.g. 1.5jt or 1,500,000")
        start(async () => {
          const r = await adjustBalance(wallet.id, card ? -value : value, id)
          if (!r.ok) {
            setId(crypto.randomUUID())
            return setError(r.error)
          }
          onSaved()
          if (!r.difference) return void toast.success("Already right")
          toast.success(`${formatIDR(Math.abs(r.difference))} ${r.difference < 0 ? "expense" : "income"} added`, {
            duration: 5000,
            action: { label: "Undo", onClick: () => undoAction(() => setTransactionDeleted(id, true)) },
          })
        })
      }}
    >
      <label className="flex flex-col gap-1.5">
        <span className={fieldLabel}>{card ? "How much do you owe?" : "How much is in it now?"}</span>
        <Input
          inputMode="numeric"
          autoFocus
          value={real.text}
          placeholder="0"
          onChange={(e) => {
            real.change(e.target.value)
            setId(crypto.randomUUID())
            setError(undefined)
          }}
        />
        <span className={hint}>{card ? "In rupiah. Start with − if you paid too much." : "In rupiah, as your bank or wallet shows it."}</span>
      </label>
      <p aria-live="polite" className="min-h-5 text-sm leading-5 font-semibold tabular-nums">
        {off === null ? "" : off ? `${formatIDR(Math.abs(off))} ${off < 0 ? "less" : "more"} than Lifo has` : "The same as Lifo has"}
      </p>
      <p className={hint}>The difference is added as a transaction in Other. You can change it later.</p>
      <p role="alert" className="min-h-4 text-xs text-negative">
        {error}
      </p>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" disabled={pending} onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" disabled={pending || real.empty}>
          Save
        </Button>
      </div>
    </form>
  )
}

/** AC-05 onboarding step: shown on Finance until the first account exists. */
export function FirstWallet() {
  return (
    <section aria-labelledby="first-wallet" className="mx-auto flex w-full max-w-md flex-col gap-3 rounded-lg bg-surface p-5 shadow-card">
      <h2 id="first-wallet" className="text-base leading-6 font-bold">
        Add your first account
      </h2>
      <p className="text-sm leading-5 text-ink-muted">Where is your money now? Add a bank, e-wallet or cash with its balance today.</p>
      <WalletForm submit="Add account" />
    </section>
  )
}

/** FN-01/04: accounts with their balance, negative ones in red; each opens its detail (CX-07). */
export function WalletList({ wallets }: { wallets: WalletView[] }) {
  const [linked, clearLinked] = useOpenParam()
  const fromLink = wallets.some((w) => w.id === linked)
  const [tapped, setTapped] = useState(false)
  const open = tapped || fromLink
  // kept while the dialog closes, so it doesn't change on the way out; id null = a new account
  const [picked, setItem] = useState<{ id: string | null; mode: "view" | "edit" | "check" }>({ id: null, mode: "edit" })
  const item = fromLink ? { id: linked, mode: "view" as const } : picked
  const setOpen = (o: boolean) => (setItem(item), setTapped(o), clearLinked())
  const show = (id: string | null, mode: "view" | "edit" | "check") => (setOpen(true), setItem({ id, mode }))
  const [pending, run] = useAction()
  const shown = wallets.find((w) => w.id === item.id)
  const archive = (w: WalletView) =>
    run(() => setWalletArchived(w.id, !w.archived), w.archived ? "Account unarchived" : "Account archived", () => setOpen(false))
  const row = (w: WalletView) => (
    <li key={w.id} className={cn("flex h-14 items-center gap-3", w.archived && "opacity-60")}>
      <button type="button" onClick={() => show(w.id, "view")} className="min-w-0 flex-1 text-left">
        <span className="block truncate text-[15px] leading-[22px] font-semibold">{w.name}</span>
        <span className="block text-[13px] leading-[18px] text-ink-muted">
          {WALLET_LABELS[w.type]}
          {w.type === "credit" && w.dueDay ? ` · due the ${ordinal(w.dueDay)}` : ""}
        </span>
      </button>
      <span className={cn("text-[15px] font-bold tabular-nums", w.balance < 0 && "text-negative")}>{formatIDR(w.balance)}</span>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="ghost" size="icon" aria-label={`${w.name} options`} disabled={pending} />}>
          <MoreHorizontalIcon />
        </DropdownMenuTrigger>
        <DropdownMenuContent className="w-44">
          <DropdownMenuItem onClick={() => show(w.id, "edit")}>Edit</DropdownMenuItem>
          <DropdownMenuItem onClick={() => archive(w)}>{w.archived ? "Unarchive" : "Archive"}</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  )
  const archived = wallets.filter((w) => w.archived)
  return (
    <section aria-labelledby="wallets-title" className="flex flex-col gap-1 rounded-lg bg-surface p-5 shadow-card">
      <div className="flex items-center justify-between">
        <h2 id="wallets-title" className="text-base leading-6 font-bold">
          Accounts
        </h2>
        <Button variant="ghost" size="icon" aria-label="New account" onClick={() => show(null, "edit")}>
          <PlusIcon />
        </Button>
      </div>
      <ul className="flex flex-col">{wallets.filter((w) => !w.archived).map(row)}</ul>
      {archived.length > 0 && (
        <>
          <span className="mt-2 text-xs font-semibold tracking-[.04em] text-ink-muted uppercase">Archived</span>
          <ul className="flex flex-col">{archived.map(row)}</ul>
        </>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogTitle className="text-xl leading-7 font-bold">{!shown ? "New account" : item.mode === "view" ? shown.name : item.mode === "check" ? `Check ${shown.name}` : "Edit account"}</DialogTitle>
          {shown && item.mode === "view" ? (
            <DetailView
              hero={<DetailAmount tone={shown.balance < 0 ? "negative" : undefined}>{formatIDR(shown.balance)}</DetailAmount>}
              rows={[
                ["Type", WALLET_LABELS[shown.type]],
                ["Opening balance", formatIDR(shown.openingBalance)],
                ["Statement day", shown.statementDay && `${ordinal(shown.statementDay)} of the month`],
                ["Payment due day", shown.dueDay && `${ordinal(shown.dueDay)} of the month`],
                ["Status", shown.archived && "Archived"],
              ]}
              secondary={
                <Button type="button" variant="ghost" disabled={pending} onClick={() => archive(shown)}>
                  {shown.archived ? "Unarchive" : "Archive"}
                </Button>
              }
              onEdit={() => show(shown.id, "edit")}
            >
              <div className="flex flex-wrap gap-2">
                <Link href={`/finance/transactions?wallet=${shown.id}`} className={buttonVariants({ variant: "soft" })}>
                  See transactions
                </Link>
                {!shown.archived && (
                  <Button type="button" onClick={() => show(shown.id, "check")}>
                    Check balance
                  </Button>
                )}
              </div>
              <LinkedItems kind="wallet" id={shown.id} />
            </DetailView>
          ) : shown && item.mode === "check" ? (
            // closes when saved: an open dialog would keep the toast's Undo out of reach
            <BalanceForm key={shown.id} wallet={shown} onSaved={() => setOpen(false)} onCancel={() => show(shown.id, "view")} />
          ) : (
            <WalletForm
              key={shown?.id ?? "new"}
              wallet={shown}
              submit={shown ? "Save" : "Add account"}
              onDone={() => (shown ? show(shown.id, "view") : setOpen(false))}
              onCancel={shown && (() => show(shown.id, "view"))}
            />
          )}
        </DialogContent>
      </Dialog>
    </section>
  )
}
