"use client"

import { CheckIcon, GripVerticalIcon, MoreHorizontalIcon, PlusIcon, Trash2Icon, XIcon } from "lucide-react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useOptimistic, useRef, useState, useTransition } from "react"
import { toast } from "sonner"
import { Segmented } from "@/components/segmented"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet"
import { WeekdayPicker } from "@/components/weekday-picker"
import { formatDue, isOverdue } from "@/lib/dates"
import { OFFLINE_SAVED, orQueue } from "@/lib/offline"
import { buildTaskRule, moveItem, parseTaskRule, type Repeat, repeatLabel } from "@/lib/todo"
import { cn } from "@/lib/utils"
import {
  addSubtask,
  createList,
  moveList,
  moveToTomorrow,
  quickAddTask,
  reorderTasks,
  renameList,
  setListArchived,
  setTaskDeleted,
  setTaskDone,
  updateTask,
} from "./actions"

export type TaskView = {
  id: string
  title: string
  notes: string | null
  dueDate: string | null
  dueTime: string | null
  priority: number
  status: "open" | "done"
  listId: string
  listName: string
  reminderMinutes: number | null
  recurrenceRule: string | null
  labels: string[]
  subtasks: { id: string; title: string; done: boolean }[]
}
type ListOption = { id: string; name: string; isInbox: boolean; archived: boolean }

const fieldLabel = "text-[13px] leading-[18px] font-semibold"
const hint = "text-xs leading-4 text-ink-muted"
const select =
  "h-11 w-full rounded-sm border border-line-strong bg-surface px-4 text-[15px] text-ink focus:border-ring focus:outline-2 focus:outline-offset-1 focus:outline-ring disabled:cursor-not-allowed disabled:opacity-45"
const PRIORITIES = [
  [0, "None"],
  [1, "Low"],
  [2, "Medium"],
  [3, "Important"],
] as const
const REMINDERS = [
  ["", "No reminder"],
  ["0", "At due time"],
  ["5", "5 minutes before"],
  ["15", "15 minutes before"],
  ["30", "30 minutes before"],
  ["60", "1 hour before"],
  ["1440", "1 day before"],
] as const
const REPEAT_OPTIONS: [Repeat, string][] = [
  ["none", "Does not repeat"],
  ["daily", "Daily"],
  ["weekly", "Weekly"],
  ["monthly", "Monthly"],
  ["days", "Every x days"],
]

/** TD-01: one line; the text may carry a date, time, #list and !priority. */
export function QuickAddTask({
  listId,
  defaultDay,
  onAdded,
  autoFocus,
}: {
  listId: string | null
  defaultDay: "today" | null
  onAdded?: (queued: boolean) => void
  autoFocus?: boolean
}) {
  const [text, setText] = useState("")
  const [day, setDay] = useState<"none" | "today" | "tomorrow">(defaultDay ?? "none")
  const [error, setError] = useState<string>()
  const [pending, start] = useTransition()
  return (
    <form
      className="flex flex-col gap-2 rounded-lg bg-surface p-4 shadow-card"
      onSubmit={(e) => {
        e.preventDefault()
        start(async () => {
          const d = day === "none" ? null : day
          const r = await orQueue({ kind: "task", text, listId, day: d }, (id, at) => quickAddTask(text, listId, d, { id, at }))
          if (!r.ok) return setError(r.error)
          setText("")
          setError(undefined)
          if (r.queued) toast(OFFLINE_SAVED)
          onAdded?.(!!r.queued)
        })
      }}
    >
      <div className="flex gap-2">
        <Input
          aria-label="New task"
          placeholder="Add a task, e.g. Revise chapter 3 tomorrow 2pm"
          value={text}
          maxLength={600}
          autoFocus={autoFocus}
          onChange={(e) => setText(e.target.value)}
          aria-invalid={!!error}
          aria-describedby="quick-add-hint"
        />
        <Button type="submit" variant="primary" disabled={pending || !text.trim()}>
          <PlusIcon /> Add
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Segmented
          label="Due"
          value={day}
          onChange={setDay}
          options={[
            ["none", "No date"],
            ["today", "Today"],
            ["tomorrow", "Tomorrow"],
          ]}
        />
        <p id="quick-add-hint" role={error ? "alert" : undefined} className={error ? "text-xs text-negative" : hint}>
          {error ?? "Type a date or time, #list, or !3 for Important."}
        </p>
      </div>
    </form>
  )
}

