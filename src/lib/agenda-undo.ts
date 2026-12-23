import { createHmac, timingSafeEqual } from "node:crypto"
import type { eventExceptions, eventReminders, events } from "@/db/schema"

type EventException = typeof eventExceptions.$inferSelect

/** AGD-05: what deleting an event took away, enough to put it back. */
export type EventUndo =
  | { kind: "this"; eventId: string; originalStart: Date; was: EventException | null }
  /** `cut`: the end date the deletion gave the series; `until`: the one it had. */
  | { kind: "following"; eventId: string; cut: string; until: string | null; exceptions: EventException[] }
  | {
      kind: "all"
      event: typeof events.$inferSelect
      exceptions: EventException[]
      reminders: (typeof eventReminders.$inferSelect)[]
      noteIds: string[]
      taskIds: string[]
    }

function mac(userId: string, body: string) {
  const secret = process.env.BETTER_AUTH_SECRET
  if (!secret) throw new Error("BETTER_AUTH_SECRET is not set")
  return createHmac("sha256", secret).update(`lifo-event-undo:${userId}:${body}`).digest("base64url")
}

/** The browser holds the deleted event until Undo; signed, so only what the server wrote for this user comes back. */
export function signUndo(userId: string, undo: EventUndo) {
  const body = Buffer.from(JSON.stringify(undo)).toString("base64url")
  return `${body}.${mac(userId, body)}`
}

export function readUndo(userId: string, token: unknown): EventUndo | null {
  if (typeof token !== "string") return null
  const [body, sig] = token.split(".")
  if (!body || !sig) return null
  const want = Buffer.from(mac(userId, body))
  const got = Buffer.from(sig)
  if (got.length !== want.length || !timingSafeEqual(got, want)) return null
  // the columns that hold an instant: startsAt, originalStart, createdAt, …
  return JSON.parse(Buffer.from(body, "base64url").toString("utf8"), (k, v) => (typeof v === "string" && /(At|Start)$/.test(k) ? new Date(v) : v))
}
