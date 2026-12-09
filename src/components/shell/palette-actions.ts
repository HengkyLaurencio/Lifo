"use server"

import { todayIn } from "@/lib/dates"
import { searchAll } from "@/lib/search"
import { requireUnlocked } from "@/lib/session"
import { getSettings } from "@/lib/settings"

/** AC-19: search results for the command palette, flattened. */
export async function paletteSearch(q: string) {
  const { userId } = await requireUnlocked()
  const { timezone } = await getSettings(userId)
  if (typeof q !== "string" || q.trim().length < 2) return []
  const groups = await searchAll(userId, q, todayIn(timezone), timezone)
  return groups.flatMap((g) => g.hits.slice(0, 3).map((h) => ({ group: g.label, href: h.href, title: h.title, meta: h.meta, key: `${g.label}:${h.key}` })))
}