/** TaskItem (design-system/components/TaskItem) + detail sheet. */
export function TaskRow({
  task,
  today,
  now,
  showList,
  lists,
  labels,
  handle,
  dragging,
}: {
  task: TaskView
  today: string
  now: string
  showList: boolean
  lists: ListOption[]
  labels: string[]
  /** TD-13: drag handle, in a list's manual order */
  handle?: React.ReactNode
  dragging?: boolean
}) {
  const [done, setDone] = useOptimistic(task.status === "done")
  const [, start] = useTransition()
  const [open, setOpen] = useState(false)
  const late = !done && isOverdue(task.dueDate, task.dueTime, today, now)
  const meta = [
    task.dueDate && (late ? "Overdue · " : "") + formatDue(task.dueDate, task.dueTime, today),
    showList && task.listName,
    repeatLabel(task.recurrenceRule, task.dueDate),
    task.subtasks.length > 0 && `${task.subtasks.filter((t) => t.done).length}/${task.subtasks.length}`,
    ...task.labels.map((l) => `#${l}`),
  ]
    .filter(Boolean)
    .join(" · ")

  const toggle = () =>
    start(async () => {
      setDone(!done)
      const r = await setTaskDone(task.id, !done)
      if (!r.ok) return void toast.error(r.error)
      if (!done)
        toast("Task marked done", {
          duration: 5000,
          action: { label: "Undo", onClick: () => void setTaskDone(task.id, false) },
        })
    })

  return (
    <li
      data-sort-id={handle ? task.id : undefined}
      className={cn("flex items-center gap-3 rounded-md bg-surface px-4 py-3 shadow-card", dragging && "relative z-10 shadow-fab")}
    >
      {handle}
      <button
        type="button"
        role="checkbox"
        aria-checked={done}
        aria-label={`Done: ${task.title}`}
        onClick={toggle}
        className="relative grid size-6 flex-none place-items-center rounded-full border-2 border-line-strong text-transparent transition-colors duration-150 after:absolute after:-inset-2 aria-checked:border-action aria-checked:bg-action aria-checked:text-on-action"
      >
        <CheckIcon className="size-3.5" strokeWidth={2.5} />
      </button>
      <button type="button" onClick={() => setOpen(true)} className="min-w-0 flex-1 text-left">
        <span className={cn("block truncate text-[15px] leading-[22px] font-semibold", done && "text-ink-muted line-through")}>
          {task.title}
        </span>
        {meta && (
          <span className={cn("block truncate text-[13px] leading-[18px] font-medium text-ink-muted", late && "text-negative")}>
            {meta}
          </span>
        )}
      </button>
      {task.priority === 3 && !done && (
        <span className="inline-flex h-7 flex-none items-center rounded-full bg-peach-soft px-3 text-xs font-semibold text-peach-ink">
          Important
        </span>
      )}
      <TaskSheet key={String(open)} task={task} lists={lists} labels={labels} open={open} onOpenChange={setOpen} />
    </li>
  )
}

