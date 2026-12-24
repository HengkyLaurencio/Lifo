import "server-only"
import { eq } from "drizzle-orm"
import type { Tx } from "@/db"
import { noteLabels, notes, userSettings } from "@/db/schema"
import { labelIds } from "./labels-db"
import { isReviewed, reviewTitle } from "./review"

/** TY-19: one note per week at most. The settings row is locked, so a double tap or a second device can't add another. */
export async function markReviewed(tx: Tx, userId: string, week: string, text: string): Promise<{ ok: true; noteId?: string } | { ok: false; error: string }> {
  const [s] = await tx.select({ reviewed: userSettings.reviewedWeek }).from(userSettings).where(eq(userSettings.userId, userId)).for("update")
  if (!s) return { ok: false, error: "Something went wrong. Reload the page." }
  if (isReviewed(week, s.reviewed)) return text ? { ok: false, error: "This week was already reviewed. To keep this text, add it to a note." } : { ok: true }
  await tx.update(userSettings).set({ reviewedWeek: week }).where(eq(userSettings.userId, userId))
  if (!text) return { ok: true }
  const [n] = await tx.insert(notes).values({ userId, title: reviewTitle(week), body: text }).returning({ id: notes.id })
  await tx.insert(noteLabels).values((await labelIds(tx, userId, ["review"])).map((labelId) => ({ noteId: n.id, labelId })))
  return { ok: true, noteId: n.id }
}
