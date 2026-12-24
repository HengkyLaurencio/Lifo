"use server"

import { asc, desc, isNull, sql } from "drizzle-orm"
import { withUser } from "@/db"
import { calendars, labels, taskLists, wallets } from "@/db/schema"
import { canAddTo, newEventForm } from "@/lib/agenda"
import { todayIn } from "@/lib/dates"
import { formOptions } from "@/lib/finance-db"
import { requireUnlocked } from "@/lib/session"
import { getSettings } from "@/lib/settings"
import { recordUsageFor } from "@/lib/usage"
import { z } from "zod"

/** TY-09: what the FAB's task, event and transaction forms need, loaded when they open (no page change). */
export async function quickAddData() {
  const { userId } = await requireUnlocked()
  const { timezone: tz } = await getSettings(userId)
  const now = new Date()
  const today = todayIn(tz, now)
  return withUser(userId, async (tx) => {
    const cals = (await tx.select().from(calendars).orderBy(desc(calendars.isDefault), asc(calendars.createdAt))).filter(canAddTo)
    return {
      today,
      options: await formOptions(tx),
      // CX-06: the + sheet picks cash for expenses, a bank account for income
      walletTypes: Object.fromEntries(
        (await tx.select({ id: wallets.id, type: wallets.type }).from(wallets).where(isNull(wallets.archivedAt))).map((w) => [w.id, w.type]),
      ),
      calendars: cals.map((c) => ({ id: c.id, name: c.name, tone: c.tone, isDefault: c.isDefault, isVisible: c.isVisible })),
      event: newEventForm(cals[0]?.id ?? "", today, today, now, tz),
      task: {
        today,
        lists: (await tx.select().from(taskLists).orderBy(desc(taskLists.isInbox), asc(taskLists.position))).map((l) => ({
          id: l.id,
          name: l.name,
          isInbox: l.isInbox,
          archived: !!l.archivedAt,
        })),
        labels: (await tx.select({ name: labels.name }).from(labels).orderBy(sql`lower(${labels.name})`)).map((l) => l.name),
      },
    }
  })
}

const captureInput = z.object({ kind: z.enum(["task", "transaction", "event", "note"]), ms: z.number().int().min(0).max(3_600_000) })

/** AC-24: one capture saved from the + button, with the time from the tap (capture-speed metric). */
export async function trackCapture(kind: string, ms: number) {
  const { userId } = await requireUnlocked()
  const p = captureInput.safeParse({ kind, ms: Math.round(ms) })
  if (p.success) await recordUsageFor(userId, "capture_saved", p.data)
}
