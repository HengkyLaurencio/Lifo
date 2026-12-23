"use client"

import { CameraIcon, CopyIcon, PlusIcon, SplitIcon, Trash2Icon, XIcon } from "lucide-react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useState } from "react"
import { toast } from "sonner"
import { useOpenParam } from "@/components/use-open-param"
import { undoAction, useActionTransition } from "@/components/use-action-transition"
import { CategoryIcon } from "@/components/category-icon"
import { Segmented } from "@/components/segmented"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet"
import { formatDue } from "@/lib/dates"
import { OFFLINE_SAVED, orQueue } from "@/lib/offline"
import { amountValue, formatIDR, groupDigits, typeAmount } from "@/lib/finance"
import { shrinkPhoto } from "@/lib/photo"
import { cn } from "@/lib/utils"
import {
  createTransaction,
  deleteTemplate,
  saveTemplate,
  setTransactionDeleted,
  updateTransaction,
} from "./actions"
import { Amount } from "./parts"
import { DetailAmount, DetailView } from "@/components/detail-view"
import { LinkedItems } from "@/components/linked-items"
import { RowAction, RowActions, useSwipe } from "@/components/row-actions"
import { useJustAdded } from "@/components/use-just-added"
import { fieldError as fieldErrorText, fieldLabel, formFooter, grabber, select, sheetBody } from "@/components/form"
import { lastUsed, rememberLast, useFormDraft } from "@/components/use-form-draft"

type TxType = "expense" | "income" | "transfer"
export type Tone = "brand" | "peach"
export type CategoryOption = { id: string; name: string; kind: "income" | "expense"; icon: string | null; tone: Tone; uses: number }
export type TemplateView = {
  id: string
  name: string
  type: TxType
  amount: number | null
  walletId: string | null
  toWalletId: string | null
  categoryId: string | null
  payee: string
  note: string
}
export type Options = {
  wallets: { id: string; name: string }[]
  categories: CategoryOption[]
  payees?: { name: string; categoryId: string | null }[]
  templates?: TemplateView[]
}
type Part = { categoryId: string; amount: number | null }
export type TxView = {
  id: string
  type: TxType
  amount: number
  occurredOn: string
  note: string | null
  payee?: string | null
  splits?: { categoryId: string; name: string; amount: number }[] | null
  walletId: string
  walletName: string
  toWalletId: string | null
  toWalletName: string | null
  categoryId: string | null
  categoryName: string | null
  icon: string | null
  tone: Tone | null
  hasReceipt: boolean
}
type Result = { ok: boolean; error?: string }

const choice =
  "inline-flex h-11 items-center gap-2 rounded-full border border-line pr-3.5 pl-1 text-sm font-semibold text-ink-muted transition-colors duration-150 hover:bg-sunken aria-pressed:border-action aria-pressed:bg-brand-soft aria-pressed:text-brand-ink"

/** Keeps the run-then-toast boilerplate in one place. */
export function useAction() {
  const [pending, start] = useActionTransition()
  const run = (fn: () => Promise<Result>, done?: string, after?: () => void) =>
    start(async () => {
      const r = await fn()
      if (!r.ok) return void toast.error(r.error ?? "Something went wrong")
      after?.()
      if (done) toast.success(done)
    })
  return [pending, run] as const
}

const KEYPAD = [
  ["+", "Plus"],
  ["−", "Minus"],
  ["×", "Times"],
  ["000", "Three zeros"],
] as const

/** The text of an amount field and its change handler; the text stays as typed until it is a whole number. */
function useAmountText(value: number | null, onChange: (n: number | null) => void) {
  const [text, setText] = useState(groupDigits(value))
  // the value was changed from outside (reset, draft restored): show it
  if (amountValue(text) !== value) setText(groupDigits(value))
  const change = (next: string) => {
    const t = typeAmount(text, next)
    setText(t)
    onChange(amountValue(t))
  }
  return [text, change] as const
}

