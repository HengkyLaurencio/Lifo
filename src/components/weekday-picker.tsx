"use client"

import { WEEKDAYS, type Weekday } from "@/lib/repeat"

const SHORT: Record<Weekday, string> = { SU: "S", MO: "M", TU: "T", WE: "W", TH: "T", FR: "F", SA: "S" }
const NAMES: Record<Weekday, string> = { SU: "Sunday", MO: "Monday", TU: "Tuesday", WE: "Wednesday", TH: "Thursday", FR: "Friday", SA: "Saturday" }

/** "Repeat on" days for weekly rules (Agenda AG-05, Todo TD-11). */
export function WeekdayPicker({ value, onChange }: { value: Weekday[]; onChange: (days: Weekday[]) => void }) {
  return (
    <div role="group" aria-label="Repeat on" className="flex flex-wrap gap-1 rounded-[22px] bg-sunken p-1">
      {WEEKDAYS.map((d) => (
        <button
          key={d}
          type="button"
          aria-label={NAMES[d]}
          aria-pressed={value.includes(d)}
          className="tap relative h-9 flex-1 rounded-full px-2 text-sm font-semibold whitespace-nowrap text-ink-muted press duration-200 aria-pressed:bg-surface aria-pressed:text-ink aria-pressed:shadow-card"
          onClick={() => onChange(value.includes(d) ? value.filter((x) => x !== d) : [...value, d])}
        >
          {SHORT[d]}
        </button>
      ))}
    </div>
  )
}
