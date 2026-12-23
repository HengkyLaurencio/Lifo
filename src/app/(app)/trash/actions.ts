"use server"

import { and, eq, isNotNull } from "drizzle-orm"
import { refresh } from "@/lib/refresh"
import { z } from "zod"
import { withUser } from "@/db"
import { notes, tasks, transactions } from "@/db/schema"
import { requireUnlocked } from "@/lib/session"

const TABLES = { task: tasks, transaction: transactions, note: notes }
const input = z.object({ kind: z.enum(["task", "transaction", "note"]), id: z.uuid() })

/** AC-23: delete one item in Trash for good (only items already in Trash). */
export async function deleteForever(kind: string, id: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const { userId } = await requireUnlocked()
  const v = input.safeParse({ kind, id })
  if (!v.success) return { ok: false, error: "Item not found" }
  const t = TABLES[v.data.kind]
  const gone = await withUser(userId, (tx) => tx.delete(t).where(and(eq(t.id, v.data.id), isNotNull(t.deletedAt))).returning({ id: t.id }))
  if (!gone.length) return { ok: false, error: "Item not found" }
  refresh()
  return { ok: true }
}
