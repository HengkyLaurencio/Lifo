import "server-only"
import { and, desc, eq, sql } from "drizzle-orm"
import { withUser } from "@/db"
import { aiActions, aiUsage, userAiKeys } from "@/db/schema"

/** Settings → Assistant: key status, today's requests, the last confirmed actions (AI-06). */
export async function aiStatus(userId: string, today: string) {
  return withUser(userId, async (tx) => {
    const [k] = await tx.select({ last4: userAiKeys.last4, failedAt: userAiKeys.failedAt }).from(userAiKeys).where(eq(userAiKeys.userId, userId))
    const [u] = await tx.select({ n: aiUsage.requests }).from(aiUsage).where(and(eq(aiUsage.userId, userId), eq(aiUsage.day, today)))
    const log = await tx
      .select({ id: aiActions.id, summary: aiActions.summary, status: aiActions.status, at: aiActions.confirmedAt })
      .from(aiActions)
      .where(sql`${aiActions.status} <> 'proposed'`)
      .orderBy(desc(aiActions.confirmedAt))
      .limit(20)
    return { last4: k?.last4 ?? null, failing: !!k?.failedAt, requestsToday: u?.n ?? 0, log: log.map((l) => ({ ...l, at: l.at?.toISOString() ?? null })) }
  })
}

