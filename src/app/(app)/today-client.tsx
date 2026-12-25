"use client"

import {
  ArrowRightIcon,
  CheckCircle2Icon,
  CheckIcon,
  ChevronRightIcon,
  CircleIcon,
  EllipsisVerticalIcon,
  EyeIcon,
  EyeOffIcon,
  PlusIcon,
  SkipForwardIcon,
} from "lucide-react"
import Link from "next/link"
import { useOptimistic, useState, useSyncExternalStore } from "react"
import { toast } from "sonner"
import { undoAction, useActionTransition } from "@/components/use-action-transition"
import { Button, buttonVariants } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { dayLabel, type SafeToSpend } from "@/lib/cash-flow"
import { addDays } from "@/lib/dates"
import { formatIDR } from "@/lib/finance"
import { OFFLINE_SAVED, orQueue } from "@/lib/offline"
import { cn } from "@/lib/utils"
import { resolveCharge, undoCharge } from "./finance/subscriptions/actions"
import { card, cardHead, cardMeta, cardTitle } from "./today-styles"
import { loadSampleData, removeSampleData } from "./today-actions"
import { bulkUpdateTasks, quickAddTask, setTaskDone } from "./todo/actions"
import { Pop } from "@/components/pop"

export type MoneySummary = {
  total: number
  delta: number | null
  safe: SafeToSpend
  spent: number
  budget: { pct: number; over: boolean } | null
  top: { name: string; amount: number }[]
  bill: { name: string; amount: number; chip: { label: string; tone: "danger" | "peach" } } | null
}

/** "24,850,000": the card says IDR once, next to "Total balance". */
const plain = (n: number) => formatIDR(n).replace("IDR ", "")

/**
 * TY-04 Money card: balance (AC-17: masked until tapped when "Hide balance" is on), this month's spending with the
 * budget bar and top categories, and the next bill. FN-27: what is safe to spend, under the balance.
 */
export function MoneyCard({ m, masked }: { m: MoneySummary; masked: boolean }) {
  const [hidden, setHidden] = useState(masked)
  const total = hidden ? "••••••" : plain(m.total)
  const row = "flex min-h-7 items-center justify-between gap-3 text-[15px]"
  return (
    <section aria-labelledby="money-title" className={cn(card, "@container border border-inverse-line bg-inverse text-on-inverse shadow-none [--focus:var(--on-inverse)]")}>
      <div className={cn(cardHead, "border-inverse-line")}>
        <h2 id="money-title" className={cardTitle}>
          Money
        </h2>
        <button
          type="button"
          onClick={() => setHidden(!hidden)}
          aria-pressed={hidden}
          aria-label={hidden ? "Show balance" : "Hide balance"}
          className="tap press relative grid size-6 place-items-center rounded-full text-on-inverse-muted hover:text-on-inverse"
        >
          {hidden ? <EyeOffIcon className="size-[18px]" strokeWidth={1.75} /> : <EyeIcon className="size-[18px]" strokeWidth={1.75} />}
        </button>
      </div>
      <p className="mt-3.5 flex flex-wrap justify-between gap-x-3 text-sm leading-5 text-on-inverse-muted">
        Total balance, IDR
        {m.delta != null && !hidden && (
          <span>
            {m.delta < 0 ? "Down" : "Up"} {Math.abs(m.delta)}% this month
          </span>
        )}
      </p>
      <p
        className="mt-1 mb-4 font-display leading-[52px] font-light tracking-[-0.04em] whitespace-nowrap tabular-nums"
        // long balances get smaller instead of running out of the card
        style={{ fontSize: `clamp(22px, ${Math.round(170 / total.length)}cqw, 46px)` }}
      >
        <Pop value={total} />
      </p>
      <SafeToSpendRow s={m.safe} hidden={hidden} className="mb-2 border-b" />
      <p className={row}>
        <span>
          Spent <span className="tabular-nums">{hidden ? "••••" : plain(m.spent)}</span>
        </span>
        {m.budget && <span className="text-sm text-on-inverse-muted">{m.budget.over ? "Over budget" : `${m.budget.pct}% of budget`}</span>}
      </p>
      {m.budget && (
        <div
          role="progressbar"
          aria-label="Share of this month's budget used"
          aria-valuenow={Math.min(m.budget.pct, 100)}
          aria-valuemin={0}
          aria-valuemax={100}
          className="mt-2 mb-1 h-1 overflow-hidden rounded-full bg-inverse-line"
        >
          <span className="block h-full rounded-full bg-orange transition-[width] duration-500 ease-out" style={{ width: `${Math.min(m.budget.pct, 100)}%` }} />
        </div>
      )}
      {m.top.length > 0 && !hidden && (
        <ul aria-label="Top categories" className="mt-2 flex flex-col">
          {m.top.map((c) => (
            <li key={c.name} className={row}>
              <span className="truncate">{c.name}</span>
              <span className="tabular-nums">{plain(c.amount)}</span>
            </li>
          ))}
        </ul>
      )}
      {m.bill && (
        <Link href="/finance/subscriptions" className="mt-2 flex min-h-11 items-center justify-between gap-3 border-t border-inverse-line text-sm text-on-inverse-muted hover:text-on-inverse">
          <span className="truncate">
            Next bill: {m.bill.name}, {m.bill.chip.label}
          </span>
          <span className="tabular-nums">{hidden ? "••••" : plain(m.bill.amount)}</span>
        </Link>
      )}
    </section>
  )
}

