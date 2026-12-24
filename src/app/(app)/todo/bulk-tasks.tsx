"use client"

import { CheckIcon, CheckSquareIcon, Trash2Icon } from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"
import { undoAction, useActionTransition } from "@/components/use-action-transition"
import { select } from "@/components/form"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { addDays, formatDue } from "@/lib/dates"
import { bulkUpdateTasks } from "./actions"
import type { ListOption, TaskView } from "./todo-client"

type Op = Parameters<typeof bulkUpdateTasks>[0]["op"]

/** TD-20: select mode over a task list; `children` is the normal list shown when not selecting. */
export function BulkTasks({ tasks, lists, today, children }: { tasks: TaskView[]; lists: ListOption[]; today: string; children: React.ReactNode }) {
  const [selecting, setSelecting] = useState(false)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [label, setLabel] = useState("")
  const [pending, start] = useActionTransition()
  // the list can change under us (refresh after a save): act only on tasks still shown
  const ids = [...picked].filter((id) => tasks.some((t) => t.id === id))
  // never mutate `p`: Strict Mode runs state updaters twice
  const toggle = (id: string) => setPicked((p) => (p.has(id) ? new Set([...p].filter((x) => x !== id)) : new Set([...p, id])))
  const done = () => {
    setSelecting(false)
    setPicked(new Set())
  }
  const run = (op: Op, msg: (n: number) => string, undo?: Op) =>
    start(async () => {
      const r = await bulkUpdateTasks({ ids, op })
      if (!r.ok) return void toast.error(r.error)
      done()
      const n = r.changed ?? 0
      toast.success(msg(n), undo && n ? { duration: 5000, action: { label: "Undo", onClick: () => undoAction(() => bulkUpdateTasks({ ids: r.ids ?? ids, op: undo.kind === "delete" ? { ...undo, undo: r.undo } : undo })) } } : undefined)
    })
  const onPick = (e: React.ChangeEvent<HTMLSelectElement>, make: (v: string) => [Op, (n: number) => string]) => {
    const v = e.target.value
    e.target.value = ""
    if (v) run(...make(v))
  }
  const live = lists.filter((l) => !l.archived)

  if (!selecting)
    return (
      <>
        <Button size="sm" variant="ghost" className="self-end" onClick={() => setSelecting(true)}>
          <CheckSquareIcon /> Select
        </Button>
        {children}
      </>
    )
  const off = pending || !ids.length
  return (
    <>
      <div className="flex flex-wrap items-center gap-2 rounded-lg bg-surface p-3 shadow-card" role="toolbar" aria-label="Bulk actions">
        <span className="text-sm font-semibold" aria-live="polite">
          {ids.length} selected
        </span>
        <Button variant="ghost" size="sm" onClick={() => setPicked(ids.length === tasks.length ? new Set() : new Set(tasks.map((t) => t.id)))}>
          {ids.length === tasks.length ? "Select none" : "Select all"}
        </Button>
        <select aria-label="Move to date" disabled={off} className={`${select} w-auto`} defaultValue="" onChange={(e) => onPick(e, (v) => [{ kind: "date", dueDate: v === "none" ? null : v }, (n) => `${n} moved`])}>
          <option value="">Date…</option>
          <option value={today}>Today</option>
          <option value={addDays(today, 1)}>Tomorrow</option>
          <option value={addDays(today, 7)}>{formatDue(addDays(today, 7), null, today)}</option>
          <option value="none">No date</option>
        </select>
        <select aria-label="Move to list" disabled={off} className={`${select} w-auto`} defaultValue="" onChange={(e) => onPick(e, (v) => [{ kind: "list", listId: v }, (n) => `${n} moved to ${live.find((l) => l.id === v)?.name}`])}>
          <option value="">List…</option>
          {live.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </select>
        <select aria-label="Set priority" disabled={off} className={`${select} w-auto`} defaultValue="" onChange={(e) => onPick(e, (v) => [{ kind: "priority", priority: Number(v) }, (n) => `${n} updated`])}>
          <option value="">Priority…</option>
          <option value="3">High</option>
          <option value="2">Medium</option>
          <option value="1">Low</option>
          <option value="0">None</option>
        </select>
        <form
          className="flex items-center gap-1"
          onSubmit={(e) => {
            e.preventDefault()
            if (label.trim()) run({ kind: "label", name: label }, (n) => `#${label.trim().replace(/^#/, "")} added to ${n}`)
            setLabel("")
          }}
        >
          <Input aria-label="Add label" placeholder="#label" value={label} maxLength={30} onChange={(e) => setLabel(e.target.value)} className="w-28" />
        </form>
        <Button size="sm" variant="soft" disabled={off} onClick={() => run({ kind: "done", done: true }, (n) => `${n} done`, { kind: "done", done: false })}>
          <CheckIcon /> Done
        </Button>
        <Button size="sm" variant="ghost" disabled={off} onClick={() => run({ kind: "delete", deleted: true }, (n) => `${n} deleted`, { kind: "delete", deleted: false })}>
          <Trash2Icon /> Delete
        </Button>
        <Button size="sm" variant="ghost" className="ml-auto" onClick={done}>
          Cancel
        </Button>
      </div>
      <ul className="flex flex-col gap-2" aria-label="Tasks">
        {tasks.map((t) => (
          <li key={t.id} className="rounded-lg bg-surface shadow-card">
            <label className="flex min-h-14 cursor-pointer items-center gap-3 px-4 py-2">
              <input type="checkbox" className="size-5 accent-[var(--action)]" checked={picked.has(t.id)} onChange={() => toggle(t.id)} />
              <span className="min-w-0 flex-1">
                <span className={`block truncate text-[15px] font-semibold ${t.status === "done" ? "text-ink-muted line-through" : ""}`}>{t.title}</span>
                <span className="block truncate text-[13px] text-ink-muted">{[t.dueDate && formatDue(t.dueDate, t.dueTime, today), t.listName].filter(Boolean).join(" · ")}</span>
              </span>
            </label>
          </li>
        ))}
      </ul>
    </>
  )
}
