"use server"

import { and, eq, isNotNull, isNull, sql } from "drizzle-orm"
import { refresh } from "next/cache"
import { z } from "zod"
import { withUser } from "@/db"
import { events, noteImages, noteLabels, notes } from "@/db/schema"
import { labelIds } from "@/lib/labels-db"
import { MAX_BODY, NOTE_TEMPLATES } from "@/lib/notes"
import { requireUnlocked } from "@/lib/session"
import { firstIssue } from "@/lib/result"

type Result = { ok: true } | { ok: false; error: string; field?: string }

const noteInput = z.object({
  title: z.string().max(500, "Title is too long"),
  body: z.string().max(MAX_BODY, "A note holds at most 100,000 characters"),
})

/**
 * NT-01 autosave. A new note is created on its first non-empty save (an empty note is never stored);
 * an existing note that is emptied goes to Trash, so nothing is lost.
 * `editedAt` (an offline draft's time): last write wins, so a newer server copy is kept.
 */
export async function saveNote(
  id: string | null,
  input: z.input<typeof noteInput>,
  editedAt?: number,
): Promise<Result & { id?: string; savedAt?: string; stale?: true }> {
  const { userId } = await requireUnlocked()
  const v = noteInput.safeParse(input)
  if (!v.success) return firstIssue(v.error)
  if (id && !z.uuid().safeParse(id).success) return { ok: false, error: "Note not found" }
  const title = v.data.title.trim() || null
  const body = v.data.body
  const empty = !title && !body.trim()
  return withUser(userId, async (tx) => {
    if (!id) {
      if (empty) return { ok: true }
      const [n] = await tx.insert(notes).values({ userId, title, body }).returning({ id: notes.id, updatedAt: notes.updatedAt })
      return { ok: true, id: n.id, savedAt: n.updatedAt.toISOString() }
    }
    if (typeof editedAt === "number") {
      const [cur] = await tx.select({ updatedAt: notes.updatedAt }).from(notes).where(and(eq(notes.id, id), isNull(notes.deletedAt)))
      if (cur && cur.updatedAt.getTime() > editedAt) return { ok: true, id, savedAt: cur.updatedAt.toISOString(), stale: true }
    }
    const [n] = await tx
      .update(notes)
      .set(empty ? { deletedAt: new Date() } : { title, body, updatedAt: new Date() })
      .where(and(eq(notes.id, id), isNull(notes.deletedAt)))
      .returning({ id: notes.id, updatedAt: notes.updatedAt })
    if (!n) return { ok: false, error: "This note was deleted" }
    return { ok: true, id: n.id, savedAt: n.updatedAt.toISOString() }
  })
}

/** NT-04 */
export async function setNotePinned(id: string, pinned: boolean): Promise<Result> {
  const { userId } = await requireUnlocked()
  // pinning is not an edit: keep the "last edited" order
  await withUser(userId, (tx) => tx.update(notes).set({ isPinned: pinned, updatedAt: sql`${notes.updatedAt}` }).where(eq(notes.id, id)))
  refresh()
  return { ok: true }
}

/** NT-06: Trash keeps the note (with its labels and event link) for 30 days; the cleanup job purges it. */
export async function setNoteDeleted(id: string, deleted: boolean): Promise<Result> {
  const { userId } = await requireUnlocked()
  const [n] = await withUser(userId, (tx) =>
    tx
      .update(notes)
      .set({ deletedAt: deleted ? new Date() : null, updatedAt: sql`${notes.updatedAt}` })
      .where(and(eq(notes.id, id), deleted ? isNull(notes.deletedAt) : isNotNull(notes.deletedAt)))
      .returning({ id: notes.id }),
  )
  if (!n) return { ok: false, error: "Note not found" }
  refresh()
  return { ok: true }
}

/** AG-09 / NT-09: a note written from an event keeps the link; its title is "Event · Dec 8". */
export async function createEventNote(eventId: string, title: string): Promise<Result & { id?: string }> {
  const { userId } = await requireUnlocked()
  const v = z.object({ eventId: z.uuid(), title: z.string().trim().min(1).max(500) }).safeParse({ eventId, title })
  if (!v.success) return { ok: false, error: "Event not found" }
  return withUser(userId, async (tx) => {
    // RLS hides other users' events; the FK check alone would not
    const [e] = await tx.select({ id: events.id }).from(events).where(eq(events.id, v.data.eventId))
    if (!e) return { ok: false, error: "Event not found" }
    const [n] = await tx
      .insert(notes)
      .values({ userId, title: v.data.title, body: NOTE_TEMPLATES.meeting, eventId: e.id })
      .returning({ id: notes.id })
    return { ok: true, id: n.id }
  })
}

/** NT-07: the note's labels (shared with Todo), by name. */
export async function setNoteLabels(id: string, names: string[]): Promise<Result> {
  const { userId } = await requireUnlocked()
  const v = z
    .object({ id: z.uuid(), names: z.array(z.string().trim().min(1).max(30, "Labels have at most 30 characters")).max(10, "At most 10 labels") })
    .safeParse({ id, names })
  if (!v.success) return firstIssue(v.error)
  return withUser(userId, async (tx) => {
    const [n] = await tx.select({ id: notes.id }).from(notes).where(eq(notes.id, v.data.id))
    if (!n) return { ok: false, error: "Note not found" }
    await tx.delete(noteLabels).where(eq(noteLabels.noteId, n.id))
    const ids = await labelIds(tx, userId, v.data.names)
    if (ids.length) await tx.insert(noteLabels).values(ids.map((labelId) => ({ noteId: n.id, labelId })))
    refresh()
    return { ok: true }
  })
}

/** NT-10: card color. Not an edit: the "last edited" order stays. */
export async function setNoteTone(id: string, tone: string): Promise<Result> {
  const { userId } = await requireUnlocked()
  const v = z.enum(["none", "brand", "peach"]).safeParse(tone)
  if (!v.success) return { ok: false, error: "Pick a color" }
  await withUser(userId, (tx) => tx.update(notes).set({ tone: v.data, updatedAt: sql`${notes.updatedAt}` }).where(eq(notes.id, id)))
  refresh()
  return { ok: true }
}

/** NT-11: store a photo for a note (resized on the device); the editor puts its markdown in the body. */
export async function addNoteImage(noteId: string, dataUrl: string): Promise<Result & { id?: string }> {
  const { userId } = await requireUnlocked()
  if (!z.uuid().safeParse(noteId).success) return { ok: false, error: "Note not found" }
  if (dataUrl.length > 700_000 || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(dataUrl)) return { ok: false, error: "That photo can't be added" }
  return withUser(userId, async (tx) => {
    const [n] = await tx.select({ id: notes.id }).from(notes).where(and(eq(notes.id, noteId), isNull(notes.deletedAt)))
    if (!n) return { ok: false, error: "Note not found" }
    const [img] = await tx.insert(noteImages).values({ userId, noteId, data: dataUrl }).returning({ id: noteImages.id })
    return { ok: true, id: img.id }
  })
}
