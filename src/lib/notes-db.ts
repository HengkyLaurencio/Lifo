import "server-only"
import { eq } from "drizzle-orm"
import { z } from "zod"
import type { Tx } from "@/db"
import { notes } from "@/db/schema"
import { MAX_BODY, syncOutcome } from "./notes"

export const noteInput = z.object({
  title: z.string().max(500, "Title is too long"),
  body: z.string().max(MAX_BODY, "A note holds at most 100,000 characters"),
})

/** Where an edit started, so a note changed on another device is never overwritten (OFF-05). */
export const noteVersion = z.object({
  base: z.string().max(40),
  copyId: z.uuid(),
  sent: z.array(z.object({ title: z.string(), body: z.string() })).max(3),
})

type SyncedNote = { id: string; base: string | null; copyId: string; title: string; body: string; sent?: { title: string; body: string }[] }

/**
 * XT-04, OFF-05: a note edited on the new tab, or in the editor of another device. `base` is the version it started from (null: a new note).
 * `sent`: earlier texts of this same edit that may have arrived already.
 * When the note changed or was deleted meanwhile, the server keeps its own and the sent text becomes a copy. Safe to replay.
 */
export async function syncNote(tx: Tx, userId: string, { id, base, copyId, sent = [], ...input }: SyncedNote, copyLabel = "new tab copy"): Promise<{ copied: boolean }> {
  const title = input.title.trim() || null
  const body = input.body
  const empty = !title && !body.trim()
  const [cur] = await tx.select().from(notes).where(eq(notes.id, id)).for("update")
  if (!cur && base === null) {
    if (!empty) await tx.insert(notes).values({ id, userId, title, body }).onConflictDoNothing()
    return { copied: false }
  }
  const outcome = syncOutcome(cur, { ...input, base, sent })
  if (outcome === "none") return { copied: false }
  if (outcome === "save") {
    // emptied: to Trash with its old text, as in the app (NT-01)
    await tx.update(notes).set(empty ? { deletedAt: new Date() } : { title, body, updatedAt: new Date() }).where(eq(notes.id, id))
    return { copied: false }
  }
  await tx
    .insert(notes)
    .values({ id: copyId, userId, title: `${title?.slice(0, 480) ?? "Note"} (${copyLabel})`, body })
    .onConflictDoNothing()
  return { copied: true }
}