/** A small amount field (split parts) with the same typing rules as AmountInput. */
function AmountField({ value, onChange, ...props }: { value: number | null; onChange: (n: number | null) => void; "aria-label": string }) {
  const [text, change] = useAmountText(value, onChange)
  return <Input inputMode="decimal" placeholder="0" value={text} aria-invalid={text !== "" && value === null} onChange={(e) => change(e.target.value)} {...props} />
}

/**
 * "Large number keypad" (FN-02) that is also a small calculator (FN-14): "25k+12.5k", "3×15000", "1.5jt".
 * Plain digits are grouped while typing; a calculation shows its result underneath.
 */
export function AmountInput({
  value,
  onChange,
  label = "Amount",
  error,
}: {
  value: number | null
  onChange: (n: number | null) => void
  label?: string
  error?: string
}) {
  const [text, change] = useAmountText(value, onChange)
  // more than a grouped whole number: show what it comes to
  const expression = text !== groupDigits(value) && text !== "0"
  return (
    <div className="flex flex-col items-center gap-2 rounded-lg bg-sunken px-4 py-4">
      <label className="flex flex-col items-center gap-1">
        <span className={fieldLabel}>{label}</span>
        <span className="flex items-baseline gap-2">
          <span className="font-display text-xl font-light text-ink-muted">IDR</span>
          <input
            inputMode="decimal"
            autoComplete="off"
            placeholder="0"
            value={text}
            aria-invalid={!!error || (expression && value === null)}
            aria-describedby="amount-result"
            onChange={(e) => change(e.target.value)}
            className="field-sizing-content max-w-[260px] min-w-[1ch] bg-transparent font-display text-[36px] leading-10 font-light tracking-[-0.04em] tabular-nums outline-none placeholder:text-ink-muted"
          />
        </span>
      </label>
      <p id="amount-result" role={error ? "alert" : undefined} className={cn("min-h-4 text-xs leading-4", error ? "text-negative" : "text-ink-muted")}>
        {error ?? (expression ? (value ? `= ${formatIDR(value)}` : "Not a valid amount yet") : "Try 25k + 12.5k or 1.5jt")}
      </p>
      <div role="group" aria-label="Calculator keys" className="flex gap-1.5">
        {KEYPAD.map(([k, name]) => (
          <button
            key={k}
            type="button"
            aria-label={name}
            onClick={() => change(text + (k === "000" ? "000" : k))}
            className="tap relative h-9 min-w-11 rounded-full bg-surface px-3 text-sm font-semibold text-ink shadow-card"
          >
            {k}
          </button>
        ))}
      </div>
    </div>
  )
}

/** Categories of one kind, the five most used first (FN-02). */
function CategoryPicker({ categories, value, onChange }: { categories: CategoryOption[]; value: string | null; onChange: (id: string) => void }) {
  const top = [...categories].filter((c) => c.uses > 0).sort((a, b) => b.uses - a.uses).slice(0, 5)
  const ordered = [...top, ...categories.filter((c) => !top.includes(c))]
  return (
    <div role="group" aria-label="Category" className="flex flex-wrap gap-2">
      {ordered.map((c) => (
        <button key={c.id} type="button" aria-pressed={c.id === value} className={choice} onClick={() => onChange(c.id)}>
          <CategoryIcon icon={c.icon} tone={c.tone} size="sm" />
          {c.name}
        </button>
      ))}
    </div>
  )
}

