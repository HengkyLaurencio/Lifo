import { useState } from "react"
import { toast } from "sonner"
import { formatDue, formatTime, isOverdue, timeIn, todayIn } from "@/lib/dates"
import { parseQuickAdd } from "@/lib/quick-add"
import { cn } from "@/lib/utils"
import { applyQueue } from "../queue"
import type { WidgetOf } from "../settings"
import { useStore } from "../store"
import { addTask, setDone } from "../sync"
import { useNow } from "../use-now"

export function Todo({ w }: { w: WidgetOf<"todo"> }) {
  const { code, snapshot, queue } = useStore()
  const now = useNow("minute")
  const [text, setText] = useState("")
  if (!code) return <p className="text-sm">Connect Lifo in settings to see your tasks.</p>
  if (!snapshot) return <p className="text-sm">Loading your tasks…</p>
  const day = todayIn(snapshot.timezone, now)
  const time = timeIn(snapshot.timezone, now).slice(0, 5)
  const tasks = applyQueue(snapshot, queue).tasks
  const left = tasks.filter((t) => !t.done).length

  const add = (e: React.FormEvent) => {
    e.preventDefault()
    const p = parseQuickAdd(text, day)
    if (!p.title) return
    addTask(text)
    setText("")
    if (p.dueDate && p.dueDate > day) toast.success(`Added for ${formatDue(p.dueDate, p.dueTime, day)}`)
  }

  return (
    <section aria-label="Todo" className={`w-full text-left ${WIDTH[w.size]}`}>
      <h2 className="flex min-h-11 items-center justify-between gap-3 font-semibold">
        <a href={`${__LIFO_URL__}/todo`} className="leading-[44px] hover:underline">
          Today
        </a>
        <span className="text-sm font-normal">{left ? `${left} left` : "All done"}</span>
      </h2>
      <ul className="-mx-1 max-h-[max(20vh,11rem)] overflow-y-auto px-1">
        {tasks
          .filter((t) => w.done || !t.done)
          .map((t) => (
            <li key={t.id}>
              <label className="flex min-h-11 cursor-pointer items-center gap-3 py-1">
                <input type="checkbox" checked={t.done} onChange={(e) => setDone(t.id, e.target.checked)} className="size-5 flex-none accent-action" />
                <span className={cn("min-w-0 flex-1 break-words", t.done && "line-through")}>{t.title}</span>
                {!t.done && (t.dueTime || t.dueDate !== day) && (
                  <span className={cn("flex-none text-sm", isOverdue(t.dueDate, t.dueTime, day, time) && "underline decoration-orange decoration-2 underline-offset-4")}>
                    {t.dueDate !== day ? formatDue(t.dueDate!, null, day) : formatTime(t.dueTime!)}
                  </span>
                )}
              </label>
            </li>
          ))}
      </ul>
      <form onSubmit={add}>
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={600}
          autoComplete="off"
          aria-label="New task"
          placeholder="Add a task, e.g. pay bill tomorrow 2pm"
          className="h-11 w-full border-b border-ink bg-transparent text-[15px] text-ink placeholder:text-ink placeholder:opacity-80"
        />
      </form>
    </section>
  )
}

export const WIDTH = { s: "max-w-xs", m: "max-w-sm", l: "max-w-md" }
