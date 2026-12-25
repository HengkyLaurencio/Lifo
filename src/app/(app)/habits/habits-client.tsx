"use client"

import { ArchiveIcon, CheckIcon, ChevronDownIcon, ChevronUpIcon, PlusIcon, Trash2Icon } from "lucide-react"
import Link from "next/link"
import { useOptimistic, useState } from "react"
import { toast } from "sonner"
import { DetailView } from "@/components/detail-view"
import { fieldLabel, formFooter, grabber, hint, select, sheetBody } from "@/components/form"
import { Segmented } from "@/components/segmented"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet"
import { undoAction, useActionTransition } from "@/components/use-action-transition"
import { WeekdayPicker } from "@/components/weekday-picker"
import { addDays, formatTime } from "@/lib/dates"
import { canTick, type DayState, dayState } from "@/lib/habits"
import { WEEKDAYS } from "@/lib/repeat"
import { cn } from "@/lib/utils"
import { card, cardHead, cardMeta, cardTitle } from "../today-styles"
import { archiveHabit, deleteHabit, type HabitInput, moveHabit, saveHabit, setHabitDone } from "./actions"

export type HabitView = {
  id: string
  name: string
  tone: "brand" | "peach"
  days: HabitInput["days"]
  startsOn: string
  reminderTime: string | null
  /** Days it was done: this page's week and the last 12 weeks */
  done: string[]
  week: { done: number; total: number }
  streak: number
}

const fmt = (d: string, o: Intl.DateTimeFormatOptions) => new Date(`${d}T00:00Z`).toLocaleDateString("en-US", { ...o, timeZone: "UTC" })
const dayName = (d: string) => fmt(d, { weekday: "long", month: "long", day: "numeric" })
const SAYS: Record<DayState, string> = { done: "done", missed: "not done", open: "not done yet", ahead: "coming up", off: "not scheduled" }
const ofWeek = (w: HabitView["week"], current: boolean) => `${w.done} of ${w.total}${current ? " this week" : ""}`
const inARow = (n: number) => `${n} in a row`
const daysText = (days: HabitView["days"]) => (days.length === 7 ? "Every day" : WEEKDAYS.filter((d) => days.includes(d)).map((d) => d[0] + d[1].toLowerCase()).join(", "))

function useTick(h: { id: string; name: string }, day: string, saved: boolean) {
  const [done, setDone] = useOptimistic(saved)
  const [, start] = useActionTransition()
  const toggle = () =>
    start(async () => {
      setDone(!done)
      const r = await setHabitDone(h.id, day, !done)
      if (!r.ok) toast.error(r.error)
    })
  return [done, toggle] as const
}

/** HB-03: one day of one habit; a check, a ring or a dot, so it never depends on color. */
function DayButton({ h, day, today }: { h: HabitView; day: string; today: string }) {
  const [done, toggle] = useTick(h, day, h.done.includes(day))
  const state = done ? "done" : dayState(h, new Set(h.done.filter((d) => d !== day)), day, today)
  return (
    <button
      type="button"
      aria-label={`${h.name}, ${dayName(day)}, ${SAYS[state]}`}
      disabled={!canTick(h, day, today)}
      onClick={toggle}
      className="grid min-h-11 w-full place-items-center rounded-md press enabled:hover:bg-sunken"
    >
      <span
        className={cn(
          "grid size-7 place-items-center rounded-full",
          state === "done" && (h.tone === "peach" ? "bg-peach text-on-peach" : "bg-brand text-on-brand"),
          (state === "missed" || state === "open") && "border-2 border-line-strong",
          state === "ahead" && "border-2 border-dashed border-line",
        )}
      >
        {state === "done" ? <CheckIcon className="size-4" strokeWidth={2.5} /> : state === "off" && <span className="size-1 rounded-full bg-line-strong" />}
      </span>
    </button>
  )
}

