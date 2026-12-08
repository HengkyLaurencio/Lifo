"use client"

import { ArrowDownRightIcon, ArrowRightIcon, ArrowUpRightIcon, EyeIcon, EyeOffIcon, WalletIcon } from "lucide-react"
import Link from "next/link"
import { useSyncExternalStore } from "react"
import { formatIDR } from "@/lib/finance"

const KEY = "lifo:hide-balance"
const subscribe = (cb: () => void) => {
  window.addEventListener("storage", cb)
  return () => window.removeEventListener("storage", cb)
}

/** TY-04: total balance + change vs the end of last month; the eye hides it on this device. */
export function BalanceCard({ total, delta }: { total: number; delta: number | null }) {
  const hidden = useSyncExternalStore(subscribe, () => localStorage.getItem(KEY) === "1", () => false)
  const toggle = () => {
    localStorage.setItem(KEY, hidden ? "0" : "1")
    window.dispatchEvent(new StorageEvent("storage", { key: KEY }))
  }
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