function TaskSheet({
  task,
  lists,
  labels,
  open,
  onOpenChange,
}: {
  task: TaskView
  lists: ListOption[]
  labels: string[]
  open: boolean
  onOpenChange: (o: boolean) => void
}) {
  const [f, setF] = useState({
    title: task.title,
    notes: task.notes ?? "",
    dueDate: task.dueDate ?? "",
    dueTime: task.dueTime?.slice(0, 5) ?? "",
    priority: task.priority,
    listId: task.listId,
    reminder: task.reminderMinutes == null ? "" : String(task.reminderMinutes),
    ...parseTaskRule(task.recurrenceRule, task.dueDate),
    labels: task.labels,
  })
  const [error, setError] = useState<string>()
  const [pending, start] = useTransition()
  const set = (patch: Partial<typeof f>) => setF({ ...f, ...patch })
  const hasTime = !!f.dueDate && !!f.dueTime

  const save = () =>
    start(async () => {
      const r = await updateTask(task.id, {
        title: f.title,
        notes: f.notes || null,
        dueDate: f.dueDate || null,
        dueTime: f.dueDate && f.dueTime ? f.dueTime : null,
        priority: f.priority,
        listId: f.listId,
        reminderMinutes: hasTime && f.reminder !== "" ? Number(f.reminder) : null,
        recurrenceRule: f.dueDate ? buildTaskRule(f, f.dueDate) : null,
        labels: f.labels,
      })
      if (!r.ok) return setError(r.error)
      onOpenChange(false)
      toast.success("Task saved")
    })

  const remove = () =>
    start(async () => {
      const r = await setTaskDeleted(task.id, true)
      if (!r.ok) return setError(r.error)
      onOpenChange(false)
      toast("Task moved to Trash", {
        duration: 5000,
        action: { label: "Undo", onClick: () => void setTaskDeleted(task.id, false) },
      })
    })

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="mx-auto max-h-[90dvh] max-w-lg gap-4 overflow-y-auto px-5 pt-3">
        <span aria-hidden="true" className="mx-auto h-1 w-10 flex-none rounded-full bg-line-strong" />
        <SheetTitle className="text-xl leading-7 font-bold text-ink">Edit task</SheetTitle>
        <SheetDescription className="sr-only">Change the details of this task</SheetDescription>
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault()
            save()
          }}
        >
          <label className="flex flex-col gap-1.5">
            <span className={fieldLabel}>Title</span>
            <Input value={f.title} maxLength={500} onChange={(e) => set({ title: e.target.value })} />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className={fieldLabel}>Notes</span>
            <textarea
              value={f.notes}
              maxLength={10_000}
              rows={3}
              onChange={(e) => set({ notes: e.target.value })}
              className="w-full rounded-sm border border-line-strong bg-surface px-4 py-2.5 text-[15px] text-ink focus:border-ring focus:outline-2 focus:outline-offset-1 focus:outline-ring"
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1.5">
              <span className={fieldLabel}>Date</span>
              <input type="date" className={select} value={f.dueDate} onChange={(e) => set({ dueDate: e.target.value })} />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className={fieldLabel}>Time</span>
              <input
                type="time"
                className={select}
                value={f.dueTime}
                disabled={!f.dueDate}
                onChange={(e) => set({ dueTime: e.target.value })}
              />
            </label>
          </div>
          <div className="flex flex-col gap-1.5">
            <span className={fieldLabel}>Priority</span>
            <Segmented label="Priority" full value={f.priority} onChange={(priority) => set({ priority })} options={PRIORITIES} />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1.5">
              <span className={fieldLabel}>List</span>
              <select className={select} value={f.listId} onChange={(e) => set({ listId: e.target.value })}>
                {lists
                  .filter((l) => !l.archived || l.id === task.listId)
                  .map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
              </select>
            </label>
            <label className="flex flex-col gap-1.5">
              <span className={fieldLabel}>Reminder</span>
              <select
                className={select}
                value={hasTime ? f.reminder : ""}
                disabled={!hasTime}
                onChange={(e) => set({ reminder: e.target.value })}
              >
                {REMINDERS.map(([v, label]) => (
                  <option key={v} value={v}>
                    {label}
                  </option>
                ))}
              </select>
              {!hasTime && <span className={hint}>Set a time to get a reminder.</span>}
            </label>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1.5">
              <span className={fieldLabel}>Repeat</span>
              <select
                className={select}
                value={f.dueDate ? f.repeat : "none"}
                disabled={!f.dueDate}
                onChange={(e) => set({ repeat: e.target.value as Repeat })}
              >
                {REPEAT_OPTIONS.map(([v, label]) => (
                  <option key={v} value={v}>
                    {label}
                  </option>
                ))}
              </select>
              {!f.dueDate && <span className={hint}>Set a date to repeat.</span>}
            </label>
            {f.dueDate && f.repeat === "days" && (
              <label className="flex flex-col gap-1.5">
                <span className={fieldLabel}>Every (days)</span>
                <Input type="number" min={2} max={365} value={f.interval} onChange={(e) => set({ interval: Number(e.target.value) })} />
              </label>
            )}
          </div>
          {f.dueDate && f.repeat === "weekly" && (
            <div className="flex flex-col gap-1.5">
              <span className={fieldLabel}>On</span>
              <WeekdayPicker value={f.days} onChange={(days) => set({ days })} />
            </div>
          )}
          <LabelField value={f.labels} options={labels} onChange={(l) => set({ labels: l })} />
          <Subtasks task={task} />
          <p role="alert" className="min-h-4 text-xs text-negative">
            {error}
          </p>
          <div className="flex items-center justify-between gap-2">
            <Button type="button" variant="ghost" onClick={remove} disabled={pending}>
              <Trash2Icon /> Delete
            </Button>
            <Button type="submit" variant="primary" disabled={pending}>
              Save
            </Button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  )
}