/** HB-01/03: the habits of one week; a name opens its details. */
export function HabitList({ habits, week, today }: { habits: HabitView[]; week: string; today: string }) {
  const [openId, setOpenId] = useState<string | null>(null)
  const [pending, start] = useActionTransition()
  const days = Array.from({ length: 7 }, (_, i) => addDays(week, i))
  const current = days.includes(today)
  const open = habits.find((h) => h.id === openId)
  const move = (id: string, by: 1 | -1) =>
    start(async () => {
      const r = await moveHabit(id, by)
      if (!r.ok) toast.error(r.error)
    })
  return (
    <>
      <div aria-hidden="true" className="grid grid-cols-7 md:ml-[calc(40%+16px)]">
        {days.map((d) => (
          <span key={d} className={cn("text-center text-xs leading-4 font-semibold text-ink-muted", d === today && "text-ink")}>
            {fmt(d, { weekday: "short" })}
            <b className={cn("block text-sm leading-5", d === today && "underline decoration-orange decoration-2 underline-offset-4")}>{Number(d.slice(8))}</b>
          </span>
        ))}
      </div>
      <ul aria-label="Habits" className="flex flex-col">
        {habits.map((h, i) => (
          <li key={h.id} className="grid gap-1 border-b border-line py-3 last:border-0 md:grid-cols-[40%_minmax(0,1fr)] md:items-center md:gap-4">
            <div className="flex min-w-0 items-center gap-1">
              <button type="button" onClick={() => setOpenId(h.id)} className="min-h-11 min-w-0 flex-1 rounded-sm text-left">
                <span className="block truncate text-[15px] leading-[22px] font-semibold">{h.name}</span>
                <span className="block truncate text-[13px] leading-[18px] text-ink-muted">{[ofWeek(h.week, current), h.streak > 1 && inARow(h.streak)].filter(Boolean).join(" · ")}</span>
              </button>
              {habits.length > 1 && (
                <span className="flex flex-none">
                  <Button variant="ghost" size="icon" aria-label={`Move ${h.name} up`} disabled={pending || i === 0} onClick={() => move(h.id, -1)}>
                    <ChevronUpIcon />
                  </Button>
                  <Button variant="ghost" size="icon" aria-label={`Move ${h.name} down`} disabled={pending || i === habits.length - 1} onClick={() => move(h.id, 1)}>
                    <ChevronDownIcon />
                  </Button>
                </span>
              )}
            </div>
            <div role="group" aria-label={h.name} className="grid grid-cols-7">
              {days.map((d) => (
                <DayButton key={d} h={h} day={d} today={today} />
              ))}
            </div>
          </li>
        ))}
      </ul>
      <HabitSheet key={openId} open={!!open} onOpenChange={(o) => !o && setOpenId(null)} habit={open} today={today} current={current} />
    </>
  )
}

export function NewHabitButton() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button variant="primary" onClick={() => setOpen(true)}>
        <PlusIcon /> New habit
      </Button>
      <HabitSheet key={String(open)} open={open} onOpenChange={setOpen} />
    </>
  )
}