/** FN-02/08: add or edit one transaction. */
export function TransactionSheet({
  open,
  onOpenChange,
  options,
  today,
  tx,
  prefill,
  onSaved,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  options: Options
  today: string
  tx?: TxView
  /** Called after each successful save (usage events). */
  onSaved?: () => void
  /** From the universal input (CX-06). */
  prefill?: { amount?: number | null; note?: string; type?: TxType; receipt?: string }
}) {
  const blank = () => {
    // FN-16: the account used last on this device, if it still exists
    const last = lastUsed("wallet")
    const firstWallet = options.wallets.find((w) => w.id === last)?.id ?? options.wallets[0]?.id ?? ""
    return {
      type: tx?.type ?? prefill?.type ?? ("expense" as TxType),
      amount: tx?.amount ?? prefill?.amount ?? (null as number | null),
      walletId: tx?.walletId ?? firstWallet,
      toWalletId: tx?.toWalletId ?? options.wallets.find((w) => w.id !== firstWallet)?.id ?? "",
      categoryId: tx?.categoryId ?? null,
      occurredOn: tx?.occurredOn ?? today,
      note: tx?.note ?? prefill?.note ?? "",
      payee: tx?.payee ?? "",
      // FN-24: empty = not split
      splits: (tx?.splits ?? []) as Part[],
      // undefined = keep the saved photo, null = remove it, a data URL = new photo
      receipt: prefill?.receipt as string | null | undefined,
    }
  }
  const [f, setF] = useState(blank)
  const [error, setError] = useState<{ message: string; field?: string }>()
  const [pending, start] = useActionTransition()
  const [mode, setMode] = useState<"view" | "edit">(tx ? "view" : "edit") // CX-07: an existing one opens read-only
  const set = (patch: Partial<typeof f>) => (setF({ ...f, ...patch }), setError(undefined))
  const dirty = !tx && (f.amount !== null || f.note !== "" || f.categoryId !== null)
  // CX-04: an unsaved new transaction survives closing the sheet (photo excluded: too big for a draft)
  const draft = useFormDraft(tx || prefill ? null : "transaction", open, { ...f, receipt: undefined }, dirty, setF)
  const fieldError = (name: string) => (error?.field === name ? error.message : undefined)
  // an archived account or category of an edited transaction stays selectable
  const wallets = tx && !options.wallets.some((w) => w.id === tx.walletId) ? [...options.wallets, { id: tx.walletId, name: tx.walletName }] : options.wallets
  const kinds = options.categories.filter((c) => c.kind === f.type)
  const split = f.type === "expense" && f.splits.length > 0
  const assigned = f.splits.reduce((n, p) => n + (p.amount ?? 0), 0)
  const setPart = (i: number, patch: Partial<Part>) => set({ splits: f.splits.map((p, j) => (j === i ? { ...p, ...patch } : p)) })
  const expenseCats = options.categories.filter((c) => c.kind === "expense")
  const startSplit = () => {
    const first = f.categoryId ?? expenseCats[0]?.id ?? ""
    set({ splits: [{ categoryId: first, amount: f.amount }, { categoryId: expenseCats.find((c) => c.id !== first)?.id ?? first, amount: null }] })
  }
  // FN-17: a known payee fills in the category it had last time
  const setPayee = (payee: string) => {
    const known = options.payees?.find((p) => p.name.toLowerCase() === payee.trim().toLowerCase())
    const cat = known?.categoryId && !f.categoryId && kinds.some((c) => c.id === known.categoryId) ? known.categoryId : f.categoryId
    set({ payee, categoryId: cat })
  }
  // FN-15
  const applyTemplate = (t: TemplateView) =>
    set({
      type: t.type,
      amount: t.amount,
      walletId: options.wallets.some((w) => w.id === t.walletId) ? t.walletId! : f.walletId,
      toWalletId: options.wallets.some((w) => w.id === t.toWalletId) ? t.toWalletId! : f.toWalletId,
      categoryId: t.categoryId,
      payee: t.payee,
      note: t.note,
      splits: [],
    })
  const keepAsTemplate = () =>
    start(async () => {
      const name = f.payee.trim() || f.note.trim() || options.categories.find((c) => c.id === f.categoryId)?.name || "Transfer"
      const r = await saveTemplate({
        name: name.slice(0, 40),
        type: f.type,
        amount: f.amount,
        walletId: f.walletId || null,
        toWalletId: f.type === "transfer" ? f.toWalletId || null : null,
        categoryId: f.type === "transfer" ? null : f.categoryId,
        payee: f.payee,
        note: f.note,
      })
      if (!r.ok) return setError({ message: r.error ?? "Couldn't save the template" })
      toast.success(`Template “${name.slice(0, 40)}” saved`)
    })

  const save = (another = false) =>
    pending || // held-down Ctrl+Enter would save again
    start(async () => {
      const input = {
        type: f.type,
        amount: f.amount ?? 0,
        walletId: f.walletId,
        toWalletId: f.type === "transfer" ? f.toWalletId || null : null,
        categoryId: f.type === "transfer" ? null : split ? f.splits[0]?.categoryId || null : f.categoryId,
        occurredOn: f.occurredOn,
        note: f.note,
        payee: f.type === "transfer" ? "" : f.payee,
        splits: split ? f.splits.map((p) => ({ categoryId: p.categoryId, amount: p.amount ?? 0 })) : [],
        receipt: f.receipt,
      }
      const r = tx
        ? await updateTransaction(tx.id, input)
        : await orQueue({ kind: "transaction", input }, (id) => createTransaction(input, id))
      if (!r.ok) return setError({ message: r.error ?? "Couldn't save", field: "field" in r ? (r.field as string | undefined) : undefined })
      rememberLast("wallet", f.walletId)
      draft.clear()
      if ("queued" in r && r.queued) toast(OFFLINE_SAVED)
      else toast.success(tx ? "Transaction saved" : "Transaction logged")
      onSaved?.()
      // CX-03: keep the type, account and date for the next one
      if (another) setF({ ...blank(), type: f.type, walletId: f.walletId, toWalletId: f.toWalletId, occurredOn: f.occurredOn, amount: null, note: "", payee: "", splits: [] })
      else if (tx) setMode("view")
      else onOpenChange(false)
    })

  const remove = () =>
    tx &&
    start(async () => {
      const r = await setTransactionDeleted(tx.id, true)
      if (!r.ok) return setError({ message: r.error ?? "Couldn't delete" })
      onOpenChange(false)
      toast("Transaction deleted", { duration: 5000, action: { label: "Undo", onClick: () => undoAction(() => setTransactionDeleted(tx.id, false)) } })
    })

  return (
    <Sheet
      open={open}
      onOpenChange={(o) => {
        if (!o) draft.onClose()
        onOpenChange(o)
      }}
    >
      <SheetContent side="bottom" className={sheetBody}>
        {grabber}
        <SheetTitle className="text-xl leading-7 font-bold text-ink">
          {tx && mode === "view" ? txTitle(tx) : tx ? "Edit transaction" : "Log transaction"}
        </SheetTitle>
        <SheetDescription className="sr-only">Amount, category, account and date</SheetDescription>
        {tx && mode === "view" ? (
          <DetailView
            hero={
              <DetailAmount tone={tx.type === "income" ? "positive" : undefined}>
                {tx.type === "income" ? "+" : tx.type === "expense" ? "−" : ""}
                {formatIDR(tx.amount)}
              </DetailAmount>
            }
            rows={[
              ["Type", tx.type[0].toUpperCase() + tx.type.slice(1)],
              ["Category", tx.splits?.length ? tx.splits.map((p) => `${p.name} ${formatIDR(p.amount)}`).join(" · ") : tx.categoryName],
              [tx.type === "transfer" ? "From" : "Account", tx.walletName],
              ["To", tx.toWalletName],
              [tx.type === "income" ? "From (payer)" : "Paid to", tx.payee],
              ["Date", formatDue(tx.occurredOn, null, today)],
              ["Note", tx.note],
              ["Receipt", tx.hasReceipt && (
                <a href={`/api/receipts/${tx.id}`} target="_blank" rel="noreferrer" className="text-brand-ink underline">
                  View photo
                </a>
              )],
            ]}
            secondary={
              <Button type="button" variant="ghost" onClick={remove} disabled={pending}>
                <Trash2Icon /> Delete
              </Button>
            }
            onEdit={() => setMode("edit")}
          >
            <LinkedItems kind="transaction" id={tx.id} />
          </DetailView>
        ) : (
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault()
            save()
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) save()
          }}
        >
          {!tx && !!options.templates?.length && (
            <div role="group" aria-label="Templates" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
              {options.templates.map((t) => (
                <span key={t.id} className="flex flex-none items-center rounded-full bg-sunken">
                  <button type="button" onClick={() => applyTemplate(t)} className="h-11 pr-1 pl-3.5 text-sm font-semibold whitespace-nowrap">
                    {t.name}
                    {t.amount ? <span className="ml-1.5 font-medium text-ink-muted tabular-nums">{groupDigits(t.amount)}</span> : null}
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete template ${t.name}`}
                    onClick={() => start(async () => void (await deleteTemplate(t.id)))}
                    className="grid size-11 place-items-center rounded-full text-ink-muted hover:text-ink"
                  >
                    <XIcon className="size-3.5" />
                  </button>
                </span>
              ))}
            </div>
          )}
          <Segmented
            label="Type"
            full
            value={f.type}
            onChange={(type) => set({ type, splits: [], categoryId: options.categories.some((c) => c.id === f.categoryId && c.kind === type) ? f.categoryId : null })}
            options={[
              ["expense", "Expense"],
              ["income", "Income"],
              ["transfer", "Transfer"],
            ]}
          />
          <AmountInput value={f.amount} onChange={(amount) => set({ amount })} error={fieldError("amount")} />
          {f.type !== "transfer" && (
            <label className="flex flex-col gap-1.5">
              <span className={fieldLabel}>{f.type === "income" ? "From (payer)" : "Paid to"}</span>
              <Input value={f.payee} maxLength={80} list="payees" placeholder="e.g. Indomaret, Grab" onChange={(e) => setPayee(e.target.value)} />
              <datalist id="payees">
                {options.payees?.map((p) => <option key={p.name} value={p.name} />)}
              </datalist>
            </label>
          )}
          {f.type !== "transfer" && !split && (
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <span className={fieldLabel}>Category</span>
                {f.type === "expense" && expenseCats.length > 1 && (
                  <Button type="button" variant="ghost" size="sm" onClick={startSplit}>
                    <SplitIcon /> Split
                  </Button>
                )}
              </div>
              <CategoryPicker categories={kinds} value={f.categoryId} onChange={(categoryId) => set({ categoryId })} />
              {fieldError("categoryId") && <p className={fieldErrorText}>{fieldError("categoryId")}</p>}
            </div>
          )}
          {split && (
            <fieldset className="flex min-w-0 flex-col gap-2">
              <div className="flex items-center justify-between">
                <legend className={fieldLabel}>Split over categories</legend>
                <Button type="button" variant="ghost" size="sm" onClick={() => set({ splits: [] })}>
                  One category
                </Button>
              </div>
              {f.splits.map((p, i) => (
                <div key={i} className="grid grid-cols-[1fr_130px_auto] items-center gap-2">
                  <select aria-label={`Part ${i + 1} category`} className={select} value={p.categoryId} onChange={(e) => setPart(i, { categoryId: e.target.value })}>
                    {expenseCats.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                  <AmountField aria-label={`Part ${i + 1} amount`} value={p.amount} onChange={(amount) => setPart(i, { amount })} />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Remove part ${i + 1}`}
                    disabled={f.splits.length <= 2}
                    onClick={() => set({ splits: f.splits.filter((_, j) => j !== i) })}
                  >
                    <XIcon />
                  </Button>
                </div>
              ))}
              <div className="flex items-center justify-between gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={f.splits.length >= 20}
                  onClick={() => set({ splits: [...f.splits, { categoryId: expenseCats[0]?.id ?? "", amount: f.amount ? Math.max(f.amount - assigned, 0) || null : null }] })}
                >
                  <PlusIcon /> Add part
                </Button>
                <span className={cn("text-xs leading-4 tabular-nums", assigned === f.amount ? "text-ink-muted" : "text-negative")}>
                  {assigned === f.amount ? "Adds up" : `${formatIDR((f.amount ?? 0) - assigned)} left to assign`}
                </span>
              </div>
              {fieldError("splits") && <p className={fieldErrorText}>{fieldError("splits")}</p>}
            </fieldset>
          )}
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1.5">
              <span className={fieldLabel}>{f.type === "transfer" ? "From" : "Account"}</span>
              <select className={select} value={f.walletId} onChange={(e) => set({ walletId: e.target.value })}>
                {wallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </label>
            {f.type === "transfer" ? (
              <label className="flex flex-col gap-1.5">
                <span className={fieldLabel}>To</span>
                <select className={select} value={f.toWalletId} onChange={(e) => set({ toWalletId: e.target.value })}>
                  <option value="">Pick an account</option>
                  {options.wallets
                    .filter((w) => w.id !== f.walletId)
                    .map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                </select>
              </label>
            ) : (
              <label className="flex flex-col gap-1.5">
                <span className={fieldLabel}>Date</span>
                <input type="date" required className={select} value={f.occurredOn} onChange={(e) => set({ occurredOn: e.target.value })} />
              </label>
            )}
          </div>
          {f.type === "transfer" && (
            <label className="flex flex-col gap-1.5">
              <span className={fieldLabel}>Date</span>
              <input type="date" required className={select} value={f.occurredOn} onChange={(e) => set({ occurredOn: e.target.value })} />
            </label>
          )}
          <label className="flex flex-col gap-1.5">
            <span className={fieldLabel}>Note</span>
            <Input value={f.note} maxLength={500} placeholder="e.g. Weekly groceries" onChange={(e) => set({ note: e.target.value })} />
          </label>
          <ReceiptField
            saved={f.receipt === undefined && tx?.hasReceipt ? `/api/receipts/${tx.id}` : null}
            value={f.receipt ?? null}
            onChange={(receipt) => set({ receipt })}
          />
          {!tx && (
            <Button type="button" variant="ghost" size="sm" className="self-start" disabled={pending || (f.type !== "transfer" && !f.categoryId)} onClick={keepAsTemplate}>
              Save as template
            </Button>
          )}
          <p role="alert" className="min-h-4 text-xs text-negative">
            {error && !["amount", "categoryId", "splits"].includes(error.field ?? "") ? error.message : null}
          </p>
          <div className={formFooter}>
            {tx ? (
              <Button type="button" variant="ghost" onClick={() => (setF(blank()), setError(undefined), setMode("view"))} disabled={pending}>
                Cancel
              </Button>
            ) : (
              <Button type="button" variant="ghost" onClick={() => save(true)} disabled={pending || !f.amount}>
                Save & add another
              </Button>
            )}
            <Button type="submit" variant="primary" className="ml-auto" disabled={pending || !f.amount}>
              Save
            </Button>
          </div>
        </form>
        )}
      </SheetContent>
    </Sheet>
  )
}

