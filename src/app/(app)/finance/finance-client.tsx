"use client"

import { CameraIcon, CopyIcon, MoreHorizontalIcon, PlusIcon, SplitIcon, Trash2Icon, XIcon } from "lucide-react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useState, useTransition } from "react"
import { toast } from "sonner"
import { CategoryIcon, ICONS } from "@/components/category-icon"
import { Segmented } from "@/components/segmented"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet"
import { formatDue } from "@/lib/dates"
import { OFFLINE_SAVED, orQueue } from "@/lib/offline"
import {
  budgetProgress,
  CATEGORY_ICONS,
  evalAmount,
  formatIDR,
  groupDigits,
  isAmountExpression,
  parseAmount,
  WALLET_LABELS,
  WALLET_TYPES,
  type CategoryIcon as IconName,
  type WalletType,
} from "@/lib/finance"
import { shrinkPhoto } from "@/lib/photo"
import { cn } from "@/lib/utils"
import {
  copyBudgets,
  createTransaction,
  deleteCategory,
  deleteTemplate,
  saveCategory,
  saveTemplate,
  saveWallet,
  setBudget,
  setCategoryArchived,
  setTransactionDeleted,
  setWalletArchived,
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
type Tone = "brand" | "peach"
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
  splits?: { categoryId: string; amount: number }[] | null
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
  "inline-flex h-10 items-center gap-2 rounded-full border border-line pr-3.5 pl-1 text-sm font-semibold text-ink-muted transition-colors duration-150 hover:bg-sunken aria-pressed:border-action aria-pressed:bg-brand-soft aria-pressed:text-brand-ink"

/** Keeps the run-then-toast boilerplate in one place. */
function useAction() {
  const [pending, start] = useTransition()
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
  const [text, setText] = useState(groupDigits(value))
  // the value was changed from outside (reset, draft restored): show it
  if ((isAmountExpression(text) ? evalAmount(text) : parseAmount(text)) !== value) setText(groupDigits(value))
  const change = (t: string) => {
    if (isAmountExpression(t)) {
      setText(t)
      onChange(evalAmount(t))
    } else {
      const n = parseAmount(t)
      setText(groupDigits(n))
      onChange(n)
    }
  }
  const expression = isAmountExpression(text)
  return (
    <div className="flex flex-col items-center gap-2 rounded-lg bg-sunken px-4 py-4">
      <label className="flex flex-col items-center gap-1">
        <span className={fieldLabel}>{label}</span>
        <span className="flex items-baseline gap-2">
          <span className="font-display text-xl font-bold text-ink-muted">IDR</span>
          <input
            inputMode="decimal"
            autoComplete="off"
            placeholder="0"
            value={text}
            aria-invalid={!!error || (expression && value === null)}
            aria-describedby="amount-result"
            onChange={(e) => change(e.target.value)}
            className="field-sizing-content max-w-[260px] min-w-[1ch] bg-transparent font-display text-[36px] leading-10 font-bold tracking-[-0.03em] tabular-nums outline-none placeholder:text-ink-muted"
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
            className="h-9 min-w-11 rounded-full bg-surface px-3 text-sm font-semibold text-ink shadow-card"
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
  const [pending, start] = useTransition()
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
      toast("Transaction deleted", { duration: 5000, action: { label: "Undo", onClick: () => void setTransactionDeleted(tx.id, false) } })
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
              ["Category", tx.splits?.length ? tx.splits.map((p) => `${options.categories.find((c) => c.id === p.categoryId)?.name ?? "?"} ${formatIDR(p.amount)}`).join(" · ") : tx.categoryName],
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
                  <button type="button" onClick={() => applyTemplate(t)} className="h-9 pr-1 pl-3.5 text-sm font-semibold whitespace-nowrap">
                    {t.name}
                    {t.amount ? <span className="ml-1.5 font-medium text-ink-muted tabular-nums">{groupDigits(t.amount)}</span> : null}
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete template ${t.name}`}
                    onClick={() => start(async () => void (await deleteTemplate(t.id)))}
                    className="grid size-9 place-items-center rounded-full text-ink-muted hover:text-ink"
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
                  <Input
                    aria-label={`Part ${i + 1} amount`}
                    inputMode="numeric"
                    placeholder="0"
                    value={groupDigits(p.amount)}
                    onChange={(e) => setPart(i, { amount: parseAmount(e.target.value) })}
                  />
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

/** One transaction; opens its detail (CX-07), with Duplicate and Delete on the row (CX-08). */
export function TransactionRow({ tx, options, today }: { tx: TxView; options: Options; today: string }) {
  const [open, setOpen] = useState(false)
  const [, run] = useAction()
  const swipe = useSwipe()
  const fresh = useJustAdded(tx.id)
  const transfer = tx.type === "transfer"
  const title = tx.note || (transfer ? "Transfer" : tx.categoryName)
  const meta = transfer ? `${tx.walletName} → ${tx.toWalletName}` : `${tx.categoryName} · ${tx.walletName}`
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
      () => toast("Transaction deleted", { duration: 5000, action: { label: "Undo", onClick: () => void setTransactionDeleted(tx.id, false) } }),
    )
  return (
    <li className={cn("group flex items-center gap-2 border-line [&+&]:border-t", fresh && "item-new")} {...swipe.handlers}>
      <button type="button" onClick={() => setOpen(true)} className="flex min-w-0 flex-1 items-center gap-3 py-3 text-left">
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
      <TransactionSheet key={String(open)} open={open} onOpenChange={setOpen} options={options} today={today} tx={tx} />
    </li>
  )
}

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

function WalletForm({ wallet, onDone, submit }: { wallet?: WalletView; onDone?: () => void; submit: string }) {
  const [name, setName] = useState(wallet?.name ?? "")
  const [type, setType] = useState<WalletType>(wallet?.type ?? "bank")
  const [opening, setOpening] = useState(wallet ? (wallet.openingBalance < 0 ? "-" : "") + groupDigits(Math.abs(wallet.openingBalance)) : "")
  const [statementDay, setStatementDay] = useState(wallet?.statementDay ?? null)
  const [dueDay, setDueDay] = useState(wallet?.dueDay ?? null)
  const [error, setError] = useState<string>()
  const [pending, start] = useTransition()
  const value = (/^\s*[-−]/.test(opening) ? -1 : 1) * (parseAmount(opening) ?? 0)
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault()
        start(async () => {
          const r = await saveWallet(wallet?.id ?? null, { name, type, openingBalance: value, statementDay, dueDay })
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
          value={opening}
          placeholder="0"
          onChange={(e) => {
            const neg = /^\s*[-−]/.test(e.target.value)
            const n = parseAmount(e.target.value)
            setOpening((neg ? "-" : "") + groupDigits(n))
          }}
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
      <Button type="submit" variant="primary" className="self-end" disabled={pending || !name.trim()}>
        {submit}
      </Button>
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

/** FN-01/04: accounts with their balance; negative balances in red. */
export function WalletList({ wallets }: { wallets: WalletView[] }) {
  const [editing, setEditing] = useState<WalletView | "new" | null>(null)
  const [pending, run] = useAction()
  const row = (w: WalletView) => (
    <li key={w.id} className={cn("flex h-14 items-center gap-3", w.archived && "opacity-60")}>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] leading-[22px] font-semibold">{w.name}</span>
        <span className="block text-[13px] leading-[18px] text-ink-muted">
          {WALLET_LABELS[w.type]}
          {w.type === "credit" && w.dueDay ? ` · due the ${ordinal(w.dueDay)}` : ""}
        </span>
      </span>
      <span className={cn("text-[15px] font-bold tabular-nums", w.balance < 0 && "text-negative")}>{formatIDR(w.balance)}</span>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="ghost" size="icon" aria-label={`${w.name} options`} disabled={pending} />}>
          <MoreHorizontalIcon />
        </DropdownMenuTrigger>
        <DropdownMenuContent className="w-44">
          <DropdownMenuItem onClick={() => setEditing(w)}>Edit</DropdownMenuItem>
          <DropdownMenuItem onClick={() => run(() => setWalletArchived(w.id, !w.archived), w.archived ? "Account unarchived" : "Account archived")}>
            {w.archived ? "Unarchive" : "Archive"}
          </DropdownMenuItem>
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
        <Button variant="ghost" size="icon" aria-label="New account" onClick={() => setEditing("new")}>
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
      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent>
          <DialogTitle className="text-xl leading-7 font-bold">{editing === "new" ? "New account" : "Edit account"}</DialogTitle>
          <WalletForm
            key={editing === "new" ? "new" : editing?.id}
            wallet={editing && editing !== "new" ? editing : undefined}
            submit={editing === "new" ? "Add account" : "Save"}
            onDone={() => setEditing(null)}
          />
        </DialogContent>
      </Dialog>
    </section>
  )
}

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
            className="h-2 flex-1 overflow-hidden rounded-full bg-sunken"
          >
            <span className={cn("block h-full rounded-full transition-[width] duration-500 ease-out", p.over ? "bg-negative" : "bg-action")} style={{ width: `${Math.min(p.pct, 100)}%` }} />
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

/** FN-03: custom categories with an icon; used ones are archived instead of deleted. */
export function CategoryManager({ categories }: { categories: (CategoryOption & { isSystem: boolean; archived: boolean })[] }) {
  const [editing, setEditing] = useState<(typeof categories)[number] | "new" | null>(null)
  const [pending, run] = useAction()
  const section = (title: string, list: typeof categories) =>
    list.length > 0 && (
      <section aria-label={title} className="flex flex-col rounded-lg bg-surface px-5 py-3 shadow-card">
        <h2 className="py-2 text-base leading-6 font-bold">{title}</h2>
        <ul>
          {list.map((c) => (
            <li key={c.id} className={cn("flex items-center gap-3 py-2.5 [&+&]:border-t [&+&]:border-line", c.archived && "opacity-60")}>
              <CategoryIcon icon={c.icon} tone={c.tone} />
              <span className="min-w-0 flex-1 truncate text-[15px] font-semibold">{c.name}</span>
              <span className="text-[13px] text-ink-muted tabular-nums">{c.uses ? `${c.uses} used` : ""}</span>
              <DropdownMenu>
                <DropdownMenuTrigger render={<Button variant="ghost" size="icon" aria-label={`${c.name} options`} disabled={pending} />}>
                  <MoreHorizontalIcon />
                </DropdownMenuTrigger>
                <DropdownMenuContent className="w-44">
                  <DropdownMenuItem onClick={() => setEditing(c)}>Edit</DropdownMenuItem>
                  {!c.isSystem && (
                    <DropdownMenuItem
                      onClick={() => run(() => setCategoryArchived(c.id, !c.archived), c.archived ? "Category unarchived" : "Category archived")}
                    >
                      {c.archived ? "Unarchive" : "Archive"}
                    </DropdownMenuItem>
                  )}
                  {!c.isSystem && <DropdownMenuItem onClick={() => run(() => deleteCategory(c.id), "Category deleted")}>Delete</DropdownMenuItem>}
                </DropdownMenuContent>
              </DropdownMenu>
            </li>
          ))}
        </ul>
      </section>
    )
  return (
    <div className="flex flex-col gap-4">
      <Button variant="primary" className="self-start" onClick={() => setEditing("new")}>
        <PlusIcon /> New category
      </Button>
      {section("Expense", categories.filter((c) => c.kind === "expense" && !c.archived))}
      {section("Income", categories.filter((c) => c.kind === "income" && !c.archived))}
      {section("Archived", categories.filter((c) => c.archived))}
      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto">
          <DialogTitle className="text-xl leading-7 font-bold">{editing === "new" ? "New category" : "Edit category"}</DialogTitle>
          <CategoryForm
            key={editing === "new" ? "new" : editing?.id}
            category={editing && editing !== "new" ? editing : undefined}
            onDone={() => setEditing(null)}
          />
        </DialogContent>
      </Dialog>
    </div>
  )
}

function CategoryForm({ category, onDone }: { category?: CategoryOption; onDone: () => void }) {
  const [f, setF] = useState({
    name: category?.name ?? "",
    kind: category?.kind ?? ("expense" as "expense" | "income"),
    icon: (category?.icon ?? "ellipsis") as IconName,
    tone: category?.tone ?? ("brand" as Tone),
  })
  const [error, setError] = useState<string>()
  const [pending, start] = useTransition()
  const set = (patch: Partial<typeof f>) => setF({ ...f, ...patch })
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault()
        start(async () => {
          const r = await saveCategory(category?.id ?? null, f)
          if (!r.ok) return setError(r.error)
          onDone()
          toast.success(category ? "Category saved" : "Category added")
        })
      }}
    >
      <Input aria-label="Category name" value={f.name} maxLength={40} autoFocus onChange={(e) => set({ name: e.target.value })} aria-invalid={!!error} />
      {!category && (
        <Segmented label="Kind" full value={f.kind} onChange={(kind) => set({ kind })} options={[["expense", "Expense"], ["income", "Income"]]} />
      )}
      <Segmented label="Color" full value={f.tone} onChange={(tone) => set({ tone })} options={[["brand", "Teal"], ["peach", "Peach"]]} />
      <div role="group" aria-label="Icon" className="grid grid-cols-6 gap-2">
        {CATEGORY_ICONS.map((name) => {
          const Icon = ICONS[name]
          return (
            <button
              key={name}
              type="button"
              aria-label={name.replace(/-\d*$/, "").replace(/-/g, " ")}
              aria-pressed={f.icon === name}
              onClick={() => set({ icon: name })}
              className="grid h-11 place-items-center rounded-md border border-line text-ink-muted transition-colors duration-150 hover:bg-sunken aria-pressed:border-action aria-pressed:bg-brand-soft aria-pressed:text-brand-ink"
            >
              <Icon className="size-5" strokeWidth={1.75} />
            </button>
          )
        })}
      </div>
      <p role="alert" className="min-h-4 text-xs text-negative">
        {error}
      </p>
      <Button type="submit" variant="primary" className="self-end" disabled={pending || !f.name.trim()}>
        {category ? "Save" : "Create"}
      </Button>
    </form>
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