function HabitSheet({ open, onOpenChange, habit, today = "", current = true }: { open: boolean; onOpenChange: (o: boolean) => void; habit?: HabitView; today?: string; current?: boolean }) {
  const fresh = (): HabitInput => ({ name: habit?.name ?? "", days: habit?.days ?? [...WEEKDAYS], tone: habit?.tone ?? "brand", reminderTime: habit?.reminderTime?.slice(0, 5) ?? "" })
  const [f, setF] = useState(fresh)
  const [mode, setMode] = useState<"view" | "edit">(habit ? "view" : "edit")
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState<string>()
  const [pending, start] = useActionTransition()
  const set = (patch: Partial<HabitInput>) => (setF({ ...f, ...patch }), setError(undefined))
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, done: () => void) =>
    start(async () => {
      const r = await fn()
      if (!r.ok) return setError(r.error)
      onOpenChange(false)
      done()
    })
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className={sheetBody}>
        {grabber}
        <SheetTitle className="text-xl leading-7 font-bold text-ink">{habit && mode === "view" ? habit.name : habit ? "Edit habit" : "New habit"}</SheetTitle>
        <SheetDescription className="sr-only">Name, days and reminder</SheetDescription>
        {habit && mode === "view" ? (
          <DetailView
            rows={[
              [current ? "This week" : "Week shown", `${habit.week.done} of ${habit.week.total}`],
              ["Streak", inARow(habit.streak)],
              ["Days", daysText(habit.days)],
              ["Reminder", habit.reminderTime && formatTime(habit.reminderTime)],
              ["Since", fmt(habit.startsOn, { month: "short", day: "numeric", year: "numeric" })],
            ]}
            secondary={
              <>
                <Button type="button" variant="ghost" onClick={() => setDeleting(true)} disabled={pending}>
                  <Trash2Icon /> Delete
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  disabled={pending}
                  onClick={() =>
                    run(
                      () => archiveHabit(habit.id, true),
                      () => toast(`${habit.name} archived`, { duration: 5000, action: { label: "Undo", onClick: () => undoAction(() => archiveHabit(habit.id, false)) } }),
                    )
                  }
                >
                  <ArchiveIcon /> Archive
                </Button>
              </>
            }
            onEdit={() => setMode("edit")}
          >
            <Weeks habit={habit} today={today} />
            {error && (
              <p role="alert" className="text-xs text-negative">
                {error}
              </p>
            )}
          </DetailView>
        ) : (
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault()
              run(
                () => saveHabit(habit?.id ?? null, f),
                () => toast.success(habit ? "Habit saved" : "Habit added"),
              )
            }}
          >
            <label className="flex flex-col gap-1.5">
              <span className={fieldLabel}>Name</span>
              <Input value={f.name} maxLength={80} autoFocus={!habit} placeholder="e.g. Read 10 pages" onChange={(e) => set({ name: e.target.value })} />
            </label>
            <div className="flex flex-col gap-1.5">
              <span className={fieldLabel}>Days</span>
              <WeekdayPicker value={f.days} onChange={(days) => set({ days })} />
            </div>
            <div className="flex flex-col gap-1.5">
              <span className={fieldLabel}>Color</span>
              <Segmented label="Color" full value={f.tone} onChange={(tone) => set({ tone })} options={[["brand", "Green"], ["peach", "Peach"]]} />
            </div>
            <label className="flex flex-col gap-1.5">
              <span className={fieldLabel}>Reminder</span>
              <input type="time" className={select} value={f.reminderTime} onChange={(e) => set({ reminderTime: e.target.value })} />
              <span className={hint}>Leave empty for no reminder. None is sent once it is done that day.</span>
            </label>
            <p role="alert" className="min-h-4 text-xs text-negative">
              {error}
            </p>
            <div className={formFooter}>
              {habit && (
                <Button type="button" variant="ghost" disabled={pending} onClick={() => (setF(fresh()), setError(undefined), setMode("view"))}>
                  Cancel
                </Button>
              )}
              <Button type="submit" variant="primary" className="ml-auto" disabled={pending || !f.name.trim() || !f.days.length}>
                Save
              </Button>
            </div>
          </form>
        )}
        {habit && (
          <Dialog open={deleting} onOpenChange={setDeleting}>
            <DialogContent>
              <DialogTitle className="text-xl leading-7 font-bold">Delete {habit.name}?</DialogTitle>
              <DialogDescription className="text-sm text-ink-muted">Its whole history is deleted too. This can&apos;t be undone. Archive it to keep the history.</DialogDescription>
              <Button variant="destructive" disabled={pending} onClick={() => run(() => deleteHabit(habit.id), () => toast(`${habit.name} deleted`))}>
                Delete
              </Button>
              <Button variant="ghost" onClick={() => setDeleting(false)}>
                Cancel
              </Button>
            </DialogContent>
          </Dialog>
        )}
      </SheetContent>
    </Sheet>
  )
}

