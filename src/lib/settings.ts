import "server-only"
import { eq } from "drizzle-orm"
import { cache } from "react"
import { withUser } from "@/db"
import { userSettings } from "@/db/schema"

/** User settings (created at sign-up; falls back to defaults if missing). */
export const getSettings = cache(async (userId: string) => {
  const [s] = await withUser(userId, (tx) => tx.select().from(userSettings).where(eq(userSettings.userId, userId)))
  return (
    s ?? {
      theme: "auto",
      timezone: "Asia/Jakarta",
      weekStart: 1,
      quietStart: "22:00:00",
      quietEnd: "06:00:00",
      notifyPrefs: { task: true, event: true, subscription: true, budget: true, summary: true, credit_card: true, debt: true, habit: true, backup: true },
      weeklyTaskTarget: 80,
      dailySummaryTime: "21:00:00",
      hideBalance: false,
      aiEnabled: false,
      aiConsentedAt: null,
      weeklyGoalKind: "tasks" as const,
      weeklyGoalRefId: null,
      todayLayout: null,
      usageEventsEnabled: true,
      sampleData: null,
      reviewedWeek: null,
    }
  )
})
