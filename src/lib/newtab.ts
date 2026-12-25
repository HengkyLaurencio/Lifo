// The contract between /api/newtab and the browser extension (extension/). Shared by both, so no server code here.
import { z } from "zod"
import { todayIn } from "./dates"

export const MAX_SENT = 3
/** As in Lifo's own task form. */
export const MAX_TASK_NOTES = 10_000
/** What the answer should hold. `agenda`: today's events and habits too (XT-13); versions before 1.1 never send it. */
const wants = { noteIds: z.array(z.uuid()).max(10), agenda: z.boolean().optional() }

export const newTabRequest = z.discriminatedUnion("op", [
  z.object({ op: z.literal("sync"), version: z.string().nullable(), day: z.string(), timezone: z.string(), force: z.boolean().optional(), ...wants }),
  z.object({ op: z.literal("add-task"), id: z.uuid(), at: z.number().int(), text: z.string().max(600), ...wants }),
  // XT-11: text from a web page, saved as it is
  z.object({ op: z.literal("save-task"), id: z.uuid(), title: z.string().trim().min(1).max(500), notes: z.string().max(MAX_TASK_NOTES), ...wants }),
  z.object({ op: z.literal("set-done"), id: z.uuid(), done: z.boolean(), ...wants }),
  z.object({ op: z.literal("set-habit"), id: z.uuid(), day: z.iso.date(), done: z.boolean(), ...wants }),
  z.object({
    op: z.literal("save-note"),
    id: z.uuid(),
    base: z.iso.datetime().nullable(),
    copyId: z.uuid(),
    title: z.string(),
    body: z.string(),
    /** texts sent before whose answer never arrived (the page was closed): if Lifo holds one of them, nobody else edited */
    sent: z.array(z.object({ title: z.string(), body: z.string() })).max(MAX_SENT).optional(),
    ...wants,
  }),
  z.object({ op: z.literal("list-notes") }),
  z.object({ op: z.literal("disconnect") }),
])
export type NewTabRequest = z.infer<typeof newTabRequest>

export type NewTabTask = { id: string; title: string; dueDate: string | null; dueTime: string | null; priority: number; done: boolean }
export type NewTabNote = { id: string; title: string | null; body: string; updatedAt: string }
export type NewTabEvent = { title: string; start: string; end: string; allDay: boolean }
export type NewTabHabit = { id: string; name: string; done: boolean }
export type Snapshot = {
  /** the activity marker this was read at; null = unknown, so always read again */
  version: string | null
  day: string
  timezone: string
  name: string
  tasks: NewTabTask[]
  notes: NewTabNote[]
  /** XT-13: only when asked for; null = this connection doesn't allow it */
  agenda?: { events: NewTabEvent[]; habits: NewTabHabit[] } | null
  /** save-note: the note had changed, so this text was saved as a copy */
  copied?: boolean
}

/** The database can stay asleep: no activity since `version`, and the same day in the account's time zone. */
export function isUnchanged(r: { version: string | null; day: string; timezone: string; force?: boolean }, active: string | null, now = new Date()) {
  if (r.force || !active || r.version !== active) return false
  try {
    return todayIn(r.timezone, now) === r.day
  } catch {
    return false // unknown time zone
  }
}
