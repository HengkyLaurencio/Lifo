"use client"

import { BellIcon, CalendarIcon, ChevronDownIcon, ClockIcon, FlagIcon, FolderIcon, PlusIcon, RepeatIcon, TagIcon, TimerIcon, XIcon } from "lucide-react"
import { useMemo, useRef, useState } from "react"
import { toast } from "sonner"
import { useActionTransition } from "@/components/use-action-transition"
import { fieldError, hint } from "@/components/form"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { addDays, formatDue, formatDuration, formatTime, weekday } from "@/lib/dates"
import { OFFLINE_SAVED, orQueue } from "@/lib/offline"
import { DURATIONS } from "@/lib/repeat"
import { parseQuickAdd, type Token, type TokenKind, withoutToken } from "@/lib/quick-add"
import { buildTaskRule, type RepeatFields, repeatLabel } from "@/lib/todo"
import { createTask } from "./actions"

type ListOption = { id: string; name: string; isInbox: boolean; archived: boolean }
export type ComposerOptions = { lists: ListOption[]; labels: string[]; today: string }

const PRIORITIES = ["None", "Low", "Medium", "Important"]
const REMINDERS: [number | null, string][] = [
  [null, "No reminder"],
  [0, "At due time"],
  [5, "5 minutes before"],
  [15, "15 minutes before"],
  [30, "30 minutes before"],
  [60, "1 hour before"],
  [1440, "1 day before"],
]
const REPEATS: [RepeatFields["repeat"], string][] = [
  ["none", "Does not repeat"],
  ["daily", "Daily"],
  ["weekly", "Weekly"],
  ["monthly", "Monthly"],
]
const chip =
  "tap relative inline-flex h-9 max-w-full items-center gap-1.5 rounded-full bg-sunken px-3 text-sm font-semibold whitespace-nowrap text-ink-muted transition-colors duration-150 hover:text-ink data-[set=true]:bg-brand-soft data-[set=true]:text-brand-ink"

// A chip's value: undefined = follow the text, null = cleared
type Overrides = {
  dueDate?: string | null
  dueTime?: string | null
  priority?: number
  listId?: string | null
  labels?: string[]
  reminderMinutes?: number | null
  estimateMinutes?: number | null
  repeat?: RepeatFields | null
}

/**
 * TD-01, TD-15…19: one line of text whose dates, times, #list, @labels, !priority and "every …" are highlighted as you type,
 * plus a row of chips that set the same things without any syntax. Enter saves and keeps the form open for the next task.
 */
