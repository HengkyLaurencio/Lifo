"use client"

import { DownloadIcon, ExternalLinkIcon, ListTodoIcon, MoreHorizontalIcon, NotebookPenIcon, PlusIcon, Trash2Icon } from "lucide-react"
import Link from "next/link"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useEffect, useState } from "react"
import { toast } from "sonner"
import { useRowSheet } from "@/components/use-open-param"
import { undoAction, useActionTransition } from "@/components/use-action-transition"
import { Segmented } from "@/components/segmented"
import { Button, buttonVariants } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet"
import { Switch } from "@/components/ui/switch"
import { WeekdayPicker } from "@/components/weekday-picker"
import { addDays, daysBetween } from "@/lib/dates"
import { itemHref } from "@/lib/item-href"
import { DURATIONS, REMINDER_MINUTES, type FormFreq, type Freq, type Weekday } from "@/lib/repeat"
import { cn } from "@/lib/utils"
import { DetailView } from "@/components/detail-view"
import { LinkedItems } from "@/components/linked-items"
import { createEventNote } from "../notes/actions"
import { ScheduleCheck } from "../today-client"
import { createEventTask } from "../todo/actions"
import {
  createEvent,
  deleteCalendar,
  deleteEvent,
  eventOverlaps,
  importIcsCalendar,
  saveCalendar,
  restoreEvent,
  setCalendarVisible,
  setEventReminders,
  stopCalendarSync,
  syncCalendarNow,
  updateEvent,
} from "./actions"
import type { Scope } from "@/lib/agenda-db"
import { fieldLabel, formFooter, grabber, hint, select, sheetBody } from "@/components/form"
import { lastUsed, rememberLast, useFormDraft } from "@/components/use-form-draft"

export type EventForm = {
  title: string
  location: string
  description: string
  calendarId: string
  allDay: boolean
  startDate: string
  startTime: string
  endDate: string
  endTime: string
  freq: FormFreq
  days: Weekday[]
  until: string
  reminders: number[]
}
export type EventView = {
  key: string
  eventId: string
  originalStart: string | null
  recurring: boolean
  /** From a Google calendar that is still synced: read-only here (AGD-03). */
  synced: boolean
  googleLink: string | null
  /** The repeat in words, for a rule the form can't express (AGD-04). */
  customRepeat: string | null
  tone: "brand" | "peach"
  title: string
  time: string
  meta: string
  isNow: boolean
  form: EventForm
  notes: { id: string; title: string }[]
  noteTitle: string
  /** AG-16: the task this time is planned for */
  task: { id: string; title: string; done: boolean } | null
}
export type CalendarOption = { id: string; name: string; tone: "brand" | "peach"; isDefault: boolean; isVisible: boolean; source?: "google" | "ics" | null; writable?: boolean; syncedAt?: string | null }

// the Segmented look, for multi-select toggles
const track = "flex flex-wrap gap-1 rounded-[22px] bg-sunken p-1"
const pill =
  "tap relative h-9 flex-1 rounded-full px-2 text-sm font-semibold whitespace-nowrap text-ink-muted transition-colors duration-150 aria-pressed:bg-surface aria-pressed:text-ink aria-pressed:shadow-card"
