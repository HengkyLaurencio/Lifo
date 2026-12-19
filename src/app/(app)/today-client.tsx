"use client"

import {
  ArrowDownRightIcon,
  ArrowRightIcon,
  ArrowUpRightIcon,
  BellRingIcon,
  CheckCircle2Icon,
  CircleIcon,
  EyeIcon,
  EyeOffIcon,
  PlusIcon,
  RocketIcon,
  WalletIcon,
  XIcon,
} from "lucide-react"
import Link from "next/link"
import { useState, useSyncExternalStore, useTransition } from "react"
import { toast } from "sonner"
import { Button, buttonVariants } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { addDays } from "@/lib/dates"
import { formatIDR } from "@/lib/finance"
import { cn } from "@/lib/utils"
import { resolveCharge, undoCharge } from "./finance/subscriptions/actions"
import { loadSampleData, removeSampleData } from "./today-actions"
import { bulkUpdateTasks, quickAddTask, setTaskDone } from "./todo/actions"
import { Pop } from "@/components/pop"

export type MoneySummary = {
  total: number
  delta: number | null
  spent: number
  budget: { pct: number; over: boolean } | null
  top: { name: string; amount: number }[]
  bill: { name: string; amount: number; chip: { label: string; tone: "danger" | "peach" } } | null
}

/**
 * TY-04 Money card: balance (AC-17: masked until tapped when "Hide balance" is on), this month's spending with the
 * budget bar and top categories, the next bill, and the way into the Finance space.
 */
