import "server-only"
import { and, asc, eq, gte, inArray, isNotNull, isNull } from "drizzle-orm"
import type { Tx } from "@/db"
import { habitChecks, habits, notifications } from "@/db/schema"
import { addDays, todayIn, zonedToUtc } from "./dates"
import { canTick, scheduledOn } from "./habits"

const HORIZON_DAYS = 30

/** Active habits in their order, each with the days it was done since `from` (all of them without it). */
export async function habitsWithDays(tx: Tx, from?: string) {
  const rows = await tx.select().from(habits).where(isNull(habits.archivedAt)).orderBy(asc(habits.position), asc(habits.createdAt))
  const checks = rows.length
    ? await tx
        .select({ habitId: habitChecks.habitId, day: habitChecks.day })
        .from(habitChecks)
        .where(and(inArray(habitChecks.habitId, rows.map((h) => h.id)), from ? gte(habitChecks.day, from) : undefined))
    : []
  const byHabit = Map.groupBy(checks, (c) => c.habitId)
  return rows.map((h) => ({ ...h, done: (byHabit.get(h.id) ?? []).map((c) => c.day) }))
}

/** HB-05: the reminders of the next 30 days, on scheduled days that aren't done yet. The daily job tops them up. */
export async function syncHabitReminders(tx: Tx, habitId: string, tz: string) {
  await tx.delete(notifications).where(and(eq(notifications.sourceType, "habits"), eq(notifications.sourceId, habitId), isNull(notifications.sentAt)))
  const [h] = await tx.select().from(habits).where(and(eq(habits.id, habitId), isNull(habits.archivedAt), isNotNull(habits.reminderTime)))
  if (!h) return
  const now = new Date()
  const today = todayIn(tz, now)
  const [checked] = await tx.select({ day: habitChecks.day }).from(habitChecks).where(and(eq(habitChecks.habitId, habitId), eq(habitChecks.day, today)))
  const rows = Array.from({ length: HORIZON_DAYS }, (_, i) => addDays(today, i))
    .filter((d) => scheduledOn(h, d) && d !== checked?.day)
    .map((d) => ({ userId: h.userId, type: "habit" as const, sourceType: "habits", sourceId: h.id, title: h.name, body: "Not done yet today", scheduledFor: zonedToUtc(d, h.reminderTime!.slice(0, 5), tz) }))
    .filter((n) => n.scheduledFor > now)
  if (rows.length) await tx.insert(notifications).values(rows).onConflictDoNothing()
}

/** Daily job and a change of time zone. */
export async function syncAllHabitReminders(tx: Tx, tz: string) {
  for (const h of await tx.select({ id: habits.id }).from(habits).where(and(isNull(habits.archivedAt), isNotNull(habits.reminderTime)))) await syncHabitReminders(tx, h.id, tz)
}

/** HB-02: sets the state instead of flipping it, so a double tap or a retry is safe. `changed`: it wasn't like that yet. */
export async function setDone(tx: Tx, userId: string, tz: string, id: string, day: string, done: boolean): Promise<{ ok: true; changed: boolean } | { ok: false; error: string }> {
  // RLS hides other users' habits; the foreign key alone would not
  const [h] = await tx.select().from(habits).where(eq(habits.id, id))
  if (!h) return { ok: false, error: "Habit not found" }
  const today = todayIn(tz)
  if (!canTick(h, day, today)) return { ok: false, error: day > today ? "That day hasn't come yet" : day < h.startsOn ? "That is before this habit started" : "Only the last 7 days can be changed" }
  const rows = done
    ? await tx.insert(habitChecks).values({ habitId: id, userId, day }).onConflictDoNothing().returning()
    : await tx.delete(habitChecks).where(and(eq(habitChecks.habitId, id), eq(habitChecks.day, day))).returning()
  if (day === today && h.reminderTime) await syncHabitReminders(tx, id, tz)
  return { ok: true, changed: rows.length > 0 }
}