/** FN-27: one row on an inverse card; a tap shows how the amount is made up, each part linking to its Finance section. */
export function SafeToSpendRow({ s, hidden = false, className }: { s: SafeToSpend; hidden?: boolean; className?: string }) {
  const [open, setOpen] = useState(false)
  const idr = (n: number) => (hidden ? "••••" : formatIDR(n))
  const until = dayLabel(s.until)
  const parts = [
    { href: "/finance/accounts", label: "Money in your accounts", amount: s.money },
    { href: "/finance/subscriptions", label: `Bills until ${until}`, amount: -s.bills },
    { href: "/finance/accounts", label: "Owed on credit cards", amount: -s.cards },
    { href: "/finance/debts", label: `Debts due until ${until}`, amount: -s.debts },
    { href: "/finance/goals", label: "Saved toward goals", amount: -s.goals },
  ]
  const result = !hidden && s.total < 0 ? `Short by ${formatIDR(-s.total)}` : idr(s.total)
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        className={cn("press flex min-h-11 w-full items-center gap-1 border-t border-inverse-line py-2 text-left text-sm text-on-inverse-muted hover:text-on-inverse", className)}
      >
        <span className="flex min-w-0 flex-1 flex-wrap justify-between gap-x-3">
          <span>Safe to spend until {until}</span>{" "}
          <span className="font-semibold text-on-inverse tabular-nums">{result}</span>
        </span>
        <ChevronRightIcon className="size-4 flex-none" strokeWidth={1.75} aria-hidden="true" />
      </DialogTrigger>
      <DialogContent>
        <DialogTitle className="pr-8 text-xl leading-7 font-bold">Safe to spend</DialogTitle>
        <DialogDescription className="text-sm text-ink-muted">
          {s.income ? `Until ${until}, when ${s.income} is due to arrive.` : `Until ${until}, the end of the month.`} Before everyday spending.
        </DialogDescription>
        <div>
          <ul aria-label="How it is made up">
            {parts.map((p) => (
              <li key={p.label} className="border-b border-line">
                <Link href={p.href} onClick={() => setOpen(false)} className="flex min-h-11 items-center justify-between gap-3 rounded-sm hover:[&>span:first-child]:underline">
                  <span>{p.label}</span>
                  <span className="font-semibold whitespace-nowrap tabular-nums">{idr(p.amount)}</span>
                </Link>
              </li>
            ))}
          </ul>
          <p className="flex min-h-11 items-center justify-between gap-3 text-base font-bold">
            <span>{!hidden && s.total < 0 ? "Not enough" : "Safe to spend"}</span>
            <span className={cn("text-right tabular-nums", !hidden && s.total < 0 && "text-negative")}>{result}</span>
          </p>
        </div>
      </DialogContent>
    </Dialog>
  )
}

export type AttentionItem = {
  key: string
  kind: "task" | "bill" | "budget" | "debt"
  /** task or subscription id */
  id: string
  title: string
  /** a bill's own name (its title also shows the amount) */
  name?: string
  meta: string
  href: string
  /** the bill's due date (Paid/Skip act on it) */
  due?: string
}

const noop = () => () => {}
const parseList = (s: string): string[] => {
  try {
    const v = JSON.parse(s)
    return Array.isArray(v) ? v : []
  } catch {
    return []
  }
}

