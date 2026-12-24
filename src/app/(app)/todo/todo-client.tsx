"use client"

import { ArrowRightIcon, CalendarPlusIcon, CheckIcon, FlagIcon, GripVerticalIcon, MoreHorizontalIcon, PlusIcon, Trash2Icon, XIcon } from "lucide-react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useOptimistic, useRef, useState } from "react"
import { toast } from "sonner"
import { useRowSheet } from "@/components/use-open-param"
import { undoAction, useActionTransition } from "@/components/use-action-transition"
import { Segmented } from "@/components/segmented"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet"
import { LabelField } from "@/components/label-field"
import { WeekdayPicker } from "@/components/weekday-picker"
import { DetailView } from "@/components/detail-view"
import { LinkedItems } from "@/components/linked-items"
import { RowAction, RowActions, useSwipe } from "@/components/row-actions"
import { useJustAdded } from "@/components/use-just-added"
import { EventSheet } from "@/components/shell/lazy-forms"
import { addDays, formatDue, formatDuration, isOverdue } from "@/lib/dates"
import { DURATIONS } from "@/lib/repeat"
import { itemHref } from "@/lib/item-href"
import { buildTaskRule, moveItem, parseTaskRule, type Repeat, repeatLabel } from "@/lib/todo"
import { cn } from "@/lib/utils"
import { blockForm } from "../agenda/actions"
import {
  addSubtask,
  bulkUpdateTasks,
  createList,
  moveList,
  moveToTomorrow,
  reorderTasks,
  renameList,
  setListArchived,
  setTaskDeleted,
  setTaskDone,
  updateTask,
} from "./actions"
import { fieldLabel, grabber, hint, select } from "@/components/form"
import { SlidingPill } from "@/components/sliding-pill"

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
  estimateMinutes: number | null
  /** Time planned for it that is still ahead (AG-16) */
  blocks: { id: string; label: string }[]
  labels: string[]
  subtasks: { id: string; title: string; done: boolean }[]
}
export type ListOption = { id: string; name: string; isInbox: boolean; archived: boolean }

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

/** One task + its detail sheet. */
export function TaskRow({
  task,
  today,
  now,
  showList,
  lists,
  labels,
  handle,
  dragging,
  compact,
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
  /** Today's card: one line, with the list (or "Overdue") on the right */
  compact?: boolean
}) {
  const [done, setDone] = useOptimistic(task.status === "done")
  const [, start] = useActionTransition()
  const [sheet, setSheet] = useRowSheet(task.id, true)
  const open = !!sheet
  const setOpen = (o: boolean) => setSheet(o || null)
  const fresh = useJustAdded(task.id)
  const swipe = useSwipe()
  const late = !done && isOverdue(task.dueDate, task.dueTime, today, now)
  const meta = [
    !compact && task.dueDate && (late ? "Overdue · " : "") + formatDue(task.dueDate, task.dueTime, today),
    !compact && showList && task.listName,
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
          action: { label: "Undo", onClick: () => undoAction(() => setTaskDone(task.id, false)) },
        })
    })

  // CX-08: one task to tomorrow, with Undo back to its old date
  const tomorrow = () =>
    start(async () => {
      const old = task.dueDate
      const r = await bulkUpdateTasks({ ids: [task.id], op: { kind: "date", dueDate: addDays(today, 1) } })
      if (!r.ok) return void toast.error(r.error)
      toast("Moved to tomorrow", {
        duration: 5000,
        action: { label: "Undo", onClick: () => undoAction(() => bulkUpdateTasks({ ids: [task.id], op: { kind: "date", dueDate: old } })) },
      })
    })
  const remove = () =>
    start(async () => {
      const r = await setTaskDeleted(task.id, true)
      if (!r.ok) return void toast.error(r.error)
      toast("Task moved to Trash", {
        duration: 5000,
        action: { label: "Undo", onClick: () => undoAction(() => setTaskDeleted(task.id, false, r.undo)) },
      })
    })

  return (
    <li
      data-sort-id={handle ? task.id : undefined}
      {...swipe.handlers}
      className={cn("group flex min-h-11 items-center gap-3 border-b border-line last:border-0", compact ? "py-1" : "py-2.5", fresh && "item-new", dragging && "relative z-10 rounded-md bg-surface shadow-fab")}
    >
      {handle}
      <button
        type="button"
        role="checkbox"
        aria-checked={done}
        aria-label={`Done: ${task.title}`}
        onClick={toggle}
        className="relative grid size-6 flex-none place-items-center rounded-full border-2 border-line-strong text-transparent press [&>svg]:scale-50 [&>svg]:transition-[scale] [&>svg]:duration-200 aria-checked:[&>svg]:scale-100 after:absolute after:-inset-3 aria-checked:border-action aria-checked:bg-action aria-checked:text-on-action"
      >
        <CheckIcon className="size-3.5" strokeWidth={2.5} />
      </button>
      <button type="button" onClick={() => setOpen(true)} className="relative min-h-[34px] min-w-0 flex-1 text-left after:absolute after:inset-x-0 after:-inset-y-[5px]">
        <span className={cn("block truncate text-[15px] leading-[22px] font-semibold transition-colors duration-200", done && "text-ink-muted line-through")}>
          {task.title}
        </span>
        {meta && (
          <span className={cn("block truncate text-[13px] leading-[18px] font-medium text-ink-muted", late && !compact && "text-peach-ink")}>
            {meta}
          </span>
        )}
      </button>
      {compact && task.priority === 3 && !done && <FlagIcon className="size-4 flex-none text-peach-ink" strokeWidth={1.75} aria-label="Important" />}
      {compact && (
        <span className={cn("max-w-[40%] flex-none truncate text-sm leading-5 group-focus-within:hidden group-hover:hidden", late ? "text-peach-ink" : "text-ink-muted")}>
          {late ? "Overdue" : task.listName}
        </span>
      )}
      {!compact && task.priority === 3 && !done && (
        <span className="inline-flex h-7 flex-none items-center rounded-full bg-peach-soft px-3 text-xs font-semibold text-peach-ink">
          Important
        </span>
      )}
      <RowActions open={swipe.open}>
        {!done && task.dueDate !== addDays(today, 1) && <RowAction label={`Tomorrow: ${task.title}`} icon={ArrowRightIcon} onClick={tomorrow} />}
        <RowAction label={`Delete: ${task.title}`} icon={Trash2Icon} onClick={remove} />
      </RowActions>
      <TaskSheet
        key={String(open)}
        task={task}
        today={today}
        done={done}
        onToggle={toggle}
        lists={lists}
        labels={labels}
        open={open}
        onOpenChange={setOpen}
      />
    </li>
  )
}

