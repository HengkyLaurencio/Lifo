import { todayIn } from "@/lib/dates"
import { MAX_SENT, type NewTabHabit, type NewTabNote, type NewTabTask, type Snapshot } from "@/lib/newtab"
import { parseQuickAdd } from "@/lib/quick-add"

/** A change made here that Lifo has not confirmed yet. `key` changes whenever its content does. */
export type Change =
  | { op: "add-task"; key: string; id: string; at: number; text: string }
  | { op: "set-done"; key: string; id: string; done: boolean }
  /** XT-11: from a web page, so its text is never read as quick add */
  | { op: "save-task"; key: string; id: string; title: string; notes: string }
  | { op: "set-habit"; key: string; id: string; day: string; done: boolean }
  | { op: "save-note"; key: string; id: string; at: number; base: string | null; copyId: string; title: string; body: string; sent?: { title: string; body: string }[] }
export type SaveNote = Extract<Change, { op: "save-note" }>

/** Notes are sent this long after the last keystroke, or when the page is hidden. */
export const NOTE_WAIT = 10_000

/** One waiting save per note: typing replaces its text and keeps the version it started from. */
export function queueNote(q: Change[], note: { id: string; base: string | null; title: string; body: string }, at: number, uuid: () => string): Change[] {
  const old = q.find((c): c is SaveNote => c.op === "save-note" && c.id === note.id)
  const next: SaveNote = { op: "save-note", key: uuid(), at, copyId: old?.copyId ?? uuid(), ...note, base: old ? old.base : note.base, sent: old?.sent }
  return old ? q.map((c) => (c === old ? next : c)) : [...q, next]
}

/** Before a save goes out: remember its text until the answer is seen, so the next one isn't mistaken for a conflict. */
export function markSent(q: Change[], key: string): Change[] {
  return q.map((c) => (c.op === "save-note" && c.key === key ? { ...c, sent: [...(c.sent ?? []).filter((s) => s.body !== c.body || s.title !== c.title), { title: c.title, body: c.body }].slice(-MAX_SENT) } : c))
}

/**
 * After Lifo took `sent`: it leaves the queue. Text typed while it was on its way waits on, now based on the saved version.
 * If the save became a copy, or someone else edited right after it, that text keeps its old base: it becomes a copy too rather than overwrite the other edit.
 */
export function settle(q: Change[], sent: Change, answer: Snapshot, uuid: () => string): Change[] {
  return q.flatMap((c) => {
    if (c.key === sent.key) return []
    if (c.op !== "save-note" || sent.op !== "save-note" || c.id !== sent.id) return [c]
    const saved = answer.notes.find((n) => n.id === c.id)
    const ours = saved && !answer.copied && saved.body === sent.body && (saved.title ?? "") === sent.title.trim()
    return [ours ? { ...c, copyId: uuid(), base: saved.updatedAt, sent: undefined } : { ...c, copyId: uuid() }]
  })
}

export type ShownTask = NewTabTask & { waiting?: boolean }
export type ShownNote = Omit<NewTabNote, "updatedAt"> & { updatedAt: string | null }

/** What to show: Lifo's last answer with the waiting changes on top, so an answer never undoes what was just done. */
export function applyQueue(s: Snapshot, q: Change[]) {
  let tasks: ShownTask[] = s.tasks
  let notes: ShownNote[] = s.notes
  let habits: NewTabHabit[] = s.agenda?.habits ?? []
  for (const c of q) {
    if (c.op === "add-task") {
      const p = parseQuickAdd(c.text, todayIn(s.timezone, new Date(c.at)))
      const due = p.dueDate ?? todayIn(s.timezone, new Date(c.at))
      if (due <= s.day && p.title && !tasks.some((t) => t.id === c.id))
        tasks = [...tasks, { id: c.id, title: p.title, dueDate: due, dueTime: p.dueTime, priority: p.priority ?? 0, done: false, waiting: true }]
    } else if (c.op === "set-done") tasks = tasks.map((t) => (t.id === c.id ? { ...t, done: c.done } : t))
    else if (c.op === "set-habit") habits = c.day === s.day ? habits.map((h) => (h.id === c.id ? { ...h, done: c.done } : h)) : habits
    else if (c.op === "save-note") {
      const text = { id: c.id, title: c.title, body: c.body }
      const old = notes.find((n) => n.id === c.id)
      notes = old ? notes.map((n) => (n === old ? { ...n, ...text } : n)) : [...notes, { ...text, updatedAt: c.base }]
    }
    // save-task goes to the Inbox without a date, so it isn't one of today's
  }
  return { tasks, notes, habits }
}
