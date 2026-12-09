"use client"

import { FileUpIcon } from "lucide-react"
import { useState, useTransition } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Switch } from "@/components/ui/switch"
import { formatIDR } from "@/lib/finance"
import { DATE_FORMATS, type DateFormat, guessDateFormat, type Mapping, parseCsv, toStatementRows } from "@/lib/statement"
import { importStatement } from "./actions"
import type { Options } from "./finance-client"

const fieldLabel = "text-[13px] leading-[18px] font-semibold"
const hint = "text-xs leading-4 text-ink-muted"
const select =
  "h-11 w-full rounded-sm border border-line-strong bg-surface px-4 text-[15px] text-ink focus:border-ring focus:outline-2 focus:outline-offset-1 focus:outline-ring"

/** The first column whose header matches, e.g. "Tanggal" or "Date". */
const find = (header: string[], re: RegExp) => header.findIndex((h) => re.test(h))

/** FN-12: bank statement CSV → pick the columns → transactions in one account. Parsing stays on the device. */
export function ImportStatementButton({ options }: { options: Options }) {
  const [open, setOpen] = useState(false)
  const [file, setFile] = useState<{ name: string; header: string[]; body: string[][] } | null>(null)
  const [map, setMap] = useState<Mapping>({ date: 0, amount: 1, note: 2, type: null })
  const [format, setFormat] = useState<DateFormat>("DD/MM/YYYY")
  const [positiveIsSpending, setPositiveIsSpending] = useState(false)
  const expense = options.categories.filter((c) => c.kind === "expense")
  const income = options.categories.filter((c) => c.kind === "income")
  const other = (list: typeof expense) => (list.find((c) => /other|lain/i.test(c.name)) ?? list[0])?.id ?? ""
  const [target, setTarget] = useState({ walletId: options.wallets[0]?.id ?? "", expense: other(expense), income: other(income) })
  const [pending, start] = useTransition()

  const read = async (f: File) => {
    const rows = parseCsv(await f.text())
    if (rows.length < 2) return void toast.error("That file has no rows")
    const [header, ...body] = rows
    const date = Math.max(find(header, /date|tanggal|tgl/i), 0)
    const amount = find(header, /amount|jumlah|nominal|mutasi|nilai/i)
    setFile({ name: f.name, header, body })
    setMap({
      date,
      amount: amount >= 0 ? amount : Math.min(1, header.length - 1),
      note: Math.max(find(header, /desc|keterangan|note|remark|uraian/i), 0),
      type: (() => {
        const i = find(header, /^(type|jenis|db\/cr|cr\/db|d\/k)$/i)
        return i >= 0 ? i : null
      })(),
    })
    setFormat(guessDateFormat(body.slice(0, 20).map((r) => r[date] ?? "")))
  }

  const parsed = file ? toStatementRows(file.body, map, format, positiveIsSpending) : null
  const column = (key: keyof Mapping, label: string, optional = false) => (
    <label className="flex flex-col gap-1.5">
      <span className={fieldLabel}>{label}</span>
      <select
        className={select}
        value={map[key] ?? ""}
        onChange={(e) => setMap({ ...map, [key]: e.target.value === "" ? null : Number(e.target.value) })}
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
      <Button variant="ghost" onClick={() => setOpen(true)}>
        <FileUpIcon /> Import CSV
      </Button>
      <Dialog
        open={open}
        onOpenChange={(o) => {
          setOpen(o)
          if (!o) setFile(null)
        }}
      >
        <DialogContent className="max-h-[90dvh] gap-4 overflow-y-auto">
          <DialogTitle className="text-xl leading-7 font-bold">Import bank statement</DialogTitle>
          <DialogDescription className="text-sm text-ink-muted">
            A CSV from your bank. Pick which columns hold the date, amount and description.
          </DialogDescription>
          <label className="flex flex-col gap-1.5">
            <span className={fieldLabel}>CSV file</span>
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={(e) => e.target.files?.[0] && read(e.target.files[0])}
              className="text-sm file:mr-3 file:h-10 file:rounded-full file:border-0 file:bg-brand-soft file:px-4 file:font-semibold file:text-brand-ink"
            />
          </label>
          {file && parsed && (
            <>
              <div className="grid grid-cols-2 gap-3">
                {column("date", "Date")}
                <label className="flex flex-col gap-1.5">
                  <span className={fieldLabel}>Date format</span>
                  <select className={select} value={format} onChange={(e) => setFormat(e.target.value as DateFormat)}>
                    {DATE_FORMATS.map((f) => (
                      <option key={f}>{f}</option>
                    ))}
                  </select>
                </label>
                {column("amount", "Amount")}
                {column("note", "Description")}
                {column("type", "Debit / credit", true)}
              </div>
              {map.type == null && (
                <div className="flex items-center gap-3">
                  <p id="positive-label" className="flex-1 text-sm font-semibold">
                    Amounts without a minus are spending
                  </p>
                  <Switch aria-labelledby="positive-label" checked={positiveIsSpending} onCheckedChange={setPositiveIsSpending} />
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <label className="col-span-2 flex flex-col gap-1.5">
                  <span className={fieldLabel}>Into account</span>
                  <select className={select} value={target.walletId} onChange={(e) => setTarget({ ...target, walletId: e.target.value })}>
                    {options.wallets.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                  </select>
                </label>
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
              <section aria-label="Preview" className="flex flex-col gap-1">
                <p className={hint}>
                  {parsed.rows.length} {parsed.rows.length === 1 ? "row" : "rows"} ready
                  {parsed.skipped > 0 && ` · ${parsed.skipped} skipped (no date or amount)`}
                </p>
                <ul className="flex flex-col">
                  {parsed.rows.slice(0, 5).map((r, i) => (
                    <li key={i} className="flex min-h-9 items-center gap-3 border-b border-line text-sm last:border-0">
                      <span className="w-24 flex-none text-ink-muted tabular-nums">{r.occurredOn}</span>
                      <span className="min-w-0 flex-1 truncate">{r.note || "—"}</span>
                      <span className={r.type === "income" ? "font-semibold text-positive tabular-nums" : "tabular-nums"}>
                        {r.type === "income" ? "+" : "−"}
                        {formatIDR(r.amount)}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
              <Button
                variant="primary"
                className="self-end"
                disabled={pending || !parsed.rows.length}
                onClick={() =>
                  start(async () => {
                    const r = await importStatement({
                      walletId: target.walletId,
                      expenseCategoryId: target.expense,
                      incomeCategoryId: target.income,
                      rows: parsed.rows,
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
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