function TaskSheet({
  task,
  today,
  done,
  onToggle,
  lists,
  labels,
  open,
  onOpenChange,
}: {
  task: TaskView
  today: string
  done: boolean
  onToggle: () => void
  lists: ListOption[]
  labels: string[]
  open: boolean
  onOpenChange: (o: boolean) => void
}) {
  const fresh = () => ({
    title: task.title,
    notes: task.notes ?? "",
    dueDate: task.dueDate ?? "",
    dueTime: task.dueTime?.slice(0, 5) ?? "",
    priority: task.priority,
    listId: task.listId,
    estimate: task.estimateMinutes,
    reminder: task.reminderMinutes == null ? "" : String(task.reminderMinutes),
    ...parseTaskRule(task.recurrenceRule, task.dueDate),
    labels: task.labels,
  })
  const [f, setF] = useState(fresh)
  const [error, setError] = useState<string>()
  const [pending, start] = useActionTransition()
  const [mode, setMode] = useState<"view" | "edit">("view") // CX-07
  const [block, setBlock] = useState<Extract<Awaited<ReturnType<typeof blockForm>>, { ok: true }> | null>(null)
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
        recurrenceRule: f.dueDate ? buildTaskRule(f, f.dueDate, { rule: task.recurrenceRule, dueDate: task.dueDate }) : null,
        labels: f.labels,
        estimateMinutes: f.estimate,
      })
      if (!r.ok) return setError(r.error)
      setMode("view")
      toast.success("Task saved")
    })

  const remove = () =>
    start(async () => {
      const r = await setTaskDeleted(task.id, true)
      if (!r.ok) return setError(r.error)
      onOpenChange(false)
      toast("Task moved to Trash", {
        duration: 5000,
        action: { label: "Undo", onClick: () => undoAction(() => setTaskDeleted(task.id, false, r.undo)) },
      })
    })

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="mx-auto max-h-[90dvh] max-w-lg gap-4 overflow-y-auto px-5 pt-3">
        {grabber}
        <SheetTitle className="text-xl leading-7 font-bold text-ink">{mode === "view" ? task.title : "Edit task"}</SheetTitle>
        <SheetDescription className="sr-only">{mode === "view" ? "Task details" : "Change the details of this task"}</SheetDescription>
        {mode === "view" ? (
          <DetailView
            hero={
              <span
                className={cn(
                  "inline-flex h-7 self-start items-center rounded-full px-3 text-[13px] font-semibold",
                  done ? "bg-brand-soft text-brand-ink" : "bg-peach-soft text-peach-ink",
                )}
              >
                {done ? "Done" : "Open"}
              </span>
            }
            rows={[
              ["Due", task.dueDate ? formatDue(task.dueDate, task.dueTime, today) : "No date"],
              ["List", task.listName],
              ["Priority", PRIORITIES[task.priority]?.[1]],
              ["Repeat", repeatLabel(task.recurrenceRule, task.dueDate)],
              ["Reminder", task.reminderMinutes == null ? null : REMINDERS.find(([v]) => v === String(task.reminderMinutes))?.[1]],
              ["Duration", task.estimateMinutes && formatDuration(task.estimateMinutes * 60_000)],
              [
                "Planned",
                task.blocks.length > 0 &&
                  task.blocks.map((b) => (
                    <Link key={b.id} href={itemHref("event", b.id)} className="tap relative block hover:underline">
                      {b.label}
                    </Link>
                  )),
              ],
              ["Labels", task.labels.map((l) => `#${l}`).join(" ")],
              ["Notes", task.notes && <span className="font-medium whitespace-pre-wrap">{task.notes}</span>],
            ]}
            secondary={
              <Button type="button" variant="ghost" onClick={remove} disabled={pending}>
                <Trash2Icon /> Delete
              </Button>
            }
            primary={
              <Button type="button" variant="primary" onClick={onToggle}>
                <CheckIcon /> {done ? "Mark not done" : "Mark done"}
              </Button>
            }
            onEdit={() => setMode("edit")}
          >
            {!done && (
              <Button
                type="button"
                variant="soft"
                className="self-start"
                disabled={pending}
                onClick={() =>
                  start(async () => {
                    const r = await blockForm(task.id)
                    if (r.ok) setBlock(r)
                    else setError(r.error)
                  })
                }
              >
                <CalendarPlusIcon /> Block time
              </Button>
            )}
            {error && (
              <p role="alert" className="text-xs text-negative">
                {error}
              </p>
            )}
            {block && <EventSheet open onOpenChange={(o) => !o && setBlock(null)} initial={block.form} calendars={block.calendars} taskId={task.id} />}
            <Subtasks task={task} />
            <LinkedItems kind="task" id={task.id} />
          </DetailView>
        ) : (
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
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
            <label className="flex flex-col gap-1.5">
              <span className={fieldLabel}>Duration</span>
              <select className={select} value={f.estimate ?? ""} onChange={(e) => set({ estimate: Number(e.target.value) || null })}>
                <option value="">No duration</option>
                {DURATIONS.map(([m, label]) => (
                  <option key={m} value={m}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            {f.dueDate && f.repeat === "days" && (
              <label className="flex flex-col gap-1.5">
                <span className={fieldLabel}>Every (days)</span>
                <Input type="number" inputMode="numeric" min={2} max={365} value={f.interval} onChange={(e) => set({ interval: Number(e.target.value) })} />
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
          <p role="alert" className="min-h-4 text-xs text-negative">
            {error}
          </p>
          <div className="flex items-center justify-between gap-2">
            <Button type="button" variant="ghost" onClick={() => (setF(fresh()), setError(undefined), setMode("view"))} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={pending}>
              Save
            </Button>
          </div>
        </form>
        )}
      </SheetContent>
    </Sheet>
  )
}

export function TrashRow({ task }: { task: TaskView }) {
  const [pending, start] = useActionTransition()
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
    "flex h-11 items-center rounded-sm px-3 text-sm font-semibold text-ink-muted transition-colors duration-150 hover:bg-sunken hover:text-ink aria-[current=page]:text-brand-ink aria-[current=page]:hover:bg-transparent"
  const item = (href: string, label: string) => (
    <Link key={href} href={`/todo?${href}`} data-tab aria-current={href === value ? "page" : undefined} className={link}>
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
      <nav aria-label="Todo views and lists" className="relative isolate hidden flex-col gap-1 rounded-lg bg-surface p-3 shadow-card lg:flex">
        <SlidingPill className="rounded-md bg-brand-soft" />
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
  const [, start] = useActionTransition()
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
  const [pending, start] = useActionTransition()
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

/** TD-10: one level of subtasks; checked and added right away (not part of Save). */
function Subtasks({ task }: { task: TaskView }) {
  const [title, setTitle] = useState("")
  const [pending, start] = useActionTransition()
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
            <li key={t.id} className="flex min-h-11 items-center gap-3">
              <button
                type="button"
                role="checkbox"
                aria-checked={t.done}
                aria-label={`Done: ${t.title}`}
                disabled={pending}
                onClick={() => run(() => setTaskDone(t.id, !t.done))}
                className="grid size-5 flex-none place-items-center rounded-full border-2 border-line-strong text-transparent press [&>svg]:scale-50 [&>svg]:transition-[scale] [&>svg]:duration-200 aria-checked:[&>svg]:scale-100 aria-checked:border-action aria-checked:bg-action aria-checked:text-on-action"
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
  const [pending, start] = useActionTransition()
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
            action: ids.length ? { label: "Undo", onClick: () => undoAction(() => moveToTomorrow(ids)) } : undefined,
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
  const [, start] = useActionTransition()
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
    <ul ref={listRef} className="flex flex-col rounded-lg bg-surface px-5 py-1 shadow-card" aria-label="Tasks">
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
                className="-ml-2 grid size-11 flex-none cursor-grab touch-none place-items-center rounded-md text-ink-muted hover:bg-sunken active:cursor-grabbing"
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
