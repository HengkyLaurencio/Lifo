"use client"

import { FileUpIcon } from "lucide-react"
import { useMemo, useRef, useState } from "react"
import { toast } from "sonner"
import { useActionTransition } from "@/components/use-action-transition"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Switch } from "@/components/ui/switch"
import { formatIDR } from "@/lib/finance"
import {
  cleanDescription,
  type Columns,
  DATE_FORMATS,
  type DateFormat,
  guessCategory,
  guessDateFormat,
  type Mapping,
  parseCsv,
  savedColumns,
  type StatementHints,
  type StatementRow,
  toStatementRows,
} from "@/lib/statement"
import { importStatement, statementHints } from "./actions"
import type { Options } from "./finance-client"
import { fieldLabel, hint, select } from "@/components/form"


const PREVIEW = 50

/** The first column whose header matches, e.g. "Tanggal" or "Date". */
const find = (header: string[], re: RegExp) => header.findIndex((h) => re.test(h))

/** The columns by their usual names, for an account without a saved format. */
function guessColumns(header: string[], body: string[][]): Columns {
  const date = Math.max(find(header, /date|tanggal|tgl/i), 0)
  const amount = find(header, /amount|jumlah|nominal|mutasi|nilai/i)
  const type = find(header, /^(type|jenis|db\/cr|cr\/db|d\/k)$/i)
  return {
    map: {
      date,
      amount: amount >= 0 ? amount : Math.min(1, header.length - 1),
      note: Math.max(find(header, /desc|keterangan|note|remark|uraian/i), 0),
      type: type >= 0 ? type : null,
    },
    dateFormat: guessDateFormat(body.slice(0, 20).map((r) => r[date] ?? "")),
    positiveIsSpending: false,
  }
}

/** Rows that share a category choice: the same description apart from its numbers, and the same direction. */
const choiceKey = (r: StatementRow) => `${r.type}|${cleanDescription(r.note)}`

