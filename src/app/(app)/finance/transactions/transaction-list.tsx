"use client"

import { CheckSquareIcon, Trash2Icon } from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"
import { undoAction, useActionTransition } from "@/components/use-action-transition"
import { select } from "@/components/form"
import { Button } from "@/components/ui/button"
import { formatDue } from "@/lib/dates"
import { formatIDR } from "@/lib/finance"
import { bulkSetAccount, bulkSetCategory, bulkSetDate, bulkSetTransactionsDeleted } from "../actions"
import { type Options, TransactionRow, type TxView, useTransactionSheet } from "../finance-client"

/** What select mode can change: its action, and why some transactions are skipped. */
const CHANGES = {
  category: { action: bulkSetCategory, skips: "other type or split" },
  account: { action: bulkSetAccount, skips: "transfers" },
  date: { action: bulkSetDate, skips: "already deleted" },
}

/** FN-05 list grouped by date, with FN-25 select mode: change category, account or date, or delete many at once. */
export function TransactionList({ groups, options, today }: { groups: [string, TxView[]][]; options: Options; today: string }) {
  const [selecting, setSelecting] = useState(false)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [field, setField] = useState<keyof typeof CHANGES>("category")
  const [value, setValue] = useState("")
  const [pending, start] = useActionTransition()
  const all = groups.flatMap(([, rows]) => rows)
  const [sheet, openSheet] = useTransactionSheet(all, options, today)
  // never mutate `p`: Strict Mode runs state updaters twice
  const toggle = (id: string) => setPicked((p) => (p.has(id) ? new Set([...p].filter((x) => x !== id)) : new Set([...p, id])))
  const done = () => (setSelecting(false), setPicked(new Set()))
  const ids = [...picked]

  const remove = () =>
    start(async () => {
      const r = await bulkSetTransactionsDeleted(ids, true)
      if (!r.ok) return void toast.error(r.error)
      done()
      toast(`${ids.length} deleted`, { duration: 5000, action: { label: "Undo", onClick: () => undoAction(() => bulkSetTransactionsDeleted(ids, false)) } })
    })
  const change = () =>
    start(async () => {
      const r = await CHANGES[field].action(ids, value)
      if (!r.ok) return void toast.error(r.error)
      const skipped = ids.length - (r.changed ?? 0)
      done()
      toast.success(`${r.changed} moved${skipped ? ` · ${skipped} skipped (${CHANGES[field].skips})` : ""}`)
    })

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        {selecting ? (
          <>
            <span className="text-sm font-semibold" aria-live="polite">
              {picked.size} selected
            </span>
            <Button variant="ghost" size="sm" onClick={() => setPicked(picked.size === all.length ? new Set() : new Set(all.map((t) => t.id)))}>
              {picked.size === all.length ? "Select none" : "Select all"}
            </Button>
            <select
              aria-label="What to change"
              className={`${select} w-auto`}
              value={field}
              onChange={(e) => (setField(e.target.value as keyof typeof CHANGES), setValue(""))}
            >
              <option value="category">Category</option>
              <option value="account">Account</option>
              <option value="date">Date</option>
            </select>
            {field === "date" ? (
              <input type="date" aria-label="Move to date" className={`${select} w-auto`} value={value} onChange={(e) => setValue(e.target.value)} />
            ) : (
              <select aria-label={`Move to ${field}`} className={`${select} w-auto`} value={value} onChange={(e) => setValue(e.target.value)}>
                <option value="">Move to {field}…</option>
                {field === "category"
                  ? options.categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.kind})
                      </option>
                    ))
                  : options.wallets.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
              </select>
            )}
            <Button size="sm" variant="soft" disabled={pending || !picked.size || !value} onClick={change}>
              Move
            </Button>
            <Button size="sm" variant="ghost" disabled={pending || !picked.size} onClick={remove}>
              <Trash2Icon /> Delete
            </Button>
            <Button size="sm" variant="ghost" className="ml-auto" onClick={done}>
              Done
            </Button>
          </>
        ) : (
          <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setSelecting(true)}>
            <CheckSquareIcon /> Select
          </Button>
        )}
      </div>
      {groups.map(([day, rows]) => (
        <section key={day} aria-label={formatDue(day, null, today)} className="rounded-lg bg-surface px-5 pt-3 pb-1 shadow-card">
          <h2 className="text-xs leading-4 font-semibold tracking-[.04em] text-ink-muted uppercase">{formatDue(day, null, today)}</h2>
          <ul>
            {rows.map((t) =>
              selecting ? (
                <li key={t.id} className="border-line [&+&]:border-t">
                  <label className="flex min-h-14 cursor-pointer items-center gap-3 py-2">
                    <input type="checkbox" className="size-5 accent-[var(--action)]" checked={picked.has(t.id)} onChange={() => toggle(t.id)} />
                    <span className="min-w-0 flex-1 truncate text-[15px] font-semibold">
                      {t.note || t.payee || (t.type === "transfer" ? "Transfer" : t.categoryName)}
                      <span className="ml-2 text-[13px] font-medium text-ink-muted">{t.type === "transfer" ? `${t.walletName} → ${t.toWalletName}` : t.categoryName}</span>
                    </span>
                    <span className="text-[15px] font-bold tabular-nums">{formatIDR(t.amount)}</span>
                  </label>
                </li>
              ) : (
                <TransactionRow key={t.id} tx={t} today={today} onOpen={() => openSheet(t.id)} />
              ),
            )}
          </ul>
        </section>
      ))}
      {sheet}
    </div>
  )
}