/** TY-16: what needs a decision today. At most 3 rows plus "Show all"; dismissed rows stay hidden for the day. */
export function NeedsAttention({ items, today }: { items: AttentionItem[]; today: string }) {
  const storeKey = `lifo:attn:${today}`
  // read after hydration: the server has no localStorage
  const stored = useSyncExternalStore(
    noop,
    () => localStorage.getItem(storeKey) ?? "[]",
    () => "[]",
  )
  const [changed, setDismissed] = useState<string[] | null>(null)
  const dismissed: string[] = changed ?? parseList(stored)
  const [all, setAll] = useState(false)
  const [pending, start] = useActionTransition()
  const keep = (next: string[]) => {
    setDismissed(next)
    try {
      localStorage.setItem(storeKey, JSON.stringify(next))
    } catch {}
  }
  const left = items.filter((i) => !dismissed.includes(i.key))
  const shown = all ? left : left.slice(0, 3)
  const dismiss = (i: AttentionItem) => {
    keep([...dismissed, i.key])
    toast("Hidden for today", { duration: 5000, action: { label: "Undo", onClick: () => keep(dismissed.filter((k) => k !== i.key)) } })
  }
  const act = (fn: () => Promise<{ ok: boolean; error?: string }>, done: string, undo: () => unknown) =>
    start(async () => {
      const r = await fn()
      if (!r.ok) return void toast.error(r.error ?? "Something went wrong")
      toast(done, { duration: 5000, action: { label: "Undo", onClick: () => undoAction(undo) } })
    })
  const charge = (i: AttentionItem, paid: boolean) =>
    start(async () => {
      const r = await resolveCharge(i.id, i.due!, paid)
      if (!r.ok) return void toast.error(r.error)
      toast(`${i.name} ${paid ? "paid" : "skipped"}`, { duration: 5000, action: r.chargeId ? { label: "Undo", onClick: () => undoAction(() => undoCharge(r.chargeId!)) } : undefined })
    })

  return (
    <section aria-labelledby="attn-title" className={card}>
      <div className={cardHead}>
        <h2 id="attn-title" className={cardTitle}>
          Needs attention
        </h2>
        {left.length > 0 && <span className={cardMeta}>{left.length}</span>}
      </div>
      {left.length === 0 ? (
        <p className="flex items-center gap-2 pt-4 text-[15px] text-ink-muted">
          <CheckCircle2Icon className="size-5 text-positive" strokeWidth={1.75} aria-hidden="true" /> All clear
        </p>
      ) : (
        <ul className="flex flex-1 flex-col">
          {shown.map((i, n) => (
            <li key={i.key} className={cn("flex max-h-[99px] min-h-[65px] flex-1 items-center gap-2 py-2 [&+&]:border-t [&+&]:border-line", n >= 3 && "item-new")}>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] leading-5 font-semibold">{i.title}</span>
                <span className="block truncate text-sm leading-5 text-peach-ink">{i.meta}</span>
              </span>
              {i.kind === "task" ? (
                <Button size="sm" disabled={pending} onClick={() => act(() => setTaskDone(i.id, true), "Task marked done", () => setTaskDone(i.id, false))}>
                  Done
                </Button>
              ) : i.kind === "bill" ? (
                <Button size="sm" disabled={pending} onClick={() => charge(i, true)}>
                  Paid
                </Button>
              ) : (
                <Link href={i.href} className={buttonVariants({ size: "sm" })}>
                  View
                </Link>
              )}
              <DropdownMenu>
                <DropdownMenuTrigger
                  aria-label={`More for ${i.title}`}
                  disabled={pending}
                  className="tap press relative -mr-2 grid h-11 w-8 flex-none place-items-center rounded-full text-ink-muted hover:text-ink"
                >
                  <EllipsisVerticalIcon className="size-[18px]" strokeWidth={1.75} aria-hidden="true" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-52">
                  {i.kind === "task" && (
                    <DropdownMenuItem
                      onClick={() =>
                        act(
                          () => bulkUpdateTasks({ ids: [i.id], op: { kind: "date", dueDate: addDays(today, 1) } }),
                          "Moved to tomorrow",
                          () => bulkUpdateTasks({ ids: [i.id], op: { kind: "date", dueDate: i.due ?? today } }),
                        )
                      }
                    >
                      <ArrowRightIcon /> Tomorrow
                    </DropdownMenuItem>
                  )}
                  {i.kind === "bill" && (
                    <DropdownMenuItem onClick={() => charge(i, false)}>
                      <SkipForwardIcon /> Skip this one
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem onClick={() => dismiss(i)}>
                    <EyeOffIcon /> Hide for today
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </li>
          ))}
        </ul>
      )}
      {left.length > 3 && (
        <Button variant="ghost" size="sm" className="-ml-3 self-start" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? "Show less" : `Show all ${left.length}`}
        </Button>
      )}
    </section>
  )
}