export function TrashRow({ task }: { task: TaskView }) {
  const [pending, start] = useTransition()
  return (
    <li className="flex items-center gap-3 rounded-md bg-surface px-4 py-3 shadow-card">
      <div className="min-w-0 flex-1">
        <p className="truncate text-[15px] leading-[22px] font-semibold text-ink-muted">{task.title}</p>
        <p className="truncate text-[13px] leading-[18px] font-medium text-ink-muted">{task.listName}</p>
      </div>
      <Button
        size="sm"
        variant="soft"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await setTaskDeleted(task.id, false)
            if (r.ok) toast.success("Task restored")
            else toast.error(r.error)
          })
        }
      >
        Restore
      </Button>
    </li>
  )
}

type Current = { view: string } | { list: string } | { label: string }

/** Quick views and lists: a card on desktop, a dropdown on mobile (more than 4 options). */
export function ViewNav({
  views,
  lists,
  labels,
  current,
}: {
  views: [string, string][]
  lists: ListOption[]
  labels: { id: string; name: string }[]
  current: Current
}) {
  const router = useRouter()
  const value = "list" in current ? `list=${current.list}` : "label" in current ? `label=${current.label}` : `view=${current.view}`
  const active = lists.filter((l) => !l.archived)
  const archived = lists.filter((l) => l.archived)
  const link =
    "flex h-10 items-center rounded-md px-3 text-sm font-semibold text-ink-muted transition-colors duration-150 hover:bg-sunken hover:text-ink aria-[current=page]:bg-brand-soft aria-[current=page]:text-brand-ink"
  const item = (href: string, label: string) => (
    <Link key={href} href={`/todo?${href}`} aria-current={href === value ? "page" : undefined} className={link}>
      <span className="truncate">{label}</span>
    </Link>
  )
  return (
    <>
      <div className="flex gap-2 lg:hidden">
        <select
          aria-label="Show"
          className={select}
          value={value}
          onChange={(e) => router.push(`/todo?${e.target.value}`)}
        >
          <optgroup label="Views">
            {views.map(([v, label]) => (
              <option key={v} value={`view=${v}`}>
                {label}
              </option>
            ))}
          </optgroup>
          <optgroup label="Lists">
            {active.map((l) => (
              <option key={l.id} value={`list=${l.id}`}>
                {l.name}
              </option>
            ))}
          </optgroup>
          {archived.length > 0 && (
            <optgroup label="Archived">
              {archived.map((l) => (
                <option key={l.id} value={`list=${l.id}`}>
                  {l.name}
                </option>
              ))}
            </optgroup>
          )}
          {labels.length > 0 && (
            <optgroup label="Labels">
              {labels.map((l) => (
                <option key={l.id} value={`label=${l.id}`}>
                  #{l.name}
                </option>
              ))}
            </optgroup>
          )}
        </select>
        <NewListButton iconOnly />
      </div>
      <nav aria-label="Todo views and lists" className="hidden flex-col gap-1 rounded-lg bg-surface p-3 shadow-card lg:flex">
        {views.map(([v, label]) => item(`view=${v}`, label))}
        <div className="mt-3 flex items-center justify-between px-3">
          <span className="text-xs font-semibold tracking-[.04em] text-ink-muted uppercase">Lists</span>
          <NewListButton iconOnly />
        </div>
        {active.map((l) => item(`list=${l.id}`, l.name))}
        {archived.length > 0 && (
          <>
            <span className="mt-3 px-3 text-xs font-semibold tracking-[.04em] text-ink-muted uppercase">Archived</span>
            {archived.map((l) => item(`list=${l.id}`, l.name))}
          </>
        )}
        {labels.length > 0 && (
          <>
            <span className="mt-3 px-3 text-xs font-semibold tracking-[.04em] text-ink-muted uppercase">Labels</span>
            {labels.map((l) => item(`label=${l.id}`, `#${l.name}`))}
          </>
        )}
      </nav>
    </>
  )
}

