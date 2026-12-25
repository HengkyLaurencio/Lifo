"use client"

import { useEffect, useOptimistic, useRef, useState } from "react"
import { toast } from "sonner"
import { grabber, hint, sheetBody } from "@/components/form"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet"
import { undoAction, useActionTransition } from "@/components/use-action-transition"
import { lastUsed } from "@/components/use-form-draft"
import { useRowSheet } from "@/components/use-open-param"
import { formatDuration, formatTime } from "@/lib/dates"
import { DAY, formAt, lanes, shift, snap, spanOn, STEP, stretch } from "@/lib/day-grid"
import { cn } from "@/lib/utils"
import { ScheduleCheck } from "../today-client"
import { blockForm, createEvent, deleteEvent, updateEvent } from "./actions"
import { type CalendarOption, type EventForm, EventRow, EventSheet, type EventView } from "./agenda-client"

export type PlanTask = { id: string; title: string; meta: string; minutes: number | null }

const HOUR = 64 // px
const px = (minutes: number) => (minutes / 60) * HOUR
const clock = (date: string, m: number) => formatTime(formAt({}, date, m, m).startTime)

/** With text selected on the page, the browser would drag the selection and cancel ours. */
const noNativeDrag = (e: React.DragEvent) => e.preventDefault()

type Span = { start: number; end: number }
type Placed = Span & { ev: EventView; whole: boolean }