export function TaskComposer({
  options: { lists, labels: allLabels, today },
  listId,
  defaultDay,
  onAdded,
  autoFocus,
  keepOpen = true,
  initialText = "",
}: {
  options: ComposerOptions
  listId: string | null
  defaultDay: "today" | "tomorrow" | null
  onAdded?: (queued: boolean) => void
  autoFocus?: boolean
  keepOpen?: boolean
  initialText?: string
}) {
  const [text, setText] = useState(initialText)
  const [o, setO] = useState<Overrides>({})
  const [more, setMore] = useState(false)
  const [notes, setNotes] = useState("")
  const [subtasks, setSubtasks] = useState<string[]>([])
  const [subtask, setSubtask] = useState("")
  const [error, setError] = useState<{ message: string; field?: string }>()
  const [pending, start] = useActionTransition()
  const input = useRef<HTMLInputElement>(null)
  const mirror = useRef<HTMLDivElement>(null)
  const dateInput = useRef<HTMLInputElement>(null)
  const timeInput = useRef<HTMLInputElement>(null)

  const p = useMemo(() => parseQuickAdd(text, today), [text, today])
  const active = lists.filter((l) => !l.archived)
  const listByName = (n: string | null) => (n ? active.find((l) => l.name.toLowerCase() === n.toLowerCase()) : undefined)
  const parsedList = listByName(p.listName)
  const fallbackDate = defaultDay === "today" ? today : defaultDay === "tomorrow" ? addDays(today, 1) : null

  // the task as it will be saved: chips win over the text, the text wins over the form's defaults
  const dueDate = o.dueDate !== undefined ? o.dueDate : (p.dueDate ?? fallbackDate)
  const dueTime = dueDate ? (o.dueTime !== undefined ? o.dueTime : p.dueTime) : null
  const priority = o.priority ?? p.priority ?? 0
  const list = o.listId !== undefined ? o.listId : (parsedList?.id ?? listId)
  // "#thesis" that is not a list is a label (TD-09)
  const labels = o.labels ?? [...new Set([...(p.listName && !parsedList ? [p.listName] : []), ...p.labels])]
  const repeat = o.repeat !== undefined ? o.repeat : p.repeat
  const reminderMinutes = dueTime ? (o.reminderMinutes ?? null) : null
  const listName = active.find((l) => l.id === list)?.name ?? "Inbox"

  /** A chip took over a field: drop that part from the text so the text and the chips agree. */
  const override = (patch: Overrides, ...kinds: TokenKind[]) => {
    let t = text
    for (const tok of [...p.tokens].reverse()) if (kinds.includes(tok.kind)) t = withoutToken(t, tok)
    setText(t)
    setO((cur) => ({ ...cur, ...patch }))
    setError(undefined)
  }
  const removeToken = (tok: Token) => {
    setText(withoutToken(text, tok))
    if (tok.kind === "date") setO((c) => ({ ...c, dueDate: null }))
  }

  const reset = () => {
    setText("")
    setO({})
    setNotes("")
    setSubtasks([])
    setSubtask("")
    setMore(false)
    setError(undefined)
  }

  const save = () =>
    pending || // held-down Ctrl+Enter would save again
    start(async () => {
      const title = p.title
      if (!title) return setError({ message: "Add a title", field: "title" })
      const rule = repeat && repeat.repeat !== "none" && dueDate ? buildTaskRule(repeat, dueDate) : null
      const data = {
        title,
        notes: notes.trim() || null,
        dueDate,
        dueTime,
        priority,
        listId: list,
        labels,
        reminderMinutes,
        estimateMinutes: o.estimateMinutes ?? null,
        recurrenceRule: rule,
        subtasks: [...subtasks, ...(subtask.trim() ? [subtask.trim()] : [])],
      }
      const r = await orQueue({ kind: "task-full", input: data }, (id) => createTask(data, id))
      if (!r.ok) return setError({ message: r.error, field: "field" in r ? (r.field as string | undefined) : undefined })
      reset()
      if (r.queued) toast(OFFLINE_SAVED)
      onAdded?.(!!r.queued)
      if (keepOpen) input.current?.focus()
    })

  const dateLabel = dueDate ? formatDue(dueDate, null, today) : "Date"
  const repeatText = repeat && repeat.repeat !== "none" && dueDate ? repeatLabel(buildTaskRule(repeat, dueDate), dueDate) : null

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
    >
      <div className="flex flex-col gap-1">
        <div className="relative rounded-sm bg-surface">
          {/* highlight layer under the transparent input: recognized parts get a tinted background */}
          <div
            ref={mirror}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 flex items-center overflow-hidden border border-transparent px-4 text-[15px] whitespace-pre text-transparent"
          >
            <span>
              {segments(text, p.tokens).map((s, i) =>
                s.token ? (
                  <mark key={i} className="rounded-[4px] bg-brand-soft text-transparent">
                    {s.text}
                  </mark>
                ) : (
                  <span key={i}>{s.text}</span>
                ),
              )}
            </span>
          </div>
          <Input
            ref={input}
            aria-label="New task"
            enterKeyHint="done"
            placeholder="Add a task, e.g. Revise chapter 3 tomorrow 2pm"
            value={text}
            maxLength={600}
            autoFocus={autoFocus}
            onChange={(e) => {
              setText(e.target.value)
              setError(undefined)
            }}
            onScroll={(e) => mirror.current?.scrollTo({ left: e.currentTarget.scrollLeft })}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) save()
            }}
            className="relative bg-transparent"
            aria-invalid={error?.field === "title" || error?.field === undefined ? !!error : undefined}
            aria-describedby="composer-error"
          />
        </div>
        <p id="composer-error" role={error ? "alert" : undefined} className={error ? fieldError : hint}>
          {error?.message ?? "Type a date, time, #list, @label, !3 or “every monday”, or use the chips."}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2" aria-label="Task details">
        <DropdownMenu>
          <DropdownMenuTrigger className={chip} data-set={!!dueDate}>
            <CalendarIcon className="size-4" aria-hidden="true" />
            {dateLabel}
            <ChevronDownIcon className="size-3.5" aria-hidden="true" />
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-48">
            <DropdownMenuItem onClick={() => override({ dueDate: today }, "date")}>Today</DropdownMenuItem>
            <DropdownMenuItem onClick={() => override({ dueDate: addDays(today, 1) }, "date")}>Tomorrow</DropdownMenuItem>
            <DropdownMenuItem onClick={() => override({ dueDate: addDays(today, 7 - ((weekday(today) + 6) % 7)) }, "date")}>
              Next week
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => openPicker(dateInput.current)}>Pick a date…</DropdownMenuItem>
            <DropdownMenuItem onClick={() => override({ dueDate: null, dueTime: null, repeat: null }, "date", "time", "repeat")}>
              No date
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <input
          ref={dateInput}
          type="date"
          tabIndex={-1}
          aria-label="Due date"
          className="sr-only"
          value={dueDate ?? ""}
          onChange={(e) => override({ dueDate: e.target.value || null }, "date")}
        />

        {dueDate && (
          <>
            <button type="button" className={chip} data-set={!!dueTime} onClick={() => openPicker(timeInput.current)}>
              <ClockIcon className="size-4" aria-hidden="true" />
              {dueTime ? formatTime(dueTime) : "Time"}
            </button>
            <input
              ref={timeInput}
              type="time"
              tabIndex={-1}
              aria-label="Due time"
              className="sr-only"
              value={dueTime ?? ""}
              onChange={(e) => override({ dueTime: e.target.value || null }, "time")}
            />
            {dueTime && (
              <button type="button" className={chip} aria-label="Remove time" onClick={() => override({ dueTime: null, reminderMinutes: null }, "time")}>
                <XIcon className="size-4" aria-hidden="true" />
              </button>
            )}
          </>
        )}

        <DropdownMenu>
          <DropdownMenuTrigger className={chip} data-set={!!o.estimateMinutes}>
            <TimerIcon className="size-4" aria-hidden="true" />
            {o.estimateMinutes ? formatDuration(o.estimateMinutes * 60_000) : "Duration"}
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-40">
            {([[null, "No duration"], ...DURATIONS] as const).map(([m, name]) => (
              <DropdownMenuItem key={name} onClick={() => override({ estimateMinutes: m })}>
                {name}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>

        <DropdownMenu>
          <DropdownMenuTrigger className={chip} data-set={priority > 0}>
            <FlagIcon className="size-4" aria-hidden="true" />
            {priority > 0 ? PRIORITIES[priority] : "Priority"}
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-40">
            {PRIORITIES.map((name, i) => (
              <DropdownMenuItem key={name} onClick={() => override({ priority: i }, "priority")}>
                {name}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>

        <DropdownMenu>
          <DropdownMenuTrigger className={chip} data-set={!!list && listName !== "Inbox"}>
            <FolderIcon className="size-4" aria-hidden="true" />
            {listName}
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-48">
            {active.map((l) => (
              <DropdownMenuItem key={l.id} onClick={() => override({ listId: l.isInbox ? null : l.id }, "list")}>
                {l.name}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>

        <DropdownMenu>
          <DropdownMenuTrigger className={chip} data-set={labels.length > 0}>
            <TagIcon className="size-4" aria-hidden="true" />
            {labels.length ? labels.map((l) => `#${l}`).join(" ") : "Labels"}
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-48">
            {allLabels.length === 0 && <p className="px-2 py-1.5 text-sm text-ink-muted">Type @label to add one</p>}
            {allLabels.map((name) => (
              <DropdownMenuCheckboxItem
                key={name}
                checked={labels.some((l) => l.toLowerCase() === name.toLowerCase())}
                onCheckedChange={(on) =>
                  override({ labels: on ? [...labels, name] : labels.filter((l) => l.toLowerCase() !== name.toLowerCase()) }, "label")
                }
              >
                {name}
              </DropdownMenuCheckboxItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>

        {dueTime && (
          <DropdownMenu>
            <DropdownMenuTrigger className={chip} data-set={reminderMinutes != null}>
              <BellIcon className="size-4" aria-hidden="true" />
              {REMINDERS.find(([m]) => m === reminderMinutes)?.[1] ?? "Reminder"}
            </DropdownMenuTrigger>
            <DropdownMenuContent className="w-48">
              {REMINDERS.map(([m, name]) => (
                <DropdownMenuItem key={name} onClick={() => override({ reminderMinutes: m })}>
                  {name}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}

        <DropdownMenu>
          <DropdownMenuTrigger className={chip} data-set={!!repeatText}>
            <RepeatIcon className="size-4" aria-hidden="true" />
            {repeatText ?? "Repeat"}
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-44">
            {REPEATS.map(([r, name]) => (
              <DropdownMenuItem
                key={r}
                onClick={() =>
                  override({ repeat: r === "none" ? null : { repeat: r, days: [], interval: 1 }, dueDate: dueDate ?? today }, "repeat")
                }
              >
                {name}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {p.tokens.length > 0 && (
        <ul className="flex flex-wrap gap-1.5" aria-label="Recognized in the text">
          {p.tokens.map((t) => (
            <li key={`${t.start}-${t.text}`}>
              <button
                type="button"
                onClick={() => removeToken(t)}
                className="tap relative inline-flex h-7 items-center gap-1 rounded-full bg-brand-soft px-2.5 text-xs font-semibold text-brand-ink"
                aria-label={`Remove “${t.text}”`}
              >
                {t.text}
                <XIcon className="size-3" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {more && (
        <div className="flex flex-col gap-3">
          <textarea
            aria-label="Notes"
            placeholder="Notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={3}
            className="w-full rounded-sm border border-line-strong bg-surface px-4 py-2.5 text-[15px] text-ink placeholder:text-ink-muted focus:border-ring focus:outline-2 focus:outline-offset-1 focus:outline-ring"
          />
          {subtasks.length > 0 && (
            <ul className="flex flex-col gap-1" aria-label="Subtasks">
              {subtasks.map((s, i) => (
                <li key={i} className="flex items-center gap-2 text-sm text-ink">
                  <span className="size-4 flex-none rounded-full border border-line-strong" aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate">{s}</span>
                  <Button type="button" variant="ghost" size="icon" aria-label={`Remove ${s}`} onClick={() => setSubtasks(subtasks.filter((_, j) => j !== i))}>
                    <XIcon />
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <Input
            aria-label="Add a subtask"
            placeholder="Add a subtask, then press Enter"
            value={subtask}
            maxLength={500}
            onChange={(e) => setSubtask(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return
              e.preventDefault()
              if (subtask.trim()) setSubtasks([...subtasks, subtask.trim()])
              setSubtask("")
            }}
          />
        </div>
      )}

      <div className="flex items-center justify-end gap-2">
        <Button type="button" variant="ghost" onClick={() => setMore(!more)} aria-expanded={more}>
          {more ? "Less" : "More"}
        </Button>
        <Button type="submit" variant="primary" disabled={pending || !p.title}>
          <PlusIcon /> Add task
        </Button>
      </div>
    </form>
  )
}

/** Native date/time picker; browsers without showPicker() get focus instead. */
function openPicker(el: HTMLInputElement | null) {
  if (!el) return
  try {
    el.showPicker()
  } catch {
    el.focus()
  }
}

/** The text cut into plain and recognized pieces, for the highlight layer. */
function segments(text: string, tokens: Token[]) {
  const out: { text: string; token: boolean }[] = []
  let at = 0
  for (const t of tokens) {
    if (t.start > at) out.push({ text: text.slice(at, t.start), token: false })
    out.push({ text: text.slice(t.start, t.end), token: true })
    at = t.end
  }
  out.push({ text: text.slice(at) + " ", token: false })
  return out
}