function NewListButton({ iconOnly }: { iconOnly?: boolean }) {
  const [open, setOpen] = useState(false)
  const router = useRouter()
  return (
    <>
      <Button
        variant={iconOnly ? "ghost" : "soft"}
        size={iconOnly ? "icon" : "default"}
        aria-label="New list"
        className="flex-none"
        onClick={() => setOpen(true)}
      >
        <PlusIcon />
        {!iconOnly && "New list"}
      </Button>
      <NameDialog
        open={open}
        onOpenChange={setOpen}
        title="New list"
        action="Create"
        initial=""
        onSubmit={async (name) => {
          const r = await createList(name)
          if (r.ok && r.id) router.push(`/todo?list=${r.id}`)
          return r
        }}
      />
    </>
  )
}

/** TD-04: rename, reorder, archive. Inbox has no menu. */
export function ListMenu({ id, name, archived }: { id: string; name: string; archived: boolean }) {
  const [renaming, setRenaming] = useState(false)
  const [, start] = useTransition()
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, done?: string) =>
    start(async () => {
      const r = await fn()
      if (!r.ok) toast.error(r.error ?? "Something went wrong")
      else if (done) toast.success(done)
    })
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="ghost" size="icon" aria-label="List options" />}>
          <MoreHorizontalIcon />
        </DropdownMenuTrigger>
        <DropdownMenuContent className="w-44">
          <DropdownMenuItem onClick={() => setRenaming(true)}>Rename</DropdownMenuItem>
          {!archived && <DropdownMenuItem onClick={() => run(() => moveList(id, -1))}>Move up</DropdownMenuItem>}
          {!archived && <DropdownMenuItem onClick={() => run(() => moveList(id, 1))}>Move down</DropdownMenuItem>}
          <DropdownMenuItem
            onClick={() => run(() => setListArchived(id, !archived), archived ? `${name} unarchived` : `${name} archived`)}
          >
            {archived ? "Unarchive" : "Archive"}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <NameDialog
        key={name}
        open={renaming}
        onOpenChange={setRenaming}
        title="Rename list"
        action="Save"
        initial={name}
        onSubmit={(n) => renameList(id, n)}
      />
    </>
  )
}

function NameDialog({
  open,
  onOpenChange,
  title,
  action,
  initial,
  onSubmit,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  title: string
  action: string
  initial: string
  onSubmit: (name: string) => Promise<{ ok: boolean; error?: string }>
}) {
  const [name, setName] = useState(initial)
  const [error, setError] = useState<string>()
  const [pending, start] = useTransition()
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogTitle className="text-xl leading-7 font-bold">{title}</DialogTitle>
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault()
            start(async () => {
              const r = await onSubmit(name)
              if (!r.ok) return setError(r.error)
              setError(undefined)
              if (!initial) setName("")
              onOpenChange(false)
            })
          }}
        >
          <Input aria-label="List name" value={name} maxLength={50} autoFocus onChange={(e) => setName(e.target.value)} aria-invalid={!!error} />
          <p role="alert" className="min-h-4 text-xs text-negative">
            {error}
          </p>
          <Button type="submit" variant="primary" className="self-end" disabled={pending || !name.trim()}>
            {action}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** TD-09: free labels shared with Notes; type a name and press Enter. */