/** FN-12: account → bank statement CSV → transactions. Parsing and guessing stay on the device. */
export function ImportStatementButton({ options }: { options: Options }) {
  const [open, setOpen] = useState(false)
  const [file, setFile] = useState<{ name: string; header: string[]; body: string[][] } | null>(null)
  // the columns once the user changed them; until then the account's saved ones, else a guess
  const [manual, setManual] = useState<Columns | null>(null)
  const [chosen, setChosen] = useState<ReadonlyMap<string, string>>(new Map())
  const [hints, setHints] = useState<StatementHints | null>(null)
  const expense = options.categories.filter((c) => c.kind === "expense")
  const income = options.categories.filter((c) => c.kind === "income")
  const other = (list: typeof expense) => (list.find((c) => /other|lain/i.test(c.name)) ?? list[0])?.id ?? ""
  const [target, setTarget] = useState({ walletId: options.wallets[0]?.id ?? "", expense: other(expense), income: other(income) })
  const [pending, start] = useActionTransition()
  const [loading, startLoading] = useActionTransition()

  const request = useRef(0)
  const loadHints = (walletId: string) => {
    const mine = ++request.current
    setHints(null)
    startLoading(async () => {
      const h = await statementHints(walletId)
      if (mine !== request.current) return // the answer for an account picked before
      setHints(h)
      // another account for the same file: its own saved columns win over what was picked for the last one
      if (file && h?.format && savedColumns(file.header, h.format)) setManual(null)
    })
  }

  const read = async (f: File) => {
    const rows = parseCsv(await f.text())
    if (rows.length < 2) return void toast.error("That file has no rows")
    const [header, ...body] = rows
    setFile({ name: f.name, header, body })
    setManual(null)
    setChosen(new Map())
  }

  const saved = useMemo(() => (file && hints?.format ? savedColumns(file.header, hints.format) : null), [file, hints])
  const columns = useMemo(() => manual ?? saved ?? (file ? guessColumns(file.header, file.body) : null), [manual, saved, file])
  const remembered = !manual && !!saved
  const edit = (change: Partial<Columns>) => setManual({ ...columns!, ...change })
  const parsed = useMemo(() => {
    if (!file || !columns) return null
    const { rows, skipped } = toStatementRows(file.body, columns.map, columns.dateFormat, columns.positiveIsSpending)
    const guesses = new Map<string, ReturnType<typeof guessCategory>>() // statements repeat the same descriptions
    const guess = (r: StatementRow) => {
      const key = `${r.type}|${r.note}`
      const g = guesses.get(key) ?? guessCategory(r.note, r.type, hints?.payees ?? [], hints?.history ?? [])
      guesses.set(key, g)
      return g
    }
    return { rows: rows.map((r) => ({ ...r, ...guess(r) })), skipped }
  }, [file, columns, hints])
  const categoryOf = (r: NonNullable<typeof parsed>["rows"][number]) => chosen.get(choiceKey(r)) ?? r.categoryId ?? target[r.type]

  const column = (key: keyof Mapping, label: string, optional = false, focus = false) => (
    <label className="flex flex-col gap-1.5">
      <span className={fieldLabel}>{label}</span>
      <select
        className={select}
        autoFocus={focus}
        value={columns!.map[key] ?? ""}
        onChange={(e) => edit({ map: { ...columns!.map, [key]: e.target.value === "" ? null : Number(e.target.value) } })}
      >
        {optional && <option value="">None (use the sign)</option>}
        {file!.header.map((h, i) => (
          <option key={i} value={i}>
            {h || `Column ${i + 1}`}
          </option>
        ))}
      </select>
    </label>
  )

  return (
    <>
      <Button
        variant="ghost"
        onClick={() => {
          setOpen(true)
          loadHints(target.walletId)
        }}
      >
        <FileUpIcon /> Import CSV
      </Button>
      <Dialog
        open={open}
        onOpenChange={(o) => {
          setOpen(o)
          if (!o) setFile(null)
        }}
      >
        <DialogContent className="max-h-[90dvh] scroll-pb-24 gap-4 overflow-y-auto">
          <DialogTitle className="text-xl leading-7 font-bold">Import bank statement</DialogTitle>
          <DialogDescription className="text-sm text-ink-muted">
            A CSV from your bank. Lifo remembers the columns for each account.
          </DialogDescription>
          <label className="flex flex-col gap-1.5">
            <span className={fieldLabel}>Into account</span>
            <select
              className={select}
              value={target.walletId}
              onChange={(e) => {
                setTarget({ ...target, walletId: e.target.value })
                loadHints(e.target.value)
              }}
            >
              {options.wallets.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1.5">
            <span className={fieldLabel}>CSV file</span>
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={(e) => e.target.files?.[0] && read(e.target.files[0])}
              className="w-full min-w-0 text-sm file:mr-3 file:h-11 file:rounded-full file:border-0 file:bg-brand-soft file:px-4 file:font-semibold file:text-brand-ink"
            />
          </label>
          {file && columns && parsed && (
            <>
              {remembered ? (
                <p className="flex flex-wrap items-center gap-x-1 text-sm">
                  Same columns as last time
                  <span aria-hidden="true">·</span>
                  <Button type="button" variant="link" size="sm" className="px-1" aria-label="Change columns" onClick={() => setManual(columns)}>
                    Change
                  </Button>
                </p>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    {column("date", "Date", false, !!manual)}
                    <label className="flex flex-col gap-1.5">
                      <span className={fieldLabel}>Date format</span>
                      <select className={select} value={columns.dateFormat} onChange={(e) => edit({ dateFormat: e.target.value as DateFormat })}>
                        {DATE_FORMATS.map((f) => (
                          <option key={f}>{f}</option>
                        ))}
                      </select>
                    </label>
                    {column("amount", "Amount")}
                    {column("note", "Description")}
                    {column("type", "Debit / credit", true)}
                  </div>
                  {columns.map.type == null && (
                    <div className="flex items-center gap-3">
                      <p id="positive-label" className="flex-1 text-sm font-semibold">
                        Amounts without a minus are spending
                      </p>
                      <Switch aria-labelledby="positive-label" checked={columns.positiveIsSpending} onCheckedChange={(on) => edit({ positiveIsSpending: on })} />
                    </div>
                  )}
                </>
              )}
              <div className="grid grid-cols-2 gap-3">
                <label className="flex flex-col gap-1.5">
                  <span className={fieldLabel}>Spending category</span>
                  <select className={select} value={target.expense} onChange={(e) => setTarget({ ...target, expense: e.target.value })}>
                    {expense.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1.5">
                  <span className={fieldLabel}>Income category</span>
                  <select className={select} value={target.income} onChange={(e) => setTarget({ ...target, income: e.target.value })}>
                    {income.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <section aria-label="Preview" className="flex min-w-0 flex-col gap-1">
                <p className={hint}>
                  {parsed.rows.length} {parsed.rows.length === 1 ? "row" : "rows"} ready
                  {parsed.skipped > 0 && ` · ${parsed.skipped} skipped (no date or amount)`}
                </p>
                <p className={hint}>
                  Changing a category also changes the rows with the same description.
                  {parsed.rows.length > PREVIEW && ` Showing the first ${PREVIEW}.`}
                </p>
                <ul className="flex flex-col">
                  {parsed.rows.slice(0, PREVIEW).map((r, i) => (
                    <li key={i} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-line py-2.5 text-sm last:border-0">
                      <span className="w-24 flex-none text-ink-muted tabular-nums">{r.occurredOn}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate">{r.note || "—"}</span>
                        {r.payeeId && <span className="block truncate text-xs text-ink-muted">Payee: {hints?.payees.find((p) => p.id === r.payeeId)?.name}</span>}
                      </span>
                      <span className={r.type === "income" ? "font-semibold text-positive tabular-nums" : "tabular-nums"}>
                        {r.type === "income" ? "+" : "−"}
                        {formatIDR(r.amount)}
                      </span>
                      <select
                        className={select}
                        aria-label={`Category for ${r.note || "row " + (i + 1)}`}
                        value={categoryOf(r)}
                        onChange={(e) => setChosen(new Map(chosen).set(choiceKey(r), e.target.value))}
                      >
                        {(r.type === "expense" ? expense : income).map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </li>
                  ))}
                </ul>
              </section>
              <div className="sticky -bottom-6 -mx-6 -mb-6 flex items-center justify-end gap-3 border-t border-line bg-popover px-6 py-3">
                {loading && (
                  <p role="status" className={hint}>
                    Checking what this account remembers…
                  </p>
                )}
                <Button
                  variant="primary"
                  disabled={pending || loading || !parsed.rows.length}
                  onClick={() =>
                    start(async () => {
                      const r = await importStatement({
                        walletId: target.walletId,
                        expenseCategoryId: target.expense,
                        incomeCategoryId: target.income,
                        rows: parsed.rows.map((r) => ({
                          occurredOn: r.occurredOn,
                          amount: r.amount,
                          type: r.type,
                          note: r.note,
                          categoryId: categoryOf(r),
                          payeeId: r.payeeId ?? undefined,
                        })),
                        format: {
                          date: file.header[columns.map.date],
                          amount: file.header[columns.map.amount],
                          note: file.header[columns.map.note],
                          type: columns.map.type === null ? null : file.header[columns.map.type],
                          dateFormat: columns.dateFormat,
                          positiveIsSpending: columns.positiveIsSpending,
                        },
                      })
                      if (!r.ok) return void toast.error(r.error)
                      setOpen(false)
                      setFile(null)
                      toast.success(
                        `${r.added} ${r.added === 1 ? "transaction" : "transactions"} imported` +
                          (r.duplicates ? ` · ${r.duplicates} already there` : ""),
                      )
                    })
                  }
                >
                  Import {parsed.rows.length} {parsed.rows.length === 1 ? "row" : "rows"}
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