/** HB-04: the last 12 weeks, one column each, up to today's week. */
function Weeks({ habit, today }: { habit: HabitView; today: string }) {
  const done = new Set(habit.done)
  const last = addDays(today, -(new Date(`${today}T00:00Z`).getUTCDay())) // Sunday of this week
  const days = Array.from({ length: 84 }, (_, i) => addDays(last, i - 77))
  const states = days.map((d) => dayState(habit, done, d, today))
  const n = states.filter((s) => s === "done").length
  return (
    <div className="flex flex-col gap-1.5">
      <span className={fieldLabel}>Last 12 weeks</span>
      <div role="img" aria-label={`Done on ${n} ${n === 1 ? "day" : "days"} in the last 12 weeks`} className="grid w-fit grid-flow-col grid-rows-7 gap-1">
        {states.map((s, i) => (
          <span
            key={days[i]}
            className={cn(
              "size-4 rounded-[4px]",
              s === "done" ? (habit.tone === "peach" ? "bg-peach" : "bg-brand") : s === "missed" || s === "open" ? "border-2 border-line-strong" : "bg-sunken",
              s === "ahead" && "opacity-0",
            )}
          />
        ))}
      </div>
      <p className={hint}>Filled: done. Outlined: missed.</p>
    </div>
  )
}

/** HB-02: today's habits on Today, one tap each. */
export function HabitsCard({ habits, today }: { habits: (Pick<HabitView, "id" | "name" | "tone" | "week"> & { done: boolean })[]; today: string }) {
  return (
    <section aria-labelledby="habits-title" className={card}>
      <div className={cardHead}>
        <h2 id="habits-title" className={cardTitle}>
          <Link href="/habits" className="tap relative hover:underline">
            Habits
          </Link>
        </h2>
        <span className={cardMeta}>
          {habits.filter((h) => h.done).length} of {habits.length} today
        </span>
      </div>
      <ul className="grid pt-2 md:grid-cols-2 md:gap-x-6 lg:grid-cols-3">
        {habits.map((h) => (
          <TodayHabit key={h.id} h={h} today={today} />
        ))}
      </ul>
    </section>
  )
}

/** HB-02: on Today until the first habit is made. */
export function FirstHabitCard() {
  return (
    <section aria-labelledby="habits-title" className={cn(card, "flex flex-col items-start gap-3")}>
      <div className="pr-11">
        <h2 id="habits-title" className={cardTitle}>
          Add a habit
        </h2>
        <p className="text-sm text-ink-muted">Something small, like reading ten pages. Tick it off here on its days.</p>
      </div>
      <NewHabitButton />
    </section>
  )
}

function TodayHabit({ h, today }: { h: React.ComponentProps<typeof HabitsCard>["habits"][number]; today: string }) {
  const [done, toggle] = useTick(h, today, h.done)
  return (
    <li>
      <button type="button" role="checkbox" aria-checked={done} aria-label={`Done today: ${h.name}`} onClick={toggle} className="group flex min-h-11 w-full items-center gap-3 rounded-sm text-left">
        <span
          className={cn(
            "grid size-6 flex-none place-items-center rounded-full border-2 border-line-strong text-transparent",
            done && (h.tone === "peach" ? "border-peach bg-peach text-on-peach" : "border-brand bg-brand text-on-brand"),
          )}
        >
          <CheckIcon className="size-3.5" strokeWidth={2.5} />
        </span>
        <span className={cn("min-w-0 flex-1 truncate text-[15px] font-semibold", done && "text-ink-muted line-through")}>{h.name}</span>
        <span className="flex-none text-sm text-ink-muted tabular-nums">
          {h.week.done} of {h.week.total}
        </span>
      </button>
    </li>
  )
}

export function ArchivedHabits({ habits }: { habits: { id: string; name: string }[] }) {
  const [pending, start] = useActionTransition()
  return (
    <ul className="flex flex-col" aria-label="Archived habits">
      {habits.map((h) => (
        <li key={h.id} className="flex min-h-11 items-center gap-3 border-b border-line py-1 last:border-0">
          <span className="min-w-0 flex-1 truncate text-sm font-semibold text-ink-muted">{h.name}</span>
          <Button
            size="sm"
            variant="soft"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const r = await archiveHabit(h.id, false)
                if (r.ok) toast.success(`${h.name} is back`)
                else toast.error(r.error)
              })
            }
          >
            Restore
          </Button>
        </li>
      ))}
    </ul>
  )
}