/** "Log transaction"; `autoOpen` comes from the FAB (/finance?new=1). */
export function NewTransactionButton({
  options,
  today,
  autoOpen,
  variant = "primary",
}: {
  options: Options
  today: string
  autoOpen?: boolean
  variant?: "primary" | "soft"
}) {
  const [open, setOpen] = useState(!!autoOpen)
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  return (
    <>
      <Button variant={variant} onClick={() => setOpen(true)}>
        <PlusIcon /> Log transaction
      </Button>
      <TransactionSheet
        key={String(open)}
        open={open}
        onOpenChange={(o) => {
          setOpen(o)
          if (!o && params.has("new")) {
            const next = new URLSearchParams(params)
            next.delete("new")
            router.replace(`${pathname}?${next}`)
          }
        }}
        options={options}
        today={today}
      />
    </>
  )
}

const txTitle = (tx: TxView) => tx.note || tx.payee || (tx.type === "transfer" ? "Transfer" : tx.categoryName) || "Transaction"

/** One sheet for a whole list: `open(id)` shows that row's detail (CX-07). A row that leaves the list closes it. */
export function useTransactionSheet(rows: TxView[], options: Options, today: string) {
  const [tapped, setTapped] = useState<string | null>(null)
  const [linked, clearLinked] = useOpenParam()
  const open = (id: string | null) => (setTapped(id), clearLinked())
  const tx = rows.find((t) => t.id === linked) ?? rows.find((t) => t.id === tapped)
  const sheet = tx && <TransactionSheet key={tx.id} open onOpenChange={(o) => !o && open(null)} options={options} today={today} tx={tx} />
  return [sheet, open] as const
}

