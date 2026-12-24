"use server"

import { z } from "zod"
import { withUser } from "@/db"
import { todayIn } from "@/lib/dates"
import { MAX_BODY } from "@/lib/notes"
import { refresh } from "@/lib/refresh"
import { reviewWeek } from "@/lib/review"
import { markReviewed } from "@/lib/review-db"
import { requireUnlocked } from "@/lib/session"
import { getSettings } from "@/lib/settings"

/** TY-19: `week` is the one the page showed. */
export async function finishReview(week: string, text: string): Promise<{ ok: true; noteId?: string } | { ok: false; error: string }> {
  const { userId } = await requireUnlocked()
  const { timezone, weekStart } = await getSettings(userId)
  const v = z.string().trim().max(MAX_BODY, "The text is too long").safeParse(text)
  if (!v.success) return { ok: false, error: v.error.issues[0].message }
  if (week !== reviewWeek(todayIn(timezone), weekStart)) return { ok: false, error: "This page is from an earlier week. Reload it; your text is kept." }
  const r = await withUser(userId, (tx) => markReviewed(tx, userId, week, v.data))
  if (r.ok) refresh()
  return r
}