export function LabelField({ value, options, onChange }: { value: string[]; options: string[]; onChange: (labels: string[]) => void }) {
  const [text, setText] = useState("")
  const add = () => {
    const name = text.trim().replace(/^#/, "").slice(0, 30)
    if (name && !value.some((v) => v.toLowerCase() === name.toLowerCase()) && value.length < 10) onChange([...value, name])
    setText("")
  }
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor="labels-input" className={fieldLabel}>
        Labels
      </label>
      {value.length > 0 && (
        <ul className="flex flex-wrap gap-1.5" aria-label="Labels">
          {value.map((l) => (
            <li key={l} className="inline-flex h-8 items-center gap-1 rounded-full bg-brand-soft pr-1 pl-3 text-xs font-semibold text-brand-ink">
              #{l}
              <button
                type="button"
                aria-label={`Remove label ${l}`}
                className="grid size-6 place-items-center rounded-full hover:bg-surface"
                onClick={() => onChange(value.filter((v) => v !== l))}
              >
                <XIcon className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <Input
        id="labels-input"
        list="label-options"
        placeholder="Add a label, e.g. thesis"
        value={text}
        maxLength={31}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === ",") {
            e.preventDefault()
            add()
          }
        }}
        onBlur={add}
      />
      <datalist id="label-options">
        {options.filter((o) => !value.includes(o)).map((o) => (
          <option key={o} value={o} />
        ))}
      </datalist>
    </div>
  )
}

/** TD-10: one level of subtasks; checked and added right away (not part of Save). */
function Subtasks({ task }: { task: TaskView }) {
  const [title, setTitle] = useState("")
  const [pending, start] = useTransition()
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>) =>
    start(async () => {
      const r = await fn()
      if (!r.ok) toast.error(r.error ?? "Something went wrong")
    })
  const done = task.subtasks.filter((t) => t.done).length
  return (
    <div className="flex flex-col gap-1.5">
      <span className={fieldLabel}>
        Subtasks{task.subtasks.length > 0 && ` · ${done}/${task.subtasks.length}`}
      </span>
      {task.subtasks.length > 0 && (
        <ul className="flex flex-col gap-1" aria-label="Subtasks">
          {task.subtasks.map((t) => (
            <li key={t.id} className="flex min-h-10 items-center gap-3">
              <button
                type="button"
                role="checkbox"
                aria-checked={t.done}
                aria-label={`Done: ${t.title}`}
                disabled={pending}
                onClick={() => run(() => setTaskDone(t.id, !t.done))}
                className="grid size-5 flex-none place-items-center rounded-full border-2 border-line-strong text-transparent aria-checked:border-action aria-checked:bg-action aria-checked:text-on-action"
              >
                <CheckIcon className="size-3" strokeWidth={2.5} />
              </button>
              <span className={cn("min-w-0 flex-1 truncate text-sm", t.done && "text-ink-muted line-through")}>{t.title}</span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Delete subtask ${t.title}`}
                disabled={pending}
                onClick={() => run(() => setTaskDeleted(t.id, true))}
              >
                <XIcon />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-2">
        <Input
          aria-label="New subtask"
          placeholder="Add a subtask"
          value={title}
          maxLength={500}
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return
            e.preventDefault()
            if (title.trim()) run(async () => {
              const r = await addSubtask(task.id, title)
              if (r.ok) setTitle("")
              return r
            })
          }}
        />
        <Button
          type="button"
          variant="soft"
          size="icon"
          aria-label="Add subtask"
          disabled={pending || !title.trim()}
          onClick={() =>
            run(async () => {
              const r = await addSubtask(task.id, title)
              if (r.ok) setTitle("")
              return r
            })
          }
        >
          <PlusIcon />
        </Button>
      </div>
    </div>
  )
}

/** TD-12: all of today's unfinished tasks to tomorrow, with Undo. */
export function MoveToTomorrowButton() {
  const [pending, start] = useTransition()
  return (
    <Button
      size="sm"
      variant="soft"
      className="ml-auto"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const r = await moveToTomorrow()
          if (!r.ok) return void toast.error(r.error)
          const ids = r.ids ?? []
          toast(`${ids.length} ${ids.length === 1 ? "task" : "tasks"} moved to tomorrow`, {
            duration: 5000,
            action: ids.length ? { label: "Undo", onClick: () => void moveToTomorrow(ids) } : undefined,
          })
        })
      }
    >
      Move to tomorrow
    </Button>
  )
}

/**
 * TD-13: drag open tasks by the handle (mouse, touch or pen) or move them with the arrow keys.
 * Done tasks stay below, in the order they were finished.
 */
export function SortableTasks({
  listId,
  tasks,
  today,
  now,
  lists,
  labels,
}: {
  listId: string
  tasks: TaskView[]
  today: string
  now: string
  lists: ListOption[]
  labels: string[]
}) {
  const initial = tasks.filter((t) => t.status === "open").map((t) => t.id)
  const [order, setOrder] = useState(initial)
  const [dragging, setDragging] = useState<string | null>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const [, start] = useTransition()
  const byId = new Map(tasks.map((t) => [t.id, t]))

  const save = (next: string[]) => {
    if (next.join() === initial.join()) return
    start(async () => {
      const r = await reorderTasks(listId, next)
      if (!r.ok) {
        setOrder(initial)
        toast.error(r.error)
      }
    })
  }
  const step = (id: string, by: number) => {
    const from = order.indexOf(id)
    const to = Math.min(order.length - 1, Math.max(0, from + by))
    if (from === to) return
    const next = moveItem(order, from, to)
    setOrder(next)
    save(next)
  }
  const onMove = (e: React.PointerEvent, id: string) => {
    if (dragging !== id || !listRef.current) return
    // the new index = how many other rows sit above the pointer
    const to = [...listRef.current.querySelectorAll<HTMLElement>("[data-sort-id]")].filter((r) => {
      if (r.dataset.sortId === id) return false
      const b = r.getBoundingClientRect()
      return b.top + b.height / 2 < e.clientY
    }).length
    setOrder((o) => (o.indexOf(id) === to ? o : moveItem(o, o.indexOf(id), to)))
  }

  return (
    <ul ref={listRef} className="flex flex-col gap-2" aria-label="Tasks">
      {order.map((id) => {
        const t = byId.get(id)!
        return (
          <TaskRow
            key={id}
            task={t}
            today={today}
            now={now}
            showList={false}
            lists={lists}
            labels={labels}
            dragging={dragging === id}
            handle={
              <button
                type="button"
                aria-label={`Reorder ${t.title}. Use the up and down arrow keys.`}
                className="-ml-2 grid size-10 flex-none cursor-grab touch-none place-items-center rounded-md text-ink-muted hover:bg-sunken active:cursor-grabbing"
                onPointerDown={(e) => {
                  e.preventDefault()
                  e.currentTarget.setPointerCapture(e.pointerId)
                  setDragging(id)
                }}
                onPointerMove={(e) => onMove(e, id)}
                onPointerUp={() => {
                  setDragging(null)
                  save(order)
                }}
                onPointerCancel={() => {
                  setDragging(null)
                  setOrder(initial)
                }}
                onKeyDown={(e) => {
                  if (e.key === "ArrowUp" || e.key === "ArrowDown") {
                    e.preventDefault()
                    step(id, e.key === "ArrowUp" ? -1 : 1)
                  }
                }}
              >
                <GripVerticalIcon className="size-[18px]" />
              </button>
            }
          />
        )
      })}
      {tasks
        .filter((t) => t.status === "done")
        .map((t) => (
          <TaskRow key={t.id} task={t} today={today} now={now} showList={false} lists={lists} labels={labels} />
        ))}
    </ul>
  )
}
