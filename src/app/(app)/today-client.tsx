"use client"

import { ArrowDownRightIcon, ArrowRightIcon, ArrowUpRightIcon, CheckCircle2Icon, CircleIcon, EyeIcon, EyeOffIcon, RocketIcon, WalletIcon } from "lucide-react"
import Link from "next/link"
import { useState, useTransition } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { loadSampleData, removeSampleData } from "./today-actions"
import { formatIDR } from "@/lib/finance"

/** TY-04: total balance + change vs the end of last month. AC-17: masked until tapped when "Hide balance" is on. */
export function BalanceCard({ total, delta, masked }: { total: number; delta: number | null; masked: boolean }) {
  const [hidden, setHidden] = useState(masked)
  const toggle = () => setHidden(!hidden)
  const Delta = delta != null && delta < 0 ? ArrowDownRightIcon : ArrowUpRightIcon
  return (
    <section aria-label="Total balance" className="relative rounded-lg bg-inverse p-5 text-on-inverse">
      <p className="flex items-center gap-1.5 text-xs leading-4 font-semibold tracking-[.04em] text-on-inverse-muted uppercase">
        <WalletIcon className="size-4" strokeWidth={1.75} aria-hidden="true" />
        Total balance
        <button
          type="button"
          onClick={toggle}
          aria-pressed={hidden}
          aria-label={hidden ? "Show balance" : "Hide balance"}
          className="relative grid size-6 place-items-center rounded-full after:absolute after:-inset-2.5 hover:text-on-inverse"
        >
          {hidden ? <EyeOffIcon className="size-4" strokeWidth={1.75} /> : <EyeIcon className="size-4" strokeWidth={1.75} />}
        </button>
      </p>
      <p className="my-2 font-display text-[36px] leading-10 font-bold tracking-[-0.03em] tabular-nums">
        {hidden ? "IDR ••••••" : formatIDR(total)}
      </p>
      {delta != null && !hidden && (
        <span className="inline-flex items-center gap-1 rounded-full bg-orange px-2.5 py-[3px] text-[13px] leading-[18px] font-semibold text-on-orange">
          <Delta className="size-3.5" strokeWidth={2.25} aria-hidden="true" />
          <span className="sr-only">{delta < 0 ? "Down" : "Up"}</span>
          {Math.abs(delta)}% vs last month
        </span>
      )}
      <Link
        href="/finance"
        aria-label="View accounts"
        className="absolute top-5 right-5 grid size-10 place-items-center rounded-full bg-orange text-on-orange"
      >
        <ArrowRightIcon className="size-5" strokeWidth={2} />
      </Link>
    </section>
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
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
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
              <Link href={s.href} className="flex min-h-10 items-center gap-2 rounded-sm text-sm font-semibold">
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
