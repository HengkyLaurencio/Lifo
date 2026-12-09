"use client"

import { CheckIcon, MoreHorizontalIcon, PlusIcon, Trash2Icon } from "lucide-react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useOptimistic, useState, useTransition } from "react"
import { toast } from "sonner"
import { Segmented } from "@/components/segmented"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet"
import { formatDue, isOverdue } from "@/lib/dates"
import { OFFLINE_SAVED, orQueue } from "@/lib/offline"
import { cn } from "@/lib/utils"
import {
  createList,
  moveList,
  quickAddTask,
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
}: {
  task: TaskView
  today: string
  now: string
  showList: boolean
  lists: ListOption[]
}) {
  const [done, setDone] = useOptimistic(task.status === "done")
  const [, start] = useTransition()
  const [open, setOpen] = useState(false)
  const late = !done && isOverdue(task.dueDate, task.dueTime, today, now)
  const meta = [
    task.dueDate && (late ? "Overdue · " : "") + formatDue(task.dueDate, task.dueTime, today),
    showList && task.listName,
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
    <li className="flex items-center gap-3 rounded-md bg-surface px-4 py-3 shadow-card">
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
      <TaskSheet key={String(open)} task={task} lists={lists} open={open} onOpenChange={setOpen} />
    </li>
  )
}

function TaskSheet({
  task,
  lists,
  open,
  onOpenChange,
}: {
  task: TaskView
  lists: ListOption[]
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

type Current = { view: string } | { list: string }

/** Quick views and lists: a card on desktop, a dropdown on mobile (more than 4 options). */
export function ViewNav({ views, lists, current }: { views: [string, string][]; lists: ListOption[]; current: Current }) {
  const router = useRouter()
  const value = "list" in current ? `list=${current.list}` : `view=${current.view}`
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
