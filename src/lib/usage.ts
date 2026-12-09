import "server-only"
import { eq } from "drizzle-orm"
import { type Tx, withUser } from "@/db"
import { type UsageEvent, usageEvents, userSettings } from "@/db/schema"

/** AC-24: store one usage event (no content), unless the user turned them off. Never fails the caller. */
export async function recordUsage(tx: Tx, userId: string, name: UsageEvent, props?: Record<string, string | number>) {
  try {
    const [s] = await tx.select({ on: userSettings.usageEventsEnabled }).from(userSettings).where(eq(userSettings.userId, userId))
    if (s && !s.on) return
    await tx.insert(usageEvents).values({ userId, name, props })
  } catch (e) {
    console.error("usage event", name, e)
  }
}

export const recordUsageFor = (userId: string, name: UsageEvent, props?: Record<string, string | number>) =>
  withUser(userId, (tx) => recordUsage(tx, userId, name, props))