/** A list of transactions with their shared sheet. */
export function TransactionRows({ rows, options, today }: { rows: TxView[]; options: Options; today: string }) {
  const [sheet, open] = useTransactionSheet(rows, options, today)
  return (
    <>
      <ul>
        {rows.map((t) => (
          <TransactionRow key={t.id} tx={t} today={today} onOpen={() => open(t.id)} />
        ))}
      </ul>
      {sheet}
    </>
  )
}

/** One transaction; opens its detail, with Duplicate and Delete on the row (CX-08). */
export function TransactionRow({ tx, today, onOpen }: { tx: TxView; today: string; onOpen: () => void }) {
  const [, run] = useAction()
  const swipe = useSwipe()
  const fresh = useJustAdded(tx.id)
  const transfer = tx.type === "transfer"
  const title = txTitle(tx)
  const meta = transfer ? `${tx.walletName} → ${tx.toWalletName}` : `${tx.splits?.map((p) => p.name).join(", ") ?? tx.categoryName} · ${tx.walletName}`
  const duplicate = () =>
    run(
      () =>
        createTransaction({
          type: tx.type,
          amount: tx.amount,
          walletId: tx.walletId,
          toWalletId: tx.toWalletId,
          categoryId: tx.categoryId,
          occurredOn: today,
          note: tx.note ?? "",
          payee: tx.payee ?? "",
          splits: tx.splits ?? [],
        }),
      "Duplicated for today",
    )
  const remove = () =>
    run(
      () => setTransactionDeleted(tx.id, true),
      undefined,
      () => toast("Transaction deleted", { duration: 5000, action: { label: "Undo", onClick: () => undoAction(() => setTransactionDeleted(tx.id, false)) } }),
    )
  return (
    <li className={cn("group flex items-center gap-2 border-line [&+&]:border-t", fresh && "item-new")} {...swipe.handlers}>
      <button type="button" onClick={onOpen} className="flex min-w-0 flex-1 items-center gap-3 py-3 text-left">
        <CategoryIcon icon={transfer ? null : tx.icon} tone={transfer ? null : tx.tone} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] leading-[22px] font-semibold">{title}</span>
          <span className="block truncate text-[13px] leading-[18px] font-medium text-ink-muted">
            {meta} · {formatDue(tx.occurredOn, null, today)}
          </span>
        </span>
        <Amount type={tx.type} amount={tx.amount} className="text-[15px]" />
      </button>
      <RowActions open={swipe.open}>
        <RowAction label={`Duplicate: ${title}`} icon={CopyIcon} onClick={duplicate} />
        <RowAction label={`Delete: ${title}`} icon={Trash2Icon} onClick={remove} />
      </RowActions>
    </li>
  )
}