const FREQ_LABELS: [Freq, string][] = [
  ["none", "Does not repeat"],
  ["daily", "Every day"],
  ["weekly", "Every week"],
  ["monthly", "Every month"],
  ["yearly", "Every year"],
]
const longDate = (d: string) => new Date(`${d}T00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" })
const reminderLabel = (m: number) => (m === 0 ? "At start" : m === 1440 ? "1 day" : m === 60 ? "1 hr" : `${m} min`)

const floating = (d: string, t: string) => Date.parse(`${d}T${t}:00Z`)
const fromFloating = (ms: number) => {
  const iso = new Date(ms).toISOString()
  return { date: iso.slice(0, 10), time: iso.slice(11, 16) }
}

/** AG-02/03: one timeline row; opens the event sheet. */
export function EventRow({ ev, calendars }: { ev: EventView; calendars: CalendarOption[] }) {
  const [sheet, setSheet] = useRowSheet(ev.eventId, true)
  const open = !!sheet
  const setOpen = (o: boolean) => setSheet(o || null)
  const dot = ev.tone === "peach" ? "border-peach-ink" : "border-brand-ink"
  return (
    <li className="relative pb-4 last:pb-0 [&:not(:last-child)]:before:absolute [&:not(:last-child)]:before:top-[18px] [&:not(:last-child)]:before:bottom-0.5 [&:not(:last-child)]:before:left-[81px] [&:not(:last-child)]:before:w-0.5 [&:not(:last-child)]:before:rounded-full [&:not(:last-child)]:before:bg-line">
      <div className="relative grid grid-cols-[64px_12px_1fr] gap-x-3">
        <span className="text-[13px] leading-5 font-semibold text-ink-muted tabular-nums">{ev.time}</span>
        {ev.task ? (
          <ScheduleCheck id={ev.task.id} title={ev.task.title} done={ev.task.done} />
        ) : (
          <span
            aria-hidden="true"
            className={cn("mt-1 size-3 rounded-full border-[3px]", dot, ev.isNow && (ev.tone === "peach" ? "bg-peach-ink" : "bg-brand-ink"))}
          />
        )}
        {/* the whole line is the button; a task's checkbox sits above it */}
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="min-w-0 rounded-sm text-left after:absolute after:inset-0"
          aria-label={`${ev.title}, ${ev.time}${ev.isNow ? ", happening now" : ""}`}
        >
          <span className={cn("block truncate text-[15px] leading-5 font-semibold", ev.task?.done && "text-ink-muted line-through")}>{ev.title}</span>
          {ev.meta && <span className="block truncate text-[13px] leading-[18px] text-ink-muted">{ev.meta}</span>}
        </button>
      </div>
      <EventSheet key={String(open)} open={open} onOpenChange={setOpen} initial={ev.form} calendars={calendars} event={ev} />
    </li>
  )
}

/** AG-01. `autoOpen` comes from the FAB's "Add event" (/agenda?new=1). */
export function NewEventButton({ initial, calendars, autoOpen }: { initial: EventForm; calendars: CalendarOption[]; autoOpen: boolean }) {
  const [open, setOpen] = useState(autoOpen)
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  return (
    <>
      <Button variant="primary" onClick={() => setOpen(true)}>
        <PlusIcon /> New event
      </Button>
      <EventSheet
        key={String(open)}
        open={open}
        onOpenChange={(o) => {
          setOpen(o)
          if (!o && params.has("new")) {
            const next = new URLSearchParams(params)
            next.delete("new")
            router.replace(`${pathname}?${next}`)
          }
        }}
        initial={initial}
        calendars={calendars}
      />
    </>
  )
}

export function EventSheet({
  open,
  onOpenChange,
  initial,
  calendars,
  event,
  taskId,
  onSaved,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  initial: EventForm
  calendars: CalendarOption[]
  event?: EventView
  /** AG-16: the new event plans time for this task */
  taskId?: string
  /** Called after each successful save (usage events). */
  onSaved?: () => void
}) {
  // CX-05: the calendar used last on this device
  const lastKey = taskId ? "block-calendar" : "calendar"
  const fresh = () => {
    const last = lastUsed(lastKey)
    return !event && calendars.some((c) => c.id === last && c.writable !== false) ? { ...initial, calendarId: last! } : initial
  }
  const [f, setF] = useState(fresh)
  const [error, setError] = useState<string>()
  const [asking, setAsking] = useState<"save" | "delete" | null>(null)
  const [overlaps, setOverlaps] = useState<string[]>([])
  const [pending, start] = useActionTransition()
  const inGoogle = calendars.find((c) => c.id === event?.form.calendarId)?.source === "google"
  const [mode, setMode] = useState<"view" | "edit">(event ? "view" : "edit") // CX-07
  const set = (patch: Partial<EventForm>) => (setF({ ...f, ...patch }), setError(undefined))
  const dirty = !event && JSON.stringify(f) !== JSON.stringify(fresh())
  // CX-04: a new event that was closed unsaved reopens with its draft (not when it came prefilled)
  const draft = useFormDraft(event || initial.title ? null : "event", open, f, dirty, setF)

  // AG-13: warn about other events at the same time, without blocking the save
  const { startDate, startTime, endDate, endTime, allDay } = f
  useEffect(() => {
    if (!open || mode === "view" || allDay) return
    const t = setTimeout(() => {
      eventOverlaps({ startDate, startTime, endDate, endTime, allDay }, event && { eventId: event.eventId, originalStart: event.originalStart }).then(setOverlaps, () => setOverlaps([]))
    }, 400)
    return () => clearTimeout(t)
  }, [open, mode, startDate, startTime, endDate, endTime, allDay, event])

  /** AG-12: the end follows the picked duration. */
  const setDuration = (minutes: number) => {
    const end = fromFloating(floating(f.startDate, f.startTime) + minutes * 60_000)
    set({ endDate: end.date, endTime: end.time })
  }
  const duration = f.allDay ? null : (floating(f.endDate, f.endTime) - floating(f.startDate, f.startTime)) / 60_000

  // moving the start keeps the duration
  const moveStart = (patch: Partial<Pick<EventForm, "startDate" | "startTime">>) => {
    const next = { ...f, ...patch }
    if (!next.startDate || !next.startTime) return setF(next)
    const length = floating(f.endDate, f.endTime) - floating(f.startDate, f.startTime)
    const end = fromFloating(floating(next.startDate, next.startTime) + (length > 0 ? length : 3_600_000))
    setF({ ...next, endDate: f.allDay ? addDays(next.startDate, daysBetween(f.startDate, f.endDate)) : end.date, endTime: f.allDay ? f.endTime : end.time })
  }

  const run = (fn: () => Promise<{ ok: boolean; error?: string; undo?: string }>, done: string, another = false) =>
    start(async () => {
      const r = await fn()
      setAsking(null)
      if (!r.ok) return setError(r.error)
      rememberLast(lastKey, f.calendarId)
      draft.clear()
      const { undo } = r
      toast.success(done, undo ? { duration: 5000, action: { label: "Undo", onClick: () => undoAction(() => restoreEvent(undo)) } } : undefined)
      onSaved?.()
      // CX-03: same day and calendar for the next one
      if (another) setF({ ...initial, calendarId: f.calendarId, title: "", location: "", description: "" })
      else if (event && done === "Event saved") setMode("view")
      else onOpenChange(false)
    })

  const save = (scope: Scope, another = false) =>
    pending || // held-down Ctrl+Enter would save again
    run(() => (event ? updateEvent(event.eventId, f, scope, event.originalStart) : createEvent(f, undefined, taskId)), event ? "Event saved" : taskId ? "Time blocked" : "Event added", another)
  const remove = (scope: Scope) => event && run(() => deleteEvent(event.eventId, scope, event.originalStart), "Event deleted")

  return (
    <Sheet
      open={open}
      onOpenChange={(o) => {
        if (!o) draft.onClose()
        onOpenChange(o)
      }}
    >
      <SheetContent side="bottom" className={sheetBody}>
        {grabber}
        <SheetTitle className="text-xl leading-7 font-bold text-ink">{event && mode === "view" ? event.title : event ? "Edit event" : taskId ? "Block time" : "New event"}</SheetTitle>
        <SheetDescription className="sr-only">Title, time, repeat and reminders</SheetDescription>
        {event && mode === "view" ? (
          <DetailView
            rows={[
              ["When", event.time],
              ["Date", event.form.startDate === event.form.endDate ? longDate(event.form.startDate) : `${longDate(event.form.startDate)} → ${longDate(event.form.endDate)}`],
              ["Calendar", calendars.find((c) => c.id === event.form.calendarId)?.name],
              [
                "Task",
                event.task && (
                  <Link href={itemHref("task", event.task.id)} className="tap relative hover:underline">
                    {event.task.title}
                  </Link>
                ),
              ],
              ["Where", event.form.location],
              ["Repeats", event.form.freq !== "none" && (event.customRepeat ?? FREQ_LABELS.find(([v]) => v === event.form.freq)?.[1])],
              ["Reminders", !event.synced && event.form.reminders.map((m) => (m === 0 ? "At start" : `${reminderLabel(m)} before`)).join(", ")],
              ["Notes", event.form.description && <span className="font-medium whitespace-pre-wrap">{event.form.description}</span>],
            ]}
            secondary={
              !event.synced && (
                <Button type="button" variant="ghost" onClick={() => setAsking("delete")} disabled={pending}>
                  <Trash2Icon /> Delete
                </Button>
              )
            }
            onEdit={event.synced ? undefined : () => setMode("edit")}
          >
            {event.synced && <SyncedEvent event={event} />}
            <EventNotes event={event} />
            <LinkedItems kind="event" id={event.eventId} />
          </DetailView>
        ) : (
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault()
            if (event?.recurring && event.originalStart) setAsking("save")
            else save("all")
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && !event?.recurring) save("all")
          }}
        >
          <label className="flex flex-col gap-1.5">
            <span className={fieldLabel}>Title</span>
            <Input value={f.title} maxLength={500} autoFocus={!event} onChange={(e) => set({ title: e.target.value })} />
          </label>
          <label className="flex items-center justify-between gap-3">
            <span className={fieldLabel}>All day</span>
            <Switch checked={f.allDay} onCheckedChange={(allDay) => set({ allDay })} />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1.5">
              <span className={fieldLabel}>Starts</span>
              <input type="date" required className={select} value={f.startDate} onChange={(e) => moveStart({ startDate: e.target.value })} />
            </label>
            {!f.allDay && (
              <label className="flex flex-col gap-1.5">
                <span className={fieldLabel}>
                  <span className="sr-only">Start </span>Time
                </span>
                <input type="time" required className={select} value={f.startTime} onChange={(e) => moveStart({ startTime: e.target.value })} />
              </label>
            )}
            <label className="flex flex-col gap-1.5">
              <span className={fieldLabel}>Ends</span>
              <input type="date" required className={select} value={f.endDate} onChange={(e) => set({ endDate: e.target.value })} />
            </label>
            {!f.allDay && (
              <label className="flex flex-col gap-1.5">
                <span className={fieldLabel}>
                  <span className="sr-only">End </span>Time
                </span>
                <input type="time" required className={select} value={f.endTime} onChange={(e) => set({ endTime: e.target.value })} />
              </label>
            )}
          </div>
          {!f.allDay && (
            <div role="group" aria-label="Duration" className={track}>
              {DURATIONS.map(([m, label]) => (
                <button key={m} type="button" aria-pressed={duration === m} className={pill} onClick={() => setDuration(m)}>
                  {label}
                </button>
              ))}
            </div>
          )}
          {overlaps.length > 0 && !f.allDay && (
            <p className={hint} role="status">
              Overlaps with {overlaps.join(", ")}
            </p>
          )}
          <label className="flex flex-col gap-1.5">
            <span className={fieldLabel}>Location or link</span>
            <Input value={f.location} maxLength={500} onChange={(e) => set({ location: e.target.value })} />
          </label>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1.5">
              <span className={fieldLabel}>Calendar</span>
              <select className={select} value={f.calendarId} onChange={(e) => set({ calendarId: e.target.value })}>
                {/* an event stays on its own side: Lifo's calendars or that Google calendar */}
                {calendars.filter((c) => (event ? c.id === event.form.calendarId || (!inGoogle && c.source !== "google") : c.writable !== false)).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1.5">
              <span className={fieldLabel}>Repeat</span>
              <select className={select} value={f.freq} onChange={(e) => set({ freq: e.target.value as FormFreq })}>
                {event?.customRepeat && <option value="custom">{event.customRepeat}</option>}
                {FREQ_LABELS.map(([v, label]) => (
                  <option key={v} value={v}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {f.freq === "custom" && <p className={hint}>This event keeps its own repeat. Pick another option under Repeat to replace it.</p>}
          {f.freq === "weekly" && (
            <div className="flex flex-col gap-1.5">
              <span className={fieldLabel}>On</span>
              <WeekdayPicker value={f.days} onChange={(days) => set({ days })} />
            </div>
          )}
          {f.freq !== "none" && (
            <label className="flex flex-col gap-1.5">
              <span className={fieldLabel}>Repeat until</span>
              <input type="date" className={select} value={f.until} min={f.startDate} onChange={(e) => set({ until: e.target.value })} />
              <span className={hint}>{f.until ? "" : "Leave empty to repeat forever."}</span>
            </label>
          )}
          <div className="flex flex-col gap-1.5">
            <span className={fieldLabel}>Reminders</span>
            <ReminderPicker value={f.reminders} onChange={(reminders) => set({ reminders })} />
          </div>
          <label className="flex flex-col gap-1.5">
            <span className={fieldLabel}>Notes</span>
            <textarea
              value={f.description}
              maxLength={10_000}
              rows={3}
              onChange={(e) => set({ description: e.target.value })}
              className="w-full rounded-sm border border-line-strong bg-surface px-4 py-2.5 text-[15px] text-ink focus:border-ring focus:outline-2 focus:outline-offset-1 focus:outline-ring"
            />
          </label>
          <p role="alert" className="min-h-4 text-xs text-negative">
            {error}
          </p>
          <div className={formFooter}>
            {event ? (
              <Button type="button" variant="ghost" onClick={() => (setF(fresh()), setError(undefined), setMode("view"))} disabled={pending}>
                Cancel
              </Button>
            ) : !taskId && (
              <Button type="button" variant="ghost" onClick={() => save("all", true)} disabled={pending || !f.title.trim()}>
                Save & add another
              </Button>
            )}
            <Button type="submit" variant="primary" className="ml-auto" disabled={pending || !f.title.trim()}>
              Save
            </Button>
          </div>
        </form>
        )}
        <ScopeDialog
          open={!!asking}
          onOpenChange={(o) => !o && setAsking(null)}
          pending={pending}
          kind={asking ?? "save"}
          recurring={!!event?.recurring && !!event.originalStart}
          onPick={(scope) => (asking === "delete" ? remove(scope) : save(scope))}
        />
      </SheetContent>
    </Sheet>
  )
}

function ReminderPicker({ value, onChange, disabled }: { value: number[]; onChange: (minutes: number[]) => void; disabled?: boolean }) {
  return (
    <div role="group" aria-label="Reminders" className={track}>
      {REMINDER_MINUTES.map((m) => (
        <button
          key={m}
          type="button"
          disabled={disabled}
          aria-pressed={value.includes(m)}
          aria-label={m === 0 ? "At start" : `${reminderLabel(m)} before`}
          className={pill}
          onClick={() => onChange(value.includes(m) ? value.filter((x) => x !== m) : [...value, m])}
        >
          {reminderLabel(m)}
        </button>
      ))}
    </div>
  )
}

/** AGD-03: what a sync leaves alone (reminders, notes, links) stays open; the rest is read-only. */
function SyncedEvent({ event }: { event: EventView }) {
  const [pending, start] = useActionTransition()
  return (
    <>
      <p className={hint}>This event comes from Google Calendar, so you can only change or delete it there. Reminders, notes and links you add here are kept.</p>
      {event.googleLink && (
        <a href={event.googleLink} target="_blank" rel="noreferrer" className={cn(buttonVariants({ variant: "soft" }), "self-start")}>
          <ExternalLinkIcon /> Open in Google Calendar
        </a>
      )}
      <div className="flex flex-col gap-1.5">
        <span className={fieldLabel}>Reminders</span>
        <ReminderPicker
          value={event.form.reminders}
          disabled={pending}
          onChange={(minutes) =>
            start(async () => {
              const r = await setEventReminders(event.eventId, minutes)
              if (!r.ok) toast.error(r.error)
            })
          }
        />
      </div>
    </>
  )
}

/** AG-06: "Only this one", "This and following" or "All events"; a plain confirmation for one-off deletes. */
function ScopeDialog({
  open,
  onOpenChange,
  pending,
  kind,
  recurring,
  onPick,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  pending: boolean
  kind: "save" | "delete"
  recurring: boolean
  onPick: (scope: Scope) => void
}) {
  const del = kind === "delete"
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogTitle className="text-xl leading-7 font-bold">
          {recurring ? (del ? "Delete recurring event" : "Save recurring event") : "Delete event?"}
        </DialogTitle>
        <DialogDescription className="text-sm text-ink-muted">
          {recurring
            ? del
              ? "Delete only this one, this one and every one after it, or the whole series. Undo is offered for a few seconds after."
              : "Only this one changes its title, place and time; the repeat, calendar, notes and reminders stay with the series. All events changes the past ones too."
            : "Undo is offered for a few seconds after."}
        </DialogDescription>
        <div className="flex flex-col gap-2">
          {recurring ? (
            <>
              <Button variant={del ? "default" : "primary"} disabled={pending} onClick={() => onPick("this")}>
                Only this one
              </Button>
              <Button variant={del ? "destructive" : "default"} disabled={pending} onClick={() => onPick("following")}>
                This and following
              </Button>
              <Button variant={del ? "destructive" : "default"} disabled={pending} onClick={() => onPick("all")}>
                All events
              </Button>
            </>
          ) : (
            <Button variant="destructive" disabled={pending} onClick={() => onPick("all")}>
              Delete
            </Button>
          )}
          <Button variant="ghost" disabled={pending} onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

/** AG-04: calendars with show/hide, add, rename, delete. */
export function CalendarList({ calendars }: { calendars: CalendarOption[] }) {
  const [editing, setEditing] = useState<CalendarOption | "new" | null>(null)
  const [deleting, setDeleting] = useState<CalendarOption | null>(null)
  const [importing, setImporting] = useState(false)
  const [pending, start] = useActionTransition()
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, done?: string, after?: () => void) =>
    start(async () => {
      const r = await fn()
      if (!r.ok) return void toast.error(r.error ?? "Something went wrong")
      after?.()
      if (done) toast.success(done)
    })
  return (
    <section aria-labelledby="calendars-title" className="flex flex-col gap-2 rounded-lg bg-surface p-5 shadow-card">
      <div className="flex items-center justify-between">
        <h2 id="calendars-title" className="text-base leading-6 font-bold">
          Calendars
        </h2>
        <div className="flex">
          <Button variant="ghost" size="icon" aria-label="Import from Google Calendar" onClick={() => setImporting(true)}>
            <DownloadIcon />
          </Button>
          <Button variant="ghost" size="icon" aria-label="New calendar" onClick={() => setEditing("new")}>
            <PlusIcon />
          </Button>
        </div>
      </div>
      <ul className="flex flex-col gap-1">
        {calendars.map((c) => (
          <li key={c.id} className="flex h-11 items-center gap-3">
            <span aria-hidden="true" className={cn("size-3 flex-none rounded-full", c.tone === "peach" ? "bg-peach-ink" : "bg-brand-ink")} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold">{c.name}</span>
              {c.source && <span className="block truncate text-xs text-ink-muted">Google Calendar{c.source === "ics" || !c.writable ? ", view only" : ""} · {c.syncedAt ? `synced ${new Date(c.syncedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}` : "not synced yet"}</span>}
            </span>
            <Switch
              aria-label={`Show ${c.name}`}
              checked={c.isVisible}
              disabled={pending}
              onCheckedChange={(v) => run(() => setCalendarVisible(c.id, v))}
            />
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button variant="ghost" size="icon" aria-label={`${c.name} options`} />}>
                <MoreHorizontalIcon />
              </DropdownMenuTrigger>
              <DropdownMenuContent className="w-44">
                <DropdownMenuItem onClick={() => setEditing(c)}>Edit</DropdownMenuItem>
                {c.source && (
                  <>
                    <DropdownMenuItem onClick={() => run(() => syncCalendarNow(c.id), "Calendar synced")}>Sync now</DropdownMenuItem>
                    <DropdownMenuItem onClick={() => run(() => stopCalendarSync(c.id), "Sync stopped; the events stay")}>Stop syncing</DropdownMenuItem>
                  </>
                )}
                {!c.isDefault && <DropdownMenuItem onClick={() => setDeleting(c)}>Delete</DropdownMenuItem>}
              </DropdownMenuContent>
            </DropdownMenu>
          </li>
        ))}
      </ul>
      <CalendarDialog
        key={editing === "new" ? "new" : (editing?.id ?? "closed")}
        calendar={editing}
        onOpenChange={(o) => !o && setEditing(null)}
      />
      {importing && <ImportDialog onClose={() => setImporting(false)} />}
      <Dialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <DialogContent>
          <DialogTitle className="text-xl leading-7 font-bold">Delete {deleting?.name}?</DialogTitle>
          <DialogDescription className="text-sm text-ink-muted">{deleting?.source === "google" ? "It is removed from Lifo with everything you linked to its events. Google Calendar keeps it." : "Every event in this calendar is deleted too. This can't be undone."}</DialogDescription>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setDeleting(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={pending}
              onClick={() => deleting && run(() => deleteCalendar(deleting.id), "Calendar deleted", () => setDeleting(null))}
            >
              Delete
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  )
}

/** AG-11: Google Calendar → Settings → the calendar → "Secret address in iCal format". */
function ImportDialog({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState("Google Calendar")
  const [url, setUrl] = useState("")
  const [error, setError] = useState<string>()
  const [pending, start] = useActionTransition()
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogTitle className="text-xl leading-7 font-bold">Import from Google Calendar</DialogTitle>
        <DialogDescription className="text-sm text-ink-muted">
          To change events from Lifo too, <Link href="/settings#google" className="font-semibold text-ink underline">connect your account in Settings</Link>. To only see them: in Google Calendar on a computer, open Settings → your calendar → Integrate calendar, and copy the <b>secret address in iCal format</b>. Events come into
          Lifo and update every day; changes in Lifo don&apos;t go back to Google.
        </DialogDescription>
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault()
            start(async () => {
              const r = await importIcsCalendar({ name, url })
              if (!r.ok) return setError(r.error)
              toast.success(`${r.count} events imported`)
              onClose()
            })
          }}
        >
          <label className="flex flex-col gap-1.5">
            <span className={fieldLabel}>Name</span>
            <Input value={name} maxLength={50} onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className={fieldLabel}>Secret iCal address</span>
            <Input
              value={url}
              type="url"
              autoComplete="off"
              placeholder="https://calendar.google.com/calendar/ical/…/basic.ics"
              onChange={(e) => (setUrl(e.target.value), setError(undefined))}
              aria-invalid={!!error}
            />
          </label>
          <p role="alert" className="min-h-4 text-xs text-negative">
            {error}
          </p>
          <Button type="submit" variant="primary" className="self-end" disabled={pending || !url.trim() || !name.trim()}>
            {pending ? "Importing…" : "Import"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function CalendarDialog({ calendar, onOpenChange }: { calendar: CalendarOption | "new" | null; onOpenChange: (o: boolean) => void }) {
  const existing = calendar && calendar !== "new" ? calendar : null
  const [name, setName] = useState(existing?.name ?? "")
  const [tone, setTone] = useState<"brand" | "peach">(existing?.tone ?? "brand")
  const [error, setError] = useState<string>()
  const [pending, start] = useActionTransition()
  return (
    <Dialog open={!!calendar} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogTitle className="text-xl leading-7 font-bold">{existing ? "Edit calendar" : "New calendar"}</DialogTitle>
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault()
            start(async () => {
              const r = await saveCalendar(existing?.id ?? null, { name, tone })
              if (!r.ok) return setError(r.error)
              onOpenChange(false)
            })
          }}
        >
          <Input aria-label="Calendar name" value={name} maxLength={50} autoFocus onChange={(e) => setName(e.target.value)} aria-invalid={!!error} />
          <Segmented label="Color" full value={tone} onChange={setTone} options={[["brand", "Teal"], ["peach", "Peach"]]} />
          <p role="alert" className="min-h-4 text-xs text-negative">
            {error}
          </p>
          <Button type="submit" variant="primary" className="self-end" disabled={pending || !name.trim()}>
            {existing ? "Save" : "Create"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** AG-09: meeting notes linked to this event, and a button to write one. */
function EventNotes({ event }: { event: EventView }) {
  const router = useRouter()
  const [pending, start] = useActionTransition()
  return (
    <div className="flex flex-col gap-1.5">
      <span className={fieldLabel}>Meeting notes</span>
      {event.notes.length > 0 && (
        <ul className="flex flex-col gap-1" aria-label="Linked notes">
          {event.notes.map((n) => (
            <li key={n.id}>
              <Link href={`/notes/${n.id}`} className="flex min-h-11 items-center rounded-sm text-sm font-semibold text-brand-ink hover:underline">
                <span className="truncate">{n.title}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Button
        type="button"
        variant="soft"
        className="self-start"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await createEventNote(event.eventId, event.noteTitle)
            if (!r.ok || !r.id) return void toast.error(r.ok ? "Something went wrong" : r.error)
            router.push(`/notes/${r.id}`)
          })
        }
      >
        <NotebookPenIcon /> Write note
      </Button>
      <Button
        type="button"
        variant="ghost"
        className="self-start"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await createEventTask(event.eventId, event.form.startDate)
            if (!r.ok) return void toast.error(r.error)
            toast.success("Prep task added to Inbox", { action: { label: "Open Todo", onClick: () => router.push("/todo?view=upcoming") } })
          })
        }
      >
        <ListTodoIcon /> Add prep task
      </Button>
    </div>
  )
}
