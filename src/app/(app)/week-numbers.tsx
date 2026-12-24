import { weekChange } from "@/lib/today"
import { cn } from "@/lib/utils"

/** TY-12: tasks finished and money spent, each against the week before. */
export function WeekNumbers({ idr, done, donePrev, spent, spentPrev }: { idr: (n: number) => string; done: number; donePrev: number; spent: number; spentPrev: number }) {
  const rows = [
    { label: "Tasks finished", value: String(done), change: weekChange(done, donePrev), good: (n: number) => n >= 0 },
    { label: "Spent", value: idr(spent), change: weekChange(spent, spentPrev), good: (n: number) => n <= 0 },
  ]
  return (
    <dl className="grid grid-cols-2 gap-3">
      {rows.map((r) => (
        <div key={r.label} className="flex flex-col gap-1">
          <dt className="text-[13px] leading-[18px] font-medium text-ink-muted">{r.label}</dt>
          <dd className="font-display text-[22px] leading-7 font-light tracking-[-0.02em] tabular-nums">{r.value}</dd>
          <dd className="text-[13px] text-ink-muted">
            {r.change ? (
              <span
                className={cn(
                  "inline-flex h-6 items-center rounded-full px-2.5 font-semibold",
                  r.good(r.change.diff) ? "bg-brand-soft text-brand-ink" : "bg-peach-soft text-peach-ink",
                )}
              >
                {r.change.pct > 0 ? "+" : ""}
                {r.change.pct}% vs the week before
              </span>
            ) : (
              "Nothing to compare yet"
            )}
          </dd>
        </div>
      ))}
    </dl>
  )
}