/** AG-17: one day by the hour. Drag (mouse or pen) or the arrow keys move a block; a tap on a free hour plans a task there. */
export function DayPlan({
  date,
  now,
  events,
  tasks,
  calendars,
  initial,
}: {
  date: string
  /** Minutes since midnight, when the day shown is today */
  now: number | null
  events: EventView[]
  tasks: PlanTask[]
  calendars: CalendarOption[]
  initial: EventForm
}) {
  const [, start] = useActionTransition()
  const [saving, setSaving] = useOptimistic<(Span & { key: string }) | null>(null)
  // a drag or arrow keys not saved yet
  const [draft, setDraft] = useState<(Span & { key: string }) | null>(null)
  const [drop, setDrop] = useState<{ task: PlanTask; x: number; y: number; at: number | null } | null>(null)
  const [slot, setSlot] = useState<number | null>(null)
  const [form, setForm] = useState<{ form: EventForm; calendars: CalendarOption[]; taskId?: string } | null>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const grid = useRef<HTMLDivElement>(null)
  // `to`: where it would land. A release can come before the last move has rendered, so state may be behind.
  const grab = useRef<{ minute: number; from: Span; to: Span | null; moved: boolean; resize?: boolean } | null>(null)
  const dragged = useRef(false) // the click that ends a drag opens nothing
  const nudge = useRef<ReturnType<typeof setTimeout>>(undefined)

  const placed: Placed[] = events
    .filter((ev) => !ev.form.allDay)
    .map((ev) => {
      const s = spanOn(date, ev.form)
      const m = draft?.key === ev.key ? draft : saving?.key === ev.key ? saving : s
      return { ev, start: m.start, end: m.end, whole: s.whole && !ev.synced }
    })
  const planned = placed.reduce((n, p) => n + (p.ev.task ? p.end - p.start : 0), 0)

  const first = Math.min(...placed.map((p) => p.start), now ?? 8 * 60, 8 * 60)
  useEffect(() => {
    scroller.current?.scrollTo({ top: px(Math.max(first - 30, 0)) })
    // only when another day opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date])
  useEffect(() => () => clearTimeout(nudge.current), [])

  const minuteAt = (y: number) => ((y - grid.current!.getBoundingClientRect().top) / HOUR) * 60

  const move = (p: Placed, to: Span) =>
    start(async () => {
      setDraft(null)
      const was = spanOn(date, p.ev.form)
      if (to.start === was.start && to.end === was.end) return
      setSaving({ key: p.ev.key, ...to })
      // a repeating event: only this one
      const save = (f: EventForm) => updateEvent(p.ev.eventId, f, p.ev.recurring ? "this" : "all", p.ev.originalStart)
      const r = await save(formAt(p.ev.form, date, to.start, to.end))
      if (!r.ok) return void toast.error(r.error)
      toast(`${p.ev.title}: ${clock(date, to.start)} – ${clock(date, to.end)}`, { duration: 5000, action: { label: "Undo", onClick: () => undoAction(() => save(p.ev.form)) } })
    })

  const plan = (task: PlanTask, at: number) =>
    start(async () => {
      setSlot(null)
      const last = lastUsed("block-calendar")
      const calendarId = calendars.some((c) => c.id === last && c.writable !== false) ? last! : initial.calendarId
      const span = shift({ start: at, end: at + (task.minutes ?? 60) }, 0)
      const r = await createEvent({ ...formAt(initial, date, span.start, span.end), title: task.title, calendarId }, crypto.randomUUID(), task.id)
      if (!r.ok) return void toast.error(r.error)
      const { id } = r
      toast.success("Time blocked", id ? { duration: 5000, action: { label: "Undo", onClick: () => undoAction(() => deleteEvent(id, "all", null)) } } : undefined)
    })

  const pointer = (p: Placed, resize?: boolean) => ({
    onPointerDown: (e: React.PointerEvent) => {
      if (!p.whole || e.button || e.pointerType === "touch") return // touch scrolls
      e.stopPropagation()
      e.currentTarget.setPointerCapture(e.pointerId)
      dragged.current = false
      grab.current = { minute: minuteAt(e.clientY), from: p, to: null, moved: false, resize }
    },
    onPointerMove: (e: React.PointerEvent) => {
      const g = grab.current
      if (!g) return
      const by = snap(minuteAt(e.clientY) - g.minute)
      if (!by && !g.moved) return
      g.moved = dragged.current = true
      g.to = (g.resize ? stretch : shift)(g.from, by)
      setDraft({ key: p.ev.key, ...g.to })
    },
    onPointerUp: () => {
      const g = grab.current
      grab.current = null
      if (g?.to) move(p, g.to)
    },
    onDragStart: noNativeDrag,
    onPointerCancel: () => {
      grab.current = null
      setDraft(null)
    },
  })

  const onKey = (e: React.KeyboardEvent, p: Placed) => {
    if (e.key === "Escape" && draft) {
      clearTimeout(nudge.current)
      return setDraft(null)
    }
    if (!p.whole || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return
    e.preventDefault()
    const to = (e.shiftKey ? stretch : shift)(p, e.key === "ArrowUp" ? -STEP : STEP)
    setDraft({ key: p.ev.key, ...to })
    clearTimeout(nudge.current)
    nudge.current = setTimeout(() => move(p, to), 800) // one save for several presses
  }

  const taskDrag = (task: PlanTask) => ({
    onPointerDown: (e: React.PointerEvent) => {
      if (e.button || e.pointerType === "touch") return
      e.currentTarget.setPointerCapture(e.pointerId)
      dragged.current = false
      grab.current = { minute: 0, from: { start: e.clientX, end: e.clientY }, to: null, moved: false }
    },
    onPointerMove: (e: React.PointerEvent) => {
      const g = grab.current
      if (!g || (!g.moved && Math.hypot(e.clientX - g.from.start, e.clientY - g.from.end) < 6)) return
      g.moved = dragged.current = true
      const b = scroller.current!.getBoundingClientRect()
      const over = e.clientX > b.left && e.clientX < b.right && e.clientY > b.top && e.clientY < b.bottom
      const length = task.minutes ?? 60
      g.to = over ? shift({ start: 0, end: length }, snap(minuteAt(e.clientY))) : null
      setDrop({ task, x: e.clientX, y: e.clientY, at: g.to && g.to.start })
    },
    onPointerUp: () => {
      const to = grab.current?.to
      grab.current = null
      setDrop(null)
      if (to) plan(task, to.start)
    },
    onDragStart: noNativeDrag,
    onPointerCancel: () => {
      grab.current = null
      setDrop(null)
    },
  })
  const openForm = (task: PlanTask) =>
    start(async () => {
      const r = await blockForm(task.id, date)
      if (r.ok) setForm({ ...r, taskId: task.id })
      else toast.error(r.error)
    })

  return (
    <div className="grid min-w-0 gap-4 lg:grid-cols-[220px_minmax(0,1fr)]">
      <section aria-labelledby="unplanned-title" className="flex min-w-0 flex-col gap-2 max-lg:hidden">
        <h3 id="unplanned-title" className="text-[13px] leading-[18px] font-semibold text-ink-muted">
          Not planned yet
        </h3>
        {tasks.length ? (
          <ul className="flex max-h-[70dvh] flex-col gap-2 overflow-y-auto">
            {tasks.map((t) => (
              <li key={t.id}>
                <button
                  type="button"
                  {...taskDrag(t)}
                  onClick={() => !dragged.current && openForm(t)}
                  className="flex min-h-11 w-full cursor-grab flex-col justify-center rounded-md bg-sunken px-3 py-2 text-left active:cursor-grabbing"
                >
                  <span className="w-full truncate text-sm font-semibold">{t.title}</span>
                  <span className="w-full truncate text-xs text-ink-muted">{[t.meta, t.minutes && formatDuration(t.minutes * 60_000)].filter(Boolean).join(" · ")}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className={hint}>Every task due by this day has its time.</p>
        )}
      </section>
      <div className="flex min-w-0 flex-col gap-3">
        <p className="text-[13px] leading-[18px] font-semibold text-ink-muted">{planned ? `${formatDuration(planned * 60_000)} planned for tasks` : "No time planned for tasks"}</p>
        {events.some((ev) => ev.form.allDay) && (
          <ul aria-label="All day">
            {events
              .filter((ev) => ev.form.allDay)
              .map((ev) => (
                <EventRow key={ev.key} ev={ev} calendars={calendars} />
              ))}
          </ul>
        )}
        <div ref={scroller} className="relative h-[70dvh] overflow-y-auto rounded-md border border-line">
          <div
            ref={grid}
            data-testid="day-grid"
            className="relative"
            style={{ height: px(DAY) }}
            // the keyboard has "Block time" and "New event" for this
            onClick={(e) => e.target === e.currentTarget && setSlot(Math.min(Math.floor(minuteAt(e.clientY) / 30) * 30, DAY - 30))}
          >
            {Array.from({ length: 24 }, (_, h) => (
              <div key={h} aria-hidden="true" className="pointer-events-none absolute inset-x-0 border-t border-line first:border-0" style={{ top: px(h * 60) }}>
                <span className="block w-14 pt-1 pr-2 text-right text-xs text-ink-muted tabular-nums">{clock(date, h * 60).replace(":00", "")}</span>
              </div>
            ))}
            {now !== null && <span aria-hidden="true" className="pointer-events-none absolute right-0 left-14 z-10 h-0.5 bg-orange" style={{ top: px(now) }} />}
            <ul aria-label="Events" className="pointer-events-none absolute inset-y-0 right-1 left-16">
              {lanes(placed).map((p) => (
                <DayBlock
                  key={p.ev.key}
                  p={p}
                  time={`${clock(date, p.start)} – ${clock(date, p.end)}`}
                  calendars={calendars}
                  active={draft?.key === p.ev.key}
                  drag={pointer(p)}
                  resize={pointer(p, true)}
                  onKeyDown={(e) => onKey(e, p)}
                  canOpen={() => !dragged.current}
                />
              ))}
              {drop && drop.at !== null && (
                <li aria-hidden="true" className="absolute inset-x-0 rounded-sm border-2 border-dashed border-line-strong bg-surface px-2 text-xs font-semibold" style={{ top: px(drop.at), height: px(drop.task.minutes ?? 60) }}>
                  {clock(date, drop.at)} {drop.task.title}
                </li>
              )}
            </ul>
          </div>
        </div>
        <p role="status" className="sr-only">
          {draft && `${clock(date, draft.start)} to ${clock(date, draft.end)}`}
        </p>
        <p className={cn(hint, "max-lg:hidden")}>Drag a task into the day. Drag a block, or use the arrow keys, to move it; hold Shift to change its length.</p>
        <p className={cn(hint, "lg:hidden")}>Tap a free hour to plan a task there.</p>
      </div>
      {drop && drop.at === null && (
        <span aria-hidden="true" className="pointer-events-none fixed z-50 max-w-52 truncate rounded-md bg-surface px-3 py-2 text-sm font-semibold shadow-fab" style={{ left: drop.x + 8, top: drop.y + 8 }}>
          {drop.task.title}
        </span>
      )}
      <Sheet open={slot !== null} onOpenChange={(o) => !o && setSlot(null)}>
        <SheetContent side="bottom" className={sheetBody}>
          {grabber}
          <SheetTitle className="text-xl leading-7 font-bold text-ink">Plan {slot !== null && clock(date, slot)}</SheetTitle>
          <SheetDescription className={hint}>{tasks.length ? "Pick a task to work on then." : "Every task due by this day has its time."}</SheetDescription>
          <ul className="flex flex-col" aria-label="Tasks to plan">
            {tasks.map((t) => (
              <li key={t.id} className="border-b border-line last:border-0">
                <button type="button" onClick={() => slot !== null && plan(t, slot)} className="flex min-h-11 w-full items-center gap-3 py-2 text-left">
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold">{t.title}</span>
                  <span className="flex-none text-[13px] text-ink-muted">{[t.meta, formatDuration((t.minutes ?? 60) * 60_000)].filter(Boolean).join(" · ")}</span>
                </button>
              </li>
            ))}
          </ul>
          <Button
            variant="soft"
            className="self-start"
            onClick={() => {
              if (slot === null) return
              setForm({ form: formAt(initial, date, slot, Math.min(slot + 60, DAY)), calendars })
              setSlot(null)
            }}
          >
            New event
          </Button>
        </SheetContent>
      </Sheet>
      {form && <EventSheet open onOpenChange={(o) => !o && setForm(null)} initial={form.form} calendars={form.calendars} taskId={form.taskId} />}
    </div>
  )
}

function DayBlock({
  p,
  time,
  calendars,
  active,
  drag,
  resize,
  onKeyDown,
  canOpen,
}: {
  p: Placed & { lane: number; of: number }
  time: string
  calendars: CalendarOption[]
  active: boolean
  drag: React.HTMLAttributes<HTMLElement>
  resize: React.HTMLAttributes<HTMLElement>
  onKeyDown: (e: React.KeyboardEvent) => void
  canOpen: () => boolean
}) {
  const { ev } = p
  const [sheet, setSheet] = useRowSheet(ev.eventId, true)
  const height = Math.max(px(p.end - p.start), 20)
  return (
    <li
      className={cn(
        "pointer-events-auto absolute flex gap-2 overflow-hidden rounded-sm border border-surface px-2",
        height > 30 ? "py-1" : "items-center",
        ev.tone === "peach" ? "bg-peach-soft text-peach-ink" : "bg-brand-soft text-brand-ink",
        active && "z-10 shadow-fab",
      )}
      style={{ top: px(p.start), height, left: `${(p.lane / p.of) * 100}%`, width: `${100 / p.of}%` }}
    >
      {ev.task && height > 24 && (
        <span className="ml-1 flex-none">
          <ScheduleCheck id={ev.task.id} title={ev.task.title} done={ev.task.done} />
        </span>
      )}
      <button
        type="button"
        {...drag}
        onKeyDown={onKeyDown}
        onClick={() => canOpen() && setSheet(true)}
        aria-label={`${ev.title}, ${time}`}
        className={cn("min-w-0 flex-1 text-left text-xs leading-4 after:absolute after:inset-0", height > 30 && "self-start", p.whole && "cursor-grab active:cursor-grabbing")}
      >
        <span className={cn("block truncate font-semibold", ev.task?.done && "line-through")}>{ev.title}</span>
        {height > 40 && <span className="block truncate">{time}</span>}
      </button>
      {p.whole && <span aria-hidden="true" {...resize} className="absolute inset-x-0 bottom-0 z-10 h-1.5 cursor-ns-resize" />}
      <EventSheet key={String(!!sheet)} open={!!sheet} onOpenChange={(o) => setSheet(o || null)} initial={ev.form} calendars={calendars} event={ev} />
    </li>
  )
}