export function MoneyCard({ m, masked }: { m: MoneySummary; masked: boolean }) {
  const [hidden, setHidden] = useState(masked)
  const Delta = m.delta != null && m.delta < 0 ? ArrowDownRightIcon : ArrowUpRightIcon
  return (
    <section aria-label="Money" className="flex flex-col gap-4 rounded-lg bg-inverse p-5 text-on-inverse">
      <div>
        <p className="flex items-center gap-1.5 text-xs leading-4 font-semibold tracking-[.04em] text-on-inverse-muted uppercase">
          <WalletIcon className="size-4" strokeWidth={1.75} aria-hidden="true" />
          Total balance
          <button
            type="button"
            onClick={() => setHidden(!hidden)}
            aria-pressed={hidden}
            aria-label={hidden ? "Show balance" : "Hide balance"}
            className="press relative grid size-6 place-items-center rounded-full after:absolute after:-inset-2.5 hover:text-on-inverse"
          >
            {hidden ? <EyeOffIcon className="size-4" strokeWidth={1.75} /> : <EyeIcon className="size-4" strokeWidth={1.75} />}
          </button>
        </p>
        <p className="my-2 font-display text-[32px] leading-10 font-light tracking-[-0.04em] tabular-nums"><Pop value={hidden ? "IDR ••••••" : formatIDR(m.total)} /></p>
        {m.delta != null && !hidden && (
          <span className="inline-flex items-center gap-1 rounded-full bg-orange px-2.5 py-[3px] text-[13px] leading-[18px] font-semibold text-on-orange">
            <Delta className="size-3.5" strokeWidth={2.25} aria-hidden="true" />
            <span className="sr-only">{m.delta < 0 ? "Down" : "Up"}</span>
            {Math.abs(m.delta)}% vs last month
          </span>
        )}
      </div>
      <div className="flex flex-col gap-2 border-t border-on-inverse/15 pt-4">
        <p className="flex items-baseline justify-between gap-2 text-sm">
          <span className="text-on-inverse-muted">Spent this month</span>
          <b className="tabular-nums"><Pop value={hidden ? "••••" : formatIDR(m.spent)} /></b>
        </p>
        {m.budget && (
          <div
            role="progressbar"
            aria-label="Share of this month's budget used"
            aria-valuenow={Math.min(m.budget.pct, 100)}
            aria-valuemin={0}
            aria-valuemax={100}
            className="h-2 overflow-hidden rounded-full bg-on-inverse/15"
          >
            <span className={cn("block h-full rounded-full transition-[width] duration-500 ease-out", m.budget.over ? "bg-negative" : "bg-orange")} style={{ width: `${Math.min(m.budget.pct, 100)}%` }} />
          </div>
        )}
        {m.top.length > 0 && !hidden && (
          <ul aria-label="Top categories" className="flex flex-col gap-1 text-[13px] text-on-inverse-muted">
            {m.top.map((c) => (
              <li key={c.name} className="flex justify-between gap-2">
                <span className="truncate">{c.name}</span>
                <span className="tabular-nums">{formatIDR(c.amount)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      {m.bill && (
        <Link href="/finance/subscriptions" className="flex items-center gap-2 border-t border-on-inverse/15 pt-4 text-sm">
          <span className="min-w-0 flex-1 truncate">
            <span className="text-on-inverse-muted">Next bill · </span>
            <b>{m.bill.name}</b>
          </span>
          <span className="tabular-nums">{formatIDR(m.bill.amount)}</span>
          <span
            className={cn(
              "inline-flex h-[22px] items-center rounded-full px-2 text-[11px] font-semibold whitespace-nowrap",
              m.bill.chip.tone === "danger" ? "bg-negative text-on-negative" : "bg-peach-soft text-peach-ink",
            )}
          >
            {m.bill.chip.label}
          </span>
        </Link>
      )}
      <Link href="/finance" className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-orange px-5 text-[15px] font-semibold text-on-orange">
        Open Finance <ArrowRightIcon className="size-4" strokeWidth={2} />
      </Link>
    </section>
  )
}

export type AttentionItem = {
  key: string
  kind: "task" | "bill" | "budget" | "debt"
  /** task or subscription id */
  id: string
  title: string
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
  const [pending, start] = useTransition()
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
      toast(done, { duration: 5000, action: { label: "Undo", onClick: () => void undo() } })
    })

  return (
    <section aria-labelledby="attn-title" className="rounded-lg bg-surface p-5 shadow-card">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 id="attn-title" className="flex items-center gap-1.5 text-base leading-6 font-bold">
          <BellRingIcon className="size-5 text-peach-ink" strokeWidth={1.75} aria-hidden="true" />
          Needs attention
          {left.length > 0 && <span className="rounded-full bg-peach-soft px-2 text-xs leading-5 font-semibold text-peach-ink">{left.length}</span>}
        </h2>
        {left.length > 3 && (
          <Button variant="ghost" size="sm" onClick={() => setAll(!all)}>
            {all ? "Show less" : `Show all ${left.length}`}
          </Button>
        )}
      </div>
      {left.length === 0 ? (
        <p className="flex items-center gap-2 py-2 text-sm text-ink-muted">
          <CheckCircle2Icon className="size-5 text-positive" aria-hidden="true" /> All clear
        </p>
      ) : (
        <ul className="flex flex-col">
          {shown.map((i, n) => (
            <li key={i.key} className={cn("flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5 [&+&]:border-t [&+&]:border-line", n >= 3 && "item-new")}>
              <span className="min-w-0 flex-[1_1_180px]">
                <span className="block truncate text-[15px] leading-[22px] font-semibold">{i.title}</span>
                <span className={cn("block truncate text-[13px] leading-[18px] font-medium", i.kind === "budget" || i.kind === "task" ? "text-negative" : "text-ink-muted")}>
                  {i.meta}
                </span>
              </span>
              <span className="ml-auto flex flex-none items-center gap-1">
                {i.kind === "task" && (
                  <>
                    <Button size="sm" variant="soft" disabled={pending} onClick={() => act(() => setTaskDone(i.id, true), "Task marked done", () => setTaskDone(i.id, false))}>
                      Done
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={pending}
                      onClick={() =>
                        act(
                          () => bulkUpdateTasks({ ids: [i.id], op: { kind: "date", dueDate: addDays(today, 1) } }),
                          "Moved to tomorrow",
                          () => bulkUpdateTasks({ ids: [i.id], op: { kind: "date", dueDate: i.due ?? today } }),
                        )
                      }
                    >
                      Tomorrow
                    </Button>
                  </>
                )}
                {i.kind === "bill" && i.due && (
                  <>
                    <Button
                      size="sm"
                      variant="soft"
                      disabled={pending}
                      onClick={() =>
                        start(async () => {
                          const r = await resolveCharge(i.id, i.due!, true)
                          if (!r.ok) return void toast.error(r.error)
                          toast(`${i.title} paid`, { duration: 5000, action: r.chargeId ? { label: "Undo", onClick: () => void undoCharge(r.chargeId!) } : undefined })
                        })
                      }
                    >
                      Paid
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={pending}
                      onClick={() =>
                        start(async () => {
                          const r = await resolveCharge(i.id, i.due!, false)
                          if (!r.ok) return void toast.error(r.error)
                          toast(`${i.title} skipped`, { duration: 5000, action: r.chargeId ? { label: "Undo", onClick: () => void undoCharge(r.chargeId!) } : undefined })
                        })
                      }
                    >
                      Skip
                    </Button>
                  </>
                )}
                {(i.kind === "budget" || i.kind === "debt") && (
                  <Link href={i.href} className={buttonVariants({ variant: "soft", size: "sm" })}>
                    View
                  </Link>
                )}
                <Button variant="ghost" size="icon" aria-label={`Dismiss: ${i.title}`} onClick={() => dismiss(i)}>
                  <XIcon />
                </Button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/** TY-05: "Add a task for today" right on the Tasks card. */
export function TodayTaskAdd() {
  const [text, setText] = useState("")
  const [pending, start] = useTransition()
  return (
    <form
      className="flex gap-2"
      onSubmit={(e) => {
        e.preventDefault()
        const t = text.trim()
        if (!t) return
        start(async () => {
          const r = await quickAddTask(t, null, "today")
          if (!r.ok) return void toast.error(r.error)
          setText("")
          toast.success("Task added")
        })
      }}
    >
      <Input aria-label="Add a task for today" enterKeyHint="done" placeholder="Add a task for today" value={text} maxLength={500} onChange={(e) => setText(e.target.value)} />
      <Button type="submit" variant="soft" size="icon" aria-label="Add task" disabled={pending || !text.trim()}>
        <PlusIcon />
      </Button>
    </form>
  )
}

/** TY-15: checklist for new users (gone when every step is done) and one-tap sample data. */
export function GettingStarted({ steps, sample }: { steps: { id: string; label: string; href: string; done: boolean }[]; sample: boolean }) {
  const [pending, start] = useTransition()
  const left = steps.filter((s) => !s.done).length
  const run = (fn: () => Promise<{ ok: boolean; error?: string; kept?: boolean }>, done: string) =>
    start(async () => {
      const r = await fn()
      if (!r.ok) return void toast.error(r.error)
      toast.success(r.kept ? `${done}. The sample wallet stays because you used it.` : done)
    })
  return (
    <section aria-labelledby="start-title" className="rounded-lg bg-surface p-5 shadow-card">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 pr-10">
        <h2 id="start-title" className="flex items-center gap-1.5 text-base leading-6 font-bold">
          <RocketIcon className="size-5 text-brand-ink" strokeWidth={1.75} aria-hidden="true" />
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
        <ul className="grid grid-cols-1 gap-1 sm:grid-cols-2">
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