/** FN-09: one receipt photo per transaction (camera on phones). */
function ReceiptField({ saved, value, onChange }: { saved: string | null; value: string | null; onChange: (v: string | null) => void }) {
  const [error, setError] = useState<string>()
  const shown = value ?? saved
  return (
    <div className="flex flex-col gap-1.5">
      <span className={fieldLabel}>Receipt</span>
      {shown ? (
        <div className="flex items-center gap-3">
          <a href={shown} target="_blank" rel="noreferrer" className="flex-none">
            {/* eslint-disable-next-line @next/next/no-img-element -- a private data/API image, not for next/image */}
            <img src={shown} alt="Receipt photo" className="size-16 rounded-sm object-cover shadow-card" />
          </a>
          <Button type="button" variant="ghost" size="sm" onClick={() => onChange(null)}>
            <Trash2Icon /> Remove
          </Button>
        </div>
      ) : (
        <label className="flex h-11 cursor-pointer items-center justify-center gap-2 rounded-sm border border-dashed border-line-strong text-sm font-semibold text-ink-muted focus-within:outline-2 focus-within:outline-ring hover:bg-sunken">
          <CameraIcon className="size-[18px]" aria-hidden="true" />
          Attach a photo
          <input
            type="file"
            accept="image/*"
            capture="environment"
            className="sr-only"
            onChange={async (e) => {
              const file = e.target.files?.[0]
              e.target.value = ""
              if (!file) return
              try {
                setError(undefined)
                onChange(await shrinkPhoto(file))
              } catch {
                setError("This photo can't be read. Try another one.")
              }
            }}
          />
        </label>
      )}
      {error && <span className="text-xs text-negative">{error}</span>}
    </div>
  )
}
