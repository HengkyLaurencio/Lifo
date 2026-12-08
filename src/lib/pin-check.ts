import "server-only"
import { verify } from "@node-rs/argon2"
import { and, eq, isNotNull, isNull, lte, or, sql } from "drizzle-orm"
import { db } from "@/db"
import { sessions, users } from "@/db/schema"
import { PIN_LOCK_AFTER, PIN_LOCK_MINUTES, pinFailureOutcome } from "@/lib/pin"

export type PinResult = { ok: true } | { ok: false; error: string; signedOut?: boolean }

/**
 * Check the PIN on the server, per user. Each attempt is "reserved" atomically before checking
 * (the count goes up; the 5th attempt also sets a 5-minute lock), so parallel guesses
 * cannot get past the limit. A correct PIN resets the count and the lock.
 */
export async function checkPin(userId: string, sessionId: string, pin: string): Promise<PinResult> {
  const [u] = await db
    .update(users)
    .set({
      pinFailedCount: sql`${users.pinFailedCount} + 1`,
      pinLockedUntil: sql`case when ${users.pinFailedCount} + 1 = ${PIN_LOCK_AFTER}
        then now() + make_interval(mins => ${PIN_LOCK_MINUTES}) else ${users.pinLockedUntil} end`,
    })
    .where(and(eq(users.id, userId), isNotNull(users.pinHash), or(isNull(users.pinLockedUntil), lte(users.pinLockedUntil, sql`now()`))))
    .returning({ pinHash: users.pinHash, attempt: users.pinFailedCount })
  if (!u) {
    const [l] = await db.select({ until: users.pinLockedUntil }).from(users).where(eq(users.id, userId))
    if (!l?.until) return { ok: false, error: "No PIN set yet." }
    const min = Math.max(1, Math.ceil((l.until.getTime() - Date.now()) / 60_000))
    return { ok: false, error: `Too many wrong attempts. Try again in ${min} minute${min === 1 ? "" : "s"}.` }
  }
  if (/^\d{6}$/.test(pin) && (await verify(u.pinHash!, pin))) {
    await db
      .update(users)
      .set({ pinFailedCount: 0, pinLockedUntil: null, pinVerifiedAt: new Date() })
      .where(eq(users.id, userId))
    return { ok: true }
  }
  const r = pinFailureOutcome(u.attempt)
  if (r.endSession) {
    await db.update(users).set({ pinFailedCount: 0, pinLockedUntil: null }).where(eq(users.id, userId))
    await db.delete(sessions).where(eq(sessions.id, sessionId))
    return { ok: false, error: r.message, signedOut: true }
  }
  return { ok: false, error: r.message }
}