/** TY-05: "Add a task for today" right on the Tasks card. */
/** A timed task on the schedule's line: its dot is a checkbox (TDO-04). */
export function ScheduleCheck({ id, title, done: saved }: { id: string; title: string; done: boolean }) {
  const [done, setDone] = useOptimistic(saved)
  const [, start] = useActionTransition()
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={done}
      aria-label={`Done: ${title}`}
      onClick={() =>
        start(async () => {
          setDone(!done)
          const r = await setTaskDone(id, !done)
          if (!r.ok) return void toast.error(r.error)
          if (!done) toast("Task marked done", { duration: 5000, action: { label: "Undo", onClick: () => undoAction(() => setTaskDone(id, false)) } })
        })
      }
      className="press relative z-10 -mx-1 grid size-5 place-items-center rounded-full border-2 border-line-strong bg-surface text-transparent after:absolute after:-inset-3 aria-checked:border-action aria-checked:bg-action aria-checked:text-on-action"
    >
      <CheckIcon className="size-3" strokeWidth={2.5} />
    </button>
  )
}

export function TodayTaskAdd() {
  const [text, setText] = useState("")
  const [pending, start] = useActionTransition()
  return (
    <form
      className="relative flex h-12 flex-none items-center"
      onSubmit={(e) => {
        e.preventDefault()
        const t = text.trim()
        if (!t) return
        start(async () => {
          const r = await orQueue({ kind: "task", text: t, listId: null, day: "today" }, (id, at) => quickAddTask(t, null, "today", { id, at }))
          if (!r.ok) return void toast.error(r.error)
          setText("")
          if (r.queued) toast(OFFLINE_SAVED)
          else toast.success("Task added")
        })
      }}
    >
      <button
        type="submit"
        aria-label="Add task"
        disabled={pending || !text.trim()}
        className="tap press relative grid size-6 flex-none place-items-center rounded-full text-ink-muted enabled:bg-action enabled:text-on-action"
      >
        <PlusIcon className="size-[18px]" strokeWidth={1.75} aria-hidden="true" />
      </button>
      <input
        aria-label="Add a task for today"
        enterKeyHint="done"
        placeholder="Add a task"
        value={text}
        maxLength={500}
        onChange={(e) => setText(e.target.value)}
        className="h-11 min-w-0 flex-1 rounded-sm bg-transparent px-3 text-[15px] placeholder:text-ink-muted"
      />
    </form>
  )
}

/** TY-15: checklist for new users (gone when every step is done) and one-tap sample data. */
export function GettingStarted({ steps, sample }: { steps: { id: string; label: string; href: string; done: boolean }[]; sample: boolean }) {
  const [pending, start] = useActionTransition()
  const left = steps.filter((s) => !s.done).length
  const run = (fn: () => Promise<{ ok: boolean; error?: string; kept?: boolean }>, done: string) =>
    start(async () => {
      const r = await fn()
      if (!r.ok) return void toast.error(r.error)
      toast.success(r.kept ? `${done}. The sample wallet stays because you used it.` : done)
    })
  return (
    <section aria-labelledby="start-title" className={card}>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 pr-10">
        <h2 id="start-title" className={cardTitle}>
          Getting started
        </h2>
        {sample ? (
          <Button variant="ghost" size="sm" disabled={pending} onClick={() => run(removeSampleData, "Sample data removed")}>
            Remove sample data
          </Button>
        ) : (
          left > 0 && (
            <Button variant="soft" size="sm" disabled={pending} onClick={() => run(loadSampleData, "Sample data added")}>
              Try with sample data
            </Button>
          )
        )}
      </div>
      {left > 0 && (
        <ul className="grid grid-cols-1 gap-x-6 sm:grid-cols-2 lg:grid-cols-3">
          {steps.map((s) => (
            <li key={s.id}>
              <Link href={s.href} className="press flex min-h-11 items-center gap-2 rounded-sm text-sm font-semibold">
                {s.done ? (
                  <CheckCircle2Icon className="size-5 text-positive" aria-label="Done" />
                ) : (
                  <CircleIcon className="size-5 text-ink-muted" aria-label="To do" />
                )}
                <span className={s.done ? "text-ink-muted line-through" : ""}>{s.label}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
