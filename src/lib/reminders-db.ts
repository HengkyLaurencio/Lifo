import "server-only"
import { and, eq, gte, isNotNull, isNull } from "drizzle-orm"
import type { Tx } from "@/db"
import { eventReminders, subscriptions, tasks } from "@/db/schema"
import { syncEventReminders } from "./agenda-db"
import { addDays, todayIn } from "./dates"
import { syncAllHabitReminders } from "./habits-db"
import { syncReminders } from "./subscriptions-db"
import { syncReminder } from "./todo-db"

/** The time zone changed: "9:00 AM" is now another moment, so every waiting reminder is planned again. */
export async function rescheduleReminders(tx: Tx, tz: string) {
  const due = await tx
    .select()
    .from(tasks)
    .where(and(eq(tasks.status, "open"), isNull(tasks.deletedAt), isNotNull(tasks.reminderMinutes), gte(tasks.dueDate, addDays(todayIn(tz), -1))))
  for (const t of due) await syncReminder(tx, t, tz)
  for (const s of await tx.select().from(subscriptions).where(eq(subscriptions.status, "active"))) await syncReminders(tx, s, tz)
  for (const e of await tx.selectDistinct({ id: eventReminders.eventId }).from(eventReminders)) await syncEventReminders(tx, e.id, tz)
  await syncAllHabitReminders(tx, tz)
}
