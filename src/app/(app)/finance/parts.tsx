import Link from "next/link"
import { donutSegments, formatIDR, formatIDRCompact, formatMonth } from "@/lib/finance"
import { cn } from "@/lib/utils"

const TABS = [
  ["/finance", "Overview"],
  ["/finance/transactions", "Transactions"],
  ["/finance/budgets", "Budgets"],
  ["/finance/report", "Report"],
  ["/finance/categories", "Categories"],
  // Subscriptions has its own sidebar entry on desktop; on mobile it is reached from Finance
  ["/subscriptions", "Subscriptions"],
] as const

/** Finance sections, in the Segmented look (links, so each section has its own URL). */
export function FinanceNav({ current }: { current: (typeof TABS)[number][0] }) {
  return (
    <nav aria-label="Finance" className="flex max-w-full gap-1 overflow-x-auto rounded-full bg-sunken p-1 [scrollbar-width:none]">
      {TABS.map(([href, label]) => (
        <Link
          key={href}
          href={href}
          aria-current={href === current ? "page" : undefined}
          className="flex h-9 flex-none items-center rounded-full px-4 text-sm font-semibold whitespace-nowrap text-ink-muted transition-colors duration-150 aria-[current=page]:bg-surface aria-[current=page]:text-ink aria-[current=page]:shadow-card"
        >
          {label}
        </Link>
      ))}
    </nav>
  )
}

/** Signed amount: "−IDR 25,000" in ink for spending, "+IDR" in positive for income, plain for transfers. */
export function Amount({ type, amount, className }: { type: "income" | "expense" | "transfer"; amount: number; className?: string }) {
  return (
    <span className={cn("font-bold whitespace-nowrap tabular-nums", type === "income" && "text-positive", className)}>
      {type === "income" ? "+" : type === "expense" ? "−" : ""}
      {formatIDR(amount)}
    </span>
  )
}

const DONUT_COLORS = ["var(--brand-ink)", "var(--brand)", "var(--peach-ink)", "var(--line-strong)"]
const R = 43
const C = 2 * Math.PI * R

/** DonutChart: top 3 categories + Other, total in the middle, percent legend. */
export function Donut({ rows, label }: { rows: { name: string; amount: number }[]; label: string }) {
  const { total, segments } = donutSegments(rows)
  const starts = segments.map((_, i) => segments.slice(0, i).reduce((s, x) => s + (x.amount / total) * C, 0))
  const gap = segments.length > 1 ? 1.6 : 0
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-4">
      <div
        className="relative size-[132px] flex-none"
        role="img"
        aria-label={`${label}: ${segments.map((s) => `${s.name} ${s.pct}%`).join(", ") || "no spending"}`}
      >
        <svg viewBox="0 0 100 100" className="size-full -rotate-90">
          <circle cx="50" cy="50" r={R} fill="none" stroke="var(--surface-sunken)" strokeWidth="14" />
          {segments.map((s, i) => {
            const len = (s.amount / total) * C
            return (
              <circle
                key={s.name}
                cx="50"
                cy="50"
                r={R}
                fill="none"
                stroke={s.name === "Other" && segments.length === 4 ? DONUT_COLORS[3] : DONUT_COLORS[i]}
                strokeWidth="14"
                strokeDasharray={`${Math.max(len - gap, 0.1)} ${C}`}
                strokeDashoffset={-starts[i]}
              />
            )
          })}
        </svg>
        <div className="absolute inset-0 grid place-content-center text-center">
          <b className="font-display text-lg leading-[22px] font-bold tabular-nums">{formatIDRCompact(total)}</b>
          <small className="text-xs leading-4 font-medium text-ink-muted">spent</small>
        </div>
      </div>
      <ul className="flex min-w-[160px] flex-1 flex-col gap-2 text-[13px] leading-[18px] font-medium">
        {segments.map((s, i) => (
          <li key={s.name} className="flex items-center gap-2">
            <i
              className="size-2.5 flex-none rounded-[3px]"
              style={{ background: s.name === "Other" && segments.length === 4 ? DONUT_COLORS[3] : DONUT_COLORS[i] }}
            />
            <span className="truncate">{s.name}</span>
            <b className="ml-auto font-bold tabular-nums">{s.pct}%</b>
          </li>
        ))}
        {!segments.length && <li className="text-ink-muted">No spending yet</li>}
      </ul>
    </div>
  )
}

/** BarChart: one pill per month, the current month highlighted with its value. */
export function Bars({ months }: { months: { month: string; amount: number }[] }) {
  const max = Math.max(...months.map((m) => m.amount), 1)
  const last = months.at(-1)!
  return (
    <div
      className="flex h-[130px] items-end gap-3"
      role="img"
      aria-label={`Spending per month: ${months.map((m) => `${formatMonth(m.month)} ${formatIDR(m.amount)}`).join(", ")}`}
    >
      {months.map((m) => {
        const current = m === last
        return (
          <div key={m.month} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5" title={formatIDR(m.amount)}>
            {current && (
              <span className="rounded-full bg-ink px-2 py-0.5 text-[11px] leading-4 font-bold whitespace-nowrap text-surface">
                {formatIDRCompact(m.amount)}
              </span>
            )}
            <i
              className={cn("block w-full max-w-7 rounded-full", current ? "bg-brand" : "bg-line-strong")}
              style={{ height: `${Math.max((m.amount / max) * 100, 4)}%` }}
            />
            <span className={cn("text-xs leading-4 font-semibold", current ? "text-ink" : "text-ink-muted")}>
              {formatMonth(m.month, "short")}
            </span>
          </div>
        )
      })}
    </div>
  )
}
