import "server-only"
import { createHash, randomBytes } from "node:crypto"
import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, lte, or, sql } from "drizzle-orm"
import { db, type Tx } from "@/db"
import { allowedEmails, extensionTokens, notes, taskLists, tasks, users, userSettings } from "@/db/schema"
import { todayIn, zonedToUtc } from "./dates"
import type { Snapshot } from "./newtab"
import { displayTitle } from "./notes"

const DAY = 24 * 60 * 60_000
const hash = (code: string) => createHash("sha256").update(code).digest("hex")

/** XT-01: a new connection code. Only its hash is kept, so it can't be shown again. */
export async function createCode(userId: string, name: string) {
  const code = `lifo_nt_${randomBytes(32).toString("base64url")}`
  await db.insert(extensionTokens).values({ userId, name, tokenHash: hash(code) })
  return code
}

/** Whose code this is; null when unknown, revoked, or the account is deleted, has no PIN or is off the whitelist. */
export async function readCode(header: string | null) {
  const code = /^Bearer (lifo_nt_[\w-]{43})$/.exec(header ?? "")?.[1]
  if (!code) return null
  const [c] = await db
    .select({ id: extensionTokens.id, lastUsedAt: extensionTokens.lastUsedAt, userId: users.id, name: users.name, nickname: users.nickname })
    .from(extensionTokens)
    .innerJoin(users, eq(users.id, extensionTokens.userId))
    .innerJoin(allowedEmails, eq(allowedEmails.email, sql`lower(${users.email})`))
    .where(and(eq(extensionTokens.tokenHash, hash(code)), isNull(users.deletedAt), isNotNull(users.pinHash)))
  if (!c) return null
  if (!c.lastUsedAt || Date.now() - c.lastUsedAt.getTime() > DAY)
    await db.update(extensionTokens).set({ lastUsedAt: new Date() }).where(eq(extensionTokens.id, c.id))
  return { id: c.id, userId: c.userId, name: c.nickname ?? c.name.split(" ")[0] }
}

export async function timezoneOf(tx: Tx, userId: string) {
  const [s] = await tx.select({ tz: userSettings.timezone }).from(userSettings).where(eq(userSettings.userId, userId))
  return s?.tz ?? "Asia/Jakarta"
}

/** Overdue, due today and checked off today (as on Today), plus the notes the new tab shows. */
export async function snapshot(tx: Tx, user: { userId: string; name: string }, noteIds: string[], version: string | null): Promise<Snapshot> {
  const timezone = await timezoneOf(tx, user.userId)
  const day = todayIn(timezone)
  const rows = await tx
    .select({ id: tasks.id, title: tasks.title, dueDate: tasks.dueDate, dueTime: tasks.dueTime, priority: tasks.priority, status: tasks.status })
    .from(tasks)
    .innerJoin(taskLists, eq(taskLists.id, tasks.listId))
    .where(
      and(
        isNull(taskLists.archivedAt),
        isNull(tasks.deletedAt),
        isNull(tasks.parentTaskId),
        or(and(eq(tasks.status, "open"), lte(tasks.dueDate, day)), gte(tasks.completedAt, zonedToUtc(day, "00:00", timezone))),
      ),
    )
    .orderBy(sql`${tasks.status} = 'done'`, asc(tasks.dueDate), sql`${tasks.dueTime} asc nulls last`, asc(tasks.position))
    .limit(100)
  const shown = noteIds.length
    ? await tx
        .select({ id: notes.id, title: notes.title, body: notes.body, updatedAt: notes.updatedAt })
        .from(notes)
        .where(and(inArray(notes.id, noteIds), isNull(notes.deletedAt)))
    : []
  return {
    version,
    day,
    timezone,
    name: user.name,
    tasks: rows.map(({ status, ...t }) => ({ ...t, done: status === "done" })),
    notes: shown.map((n) => ({ ...n, updatedAt: n.updatedAt.toISOString() })),
  }
}

/** For the note picker: the latest 200. */
export async function noteChoices(tx: Tx) {
  const rows = await tx
    .select({ id: notes.id, title: notes.title, body: sql<string>`left(${notes.body}, 200)` })
    .from(notes)
    .where(isNull(notes.deletedAt))
    .orderBy(desc(notes.isPinned), desc(notes.updatedAt))
    .limit(200)
  return rows.map((n) => ({ id: n.id, title: displayTitle(n.title, n.body) }))
}
