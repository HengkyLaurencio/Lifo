import { fieldLabel } from "@/components/form"
import { type CashFlow, dayLabel } from "@/lib/cash-flow"
import { formatDue } from "@/lib/dates"
import { donutSegments, formatIDR, formatIDRCompact, formatMonth } from "@/lib/finance"
import { cn } from "@/lib/utils"
import { Pop } from "@/components/pop"
import { ShowMore } from "../show-more"

export { FinanceNav, FinanceTabs } from "./finance-nav"

/** Signed amount: "−IDR 25,000" in ink for spending, "+IDR" in positive for income, plain for transfers. */
export function Amount({ type, amount, className }: { type: "income" | "expense" | "transfer"; amount: number; className?: string }) {
  return (
    <span className={cn("font-bold whitespace-nowrap tabular-nums", type === "income" && "text-positive", className)}>
      {type === "income" ? "+" : type === "expense" ? "−" : ""}
      {formatIDR(amount)}
    </span>
  )
}

export type HistoryItem = { id: string; date: string; amount: number }

/** CX-07: the transactions behind a goal or debt, newest first; negative amounts moved out. */
export function ItemHistory({ title, items, today }: { title: string; items: HistoryItem[]; today: string }) {
  if (!items.length) return null
  return (
    <section aria-label={title} className="flex flex-col gap-1">
      <h3 className={fieldLabel}>{title}</h3>
      <ul>
        {items.map((h) => (
          <li key={h.id} className="flex min-h-11 items-center gap-3 text-sm">
            <span className="flex-1 font-semibold">{formatDue(h.date, null, today)}</span>
            <span className="tabular-nums">{formatIDR(h.amount)}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

const DONUT_COLORS = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)"]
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
                stroke={DONUT_COLORS[i]}
                strokeWidth="14"
                strokeDasharray={`${Math.max(len - gap, 0.1)} ${C}`}
                strokeDashoffset={-starts[i]}
              />
            )
          })}
        </svg>
        <div className="absolute inset-0 grid place-content-center text-center">
          <b className="font-display text-lg leading-[22px] font-light tabular-nums"><Pop value={formatIDRCompact(total)} /></b>
          <small className="text-xs leading-4 font-medium text-ink-muted">spent</small>
        </div>
      </div>
      <ul className="flex min-w-[160px] flex-1 flex-col gap-2 text-[13px] leading-[18px] font-medium">
        {segments.map((s, i) => (
          <li key={s.name} className="flex items-center gap-2">
            <i
              className="size-2.5 flex-none rounded-[3px]"
              style={{ background: DONUT_COLORS[i] }}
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
export function Bars({ months, label = "Spending per month" }: { months: { month: string; amount: number }[]; label?: string }) {
  const max = Math.max(...months.map((m) => m.amount), 1)
  const last = months.at(-1)!
  return (
    <div
      className="flex h-[130px] items-end gap-1 sm:gap-3"
      role="img"
      aria-label={`${label}: ${months.map((m) => `${formatMonth(m.month)} ${formatIDR(m.amount)}`).join(", ")}`}
    >
      {months.map((m) => {
        const current = m === last
        return (
          <div key={m.month} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1.5" title={formatIDR(m.amount)}>
            {current && (
              // the current month is the last bar: its label hangs left instead of past the card edge
              <span className="self-end rounded-full bg-ink px-2 py-0.5 text-[11px] leading-4 font-bold whitespace-nowrap text-surface">
                {formatIDRCompact(m.amount)}
              </span>
            )}
            <i
              className={cn("block w-full max-w-7 rounded-full", current ? "bg-orange" : "bg-chart-4")}
              style={{ height: `${Math.max((Math.max(m.amount, 0) / max) * 100, 4)}%` }}
            />
            <span className={cn("text-[10px] leading-4 font-semibold sm:text-xs", current ? "text-ink" : "text-ink-muted")}>
              {formatMonth(m.month, "short")}
            </span>
          </div>
        )
      })}
    </div>
  )
}

/** FN-29: the balance of the next 30 days as a step line with its lowest day, then the planned movements (also its text version). */
export function CashFlowCard({ flow: { days, lowest, moves, leftOut } }: { flow: CashFlow }) {
  const max = Math.max(...days.map((d) => d.balance), 0)
  const min = Math.min(lowest.balance, 0) // 0 is always in the chart: how close the line gets to it is the point
  const w = 100 / days.length
  const y = (n: number) => (max === min ? 100 : ((max - n) / (max - min)) * 100)
  const below = lowest.balance < 0
  return (
    <section aria-labelledby="flow-title" className="rounded-lg bg-surface p-5 shadow-card">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 id="flow-title" className="text-base leading-6 font-bold">
          Next 30 days
        </h2>
        <span className="text-[13px] leading-[18px] text-ink-muted">Before everyday spending</span>
      </div>
      <p className={cn("mt-1 text-sm leading-5 font-semibold tabular-nums", below && "text-negative")}>
        Lowest: {formatIDR(lowest.balance)} on {dayLabel(lowest.date)}
        {below && ", below zero"}
      </p>
      <div aria-hidden="true" className="relative mt-4 h-[110px]">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible" fill="none">
          <path d={`M0 ${y(0)}H100`} stroke="var(--line)" vectorEffect="non-scaling-stroke" />
          <path
            d={days.map((d, i) => `${i ? "V" : "M0 "}${y(d.balance)}H${(i + 1) * w}`).join("")}
            stroke="var(--chart-1)"
            strokeWidth="2"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        <i
          className={cn("absolute size-2.5 -translate-1/2 rounded-full ring-2 ring-surface", below ? "bg-negative" : "bg-orange")}
          style={{ left: `${(days.indexOf(lowest) + 0.5) * w}%`, top: `${y(lowest.balance)}%` }}
        />
        <div className="absolute inset-0 flex">
          {days.map((d) => (
            <span key={d.date} className="flex-1" title={`${dayLabel(d.date)}: ${formatIDR(d.balance)}`} />
          ))}
        </div>
      </div>
      <p aria-hidden="true" className="mt-2 flex justify-between text-xs leading-4 font-semibold text-ink-muted">
        <span>{dayLabel(days[0].date)}</span>
        <span>{dayLabel(days.at(-1)!.date)}</span>
      </p>
      {leftOut.length > 0 && <p className="mt-2 text-[13px] leading-[18px] text-ink-muted">Not included, no due day set: {leftOut.join(", ")}</p>}
      {moves.length ? (
        <ShowMore max={5} label="Planned in the next 30 days" className="mt-2 *:border-b *:border-line *:last:border-0">
          {moves.map((m) => (
            <li key={m.key} className="flex min-h-11 items-center gap-3 text-sm">
              <span className="w-14 flex-none text-ink-muted">{dayLabel(m.due)}</span>
              <span className="min-w-0 flex-1 truncate font-semibold">
                {m.name}
                {m.due < m.date && <span className="font-normal text-ink-muted"> · overdue</span>}
              </span>
              <Amount type={m.amount < 0 ? "expense" : "income"} amount={Math.abs(m.amount)} />
            </li>
          ))}
        </ShowMore>
      ) : (
        <p className="mt-2 text-sm leading-5 text-ink-muted">Nothing planned in the next 30 days.</p>
      )}
    </section>
  )
}
