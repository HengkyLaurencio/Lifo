"use server"

import { asc, desc } from "drizzle-orm"
import { withUser } from "@/db"
import { calendars } from "@/db/schema"
import { newEventForm } from "@/lib/agenda"
import { todayIn } from "@/lib/dates"
import { formOptions } from "@/lib/finance-db"
import { requireUnlocked } from "@/lib/session"
import { getSettings } from "@/lib/settings"

/** TY-09: what the FAB's event and transaction forms need, loaded when they open (no page change). */
export async function quickAddData() {
  const { userId } = await requireUnlocked()
  const { timezone: tz } = await getSettings(userId)
  const now = new Date()
  const today = todayIn(tz, now)
  return withUser(userId, async (tx) => {
    const cals = await tx.select().from(calendars).orderBy(desc(calendars.isDefault), asc(calendars.createdAt))
    return {
      today,
      options: await formOptions(tx),
      calendars: cals.map((c) => ({ id: c.id, name: c.name, tone: c.tone, isDefault: c.isDefault, isVisible: c.isVisible })),
      event: newEventForm(cals[0]?.id ?? "", today, today, now, tz),
    }
  })
}
