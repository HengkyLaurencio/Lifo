import "server-only"
import { and, count, inArray, isNull, lte } from "drizzle-orm"
import { cache } from "react"
import { withUser } from "@/db"
import { notifications, NOTIFY_TYPES, type NotifyType } from "@/db/schema"
import { getSettings } from "./settings"

/** AC-09: notifications whose time has come, for the types the user keeps on (AC-10). */
export function shown(prefs: Record<NotifyType, boolean>) {
  return and(
    lte(notifications.scheduledFor, new Date()),
    inArray(
      notifications.type,
      NOTIFY_TYPES.filter((t) => prefs[t] !== false),
    ),
  )
}

export const unreadCount = cache(async (userId: string) => {
  const { notifyPrefs } = await getSettings(userId)
  const [r] = await withUser(userId, (tx) =>
    tx
      .select({ n: count() })
      .from(notifications)
      .where(and(shown(notifyPrefs), isNull(notifications.readAt))),
  )
  return r.n
})
