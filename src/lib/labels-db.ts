import "server-only"
import { inArray, sql } from "drizzle-orm"
import type { Tx } from "@/db"
import { labels } from "@/db/schema"

/** Label names → ids, creating the missing ones (TD-09/NT-07: one label set shared by Todo and Notes). */
export async function labelIds(tx: Tx, userId: string, names: string[]) {
  const wanted = [...new Map(names.map((n) => n.trim().replace(/^#/, "")).filter(Boolean).map((n) => [n.toLowerCase(), n])).values()]
  if (!wanted.length) return []
  await tx
    .insert(labels)
    .values(wanted.map((name) => ({ userId, name })))
    .onConflictDoNothing()
  const rows = await tx
    .select({ id: labels.id })
    .from(labels)
    .where(inArray(sql`lower(${labels.name})`, wanted.map((n) => n.toLowerCase())))
  return rows.map((r) => r.id)
}
