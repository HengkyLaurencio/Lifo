"use server"

import { and, asc, eq, isNull, sql } from "drizzle-orm"
import { z } from "zod"
import { withUser } from "@/db"
import { habits, notifications } from "@/db/schema"
import { todayIn } from "@/lib/dates"
import { setDone, syncHabitReminders } from "@/lib/habits-db"
import { refresh } from "@/lib/refresh"
import { WEEKDAYS } from "@/lib/repeat"
import { firstIssue } from "@/lib/result"
import { requireUnlocked } from "@/lib/session"
import { getSettings } from "@/lib/settings"
import { moveItem } from "@/lib/todo"

type Result = { ok: true } | { ok: false; error: string; field?: string }
const notFound = { ok: false as const, error: "Habit not found" }

async function context() {
  const { userId } = await requireUnlocked()
  const { timezone } = await getSettings(userId)
  return { userId, tz: timezone }
}

const habitInput = z.object({
  name: z.string().trim().min(1, "Add a name").max(80, "At most 80 characters"),
  days: z.array(z.enum(WEEKDAYS)).min(1, "Pick at least one day").max(7),
  tone: z.enum(["brand", "peach"]),
  reminderTime: z.union([z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Pick a time"), z.literal("")]).transform((v) => v || null),
})
export type HabitInput = z.input<typeof habitInput>

/** HB-01: `id` null adds one, starting today. */
export async function saveHabit(id: string | null, input: HabitInput): Promise<Result> {
  const { userId, tz } = await context()
  const v = habitInput.safeParse(input)
  if (!v.success) return firstIssue(v.error)
  if (id && !z.uuid().safeParse(id).success) return notFound
  const row = { ...v.data, days: WEEKDAYS.filter((d) => v.data.days.includes(d)) }
  return withUser(userId, async (tx) => {
    const [h] = id
      ? await tx.update(habits).set(row).where(eq(habits.id, id)).returning({ id: habits.id })
      : await tx
          .insert(habits)
          .values({ userId, ...row, startsOn: todayIn(tz), position: sql`(select coalesce(max(position), -1) + 1 from habits)` })
          .returning({ id: habits.id })
    if (!h) return notFound
    await syncHabitReminders(tx, h.id, tz)
    refresh()
    return { ok: true }
  })
}

export async function moveHabit(id: string, by: 1 | -1): Promise<Result> {
  const { userId } = await context()
  return withUser(userId, async (tx) => {
    const order = (await tx.select({ id: habits.id }).from(habits).where(isNull(habits.archivedAt)).orderBy(asc(habits.position), asc(habits.createdAt)).for("update")).map((h) => h.id)
    const from = order.indexOf(id)
    const to = from + Math.sign(by)
    if (from < 0) return notFound
    if (to >= 0 && to < order.length) for (const [position, h] of moveItem(order, from, to).entries()) await tx.update(habits).set({ position }).where(eq(habits.id, h))
    refresh()
    return { ok: true }
  })
}

/** Archiving keeps the history. */
export async function archiveHabit(id: string, archived: boolean): Promise<Result> {
  const { userId, tz } = await context()
  if (!z.uuid().safeParse(id).success) return notFound
  return withUser(userId, async (tx) => {
    const [h] = await tx.update(habits).set({ archivedAt: archived ? new Date() : null }).where(eq(habits.id, id)).returning({ id: habits.id })
    if (!h) return notFound
    await syncHabitReminders(tx, id, tz)
    refresh()
    return { ok: true }
  })
}

/** For good, with its history (confirmed in the UI). */
export async function deleteHabit(id: string): Promise<Result> {
  const { userId } = await context()
  if (!z.uuid().safeParse(id).success) return notFound
  return withUser(userId, async (tx) => {
    const [h] = await tx.delete(habits).where(eq(habits.id, id)).returning({ id: habits.id })
    if (!h) return notFound
    await tx.delete(notifications).where(and(eq(notifications.sourceType, "habits"), eq(notifications.sourceId, id)))
    refresh()
    return { ok: true }
  })
}

export async function setHabitDone(id: string, day: string, done: boolean): Promise<{ ok: true; changed: boolean } | { ok: false; error: string }> {
  const { userId, tz } = await context()
  if (!z.uuid().safeParse(id).success || !z.iso.date().safeParse(day).success) return notFound
  const r = await withUser(userId, (tx) => setDone(tx, userId, tz, id, day, !!done))
  if (r.ok) refresh()
  return r
}
