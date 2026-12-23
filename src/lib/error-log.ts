import { desc, gt, lt, sql } from "drizzle-orm"
import { db } from "@/db"
import { errorLog } from "@/db/schema"
import { errorFacts } from "./error-facts"

const DAY = 86_400_000
const SHOWN_DAYS = 30

/** QLT-01: counts a server error, one row per day, place and kind. Never fails the caller. */
export async function logError(kind: string, route: string, err: unknown) {
  try {
    const { name, code, digest } = errorFacts(err)
    await db
      .insert(errorLog)
      .values({ day: new Date().toISOString().slice(0, 10), kind, route, name, code, digest })
      .onConflictDoUpdate({
        target: [errorLog.day, errorLog.kind, errorLog.route, errorLog.name, errorLog.code],
        set: { count: sql`${errorLog.count} + 1`, digest, lastAt: new Date() },
      })
  } catch (e) {
    console.error("error log", errorFacts(e))
  }
}

/** The last 30 days, newest first. */
export const recentErrors = () =>
  db
    .select()
    .from(errorLog)
    .where(gt(errorLog.lastAt, new Date(Date.now() - SHOWN_DAYS * DAY)))
    .orderBy(desc(errorLog.lastAt))
    .limit(20)

export const purgeErrors = (before: Date) => db.delete(errorLog).where(lt(errorLog.lastAt, before))
