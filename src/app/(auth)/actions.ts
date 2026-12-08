"use server"

import { hash, verify } from "@node-rs/argon2"
import { and, eq, isNotNull, isNull, lte, or, sql } from "drizzle-orm"
import { headers } from "next/headers"
import { db } from "@/db"
import { sessions, users } from "@/db/schema"
import { auth } from "@/lib/auth"
import { PIN_LOCK_AFTER, PIN_LOCK_MINUTES, pinFailureOutcome, pinSchema } from "@/lib/pin"
import { markUnlocked, requireSignedIn, requireUnlocked } from "@/lib/session"

export type PinResult = { ok: true } | { ok: false; error: string; signedOut?: boolean }

const hashPin = (pin: string) => hash(pin) // argon2id is the @node-rs/argon2 default

/** AC-02/05: first PIN (or after Forgot PIN). */
export async function createPin(pin: string): Promise<PinResult> {
  const a = await requireSignedIn()
  const parsed = pinSchema.safeParse(pin)
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message }
  const [u] = await db.select({ pinHash: users.pinHash }).from(users).where(eq(users.id, a.user.id))
  if (u?.pinHash) return { ok: false, error: "PIN already exists. Use Change PIN in Settings." }
  const now = new Date()
  await db
    .update(users)
    .set({ pinHash: await hashPin(pin), pinSetAt: now, pinVerifiedAt: now, pinFailedCount: 0, pinLockedUntil: null, onboardedAt: now })
    .where(eq(users.id, a.user.id))
  await markUnlocked(a.session.id)
  return { ok: true }
}

/**
 * Check the PIN on the server, per user. Each attempt is "reserved" atomically before checking
 * (the count goes up; the 5th attempt also sets a 5-minute lock), so parallel guesses
 * cannot get past the limit. A correct PIN resets the count and the lock.
 */
async function checkPin(userId: string, sessionId: string, pin: string): Promise<PinResult> {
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

/** Unlock screen. */
export async function unlockWithPin(pin: string): Promise<PinResult> {
  const a = await requireSignedIn()
  const r = await checkPin(a.user.id, a.session.id, pin)
  if (r.ok) await markUnlocked(a.session.id)
  return r
}

/** AC-04: old PIN, then new PIN (confirmed on the client). */
export async function changePin(oldPin: string, newPin: string): Promise<PinResult> {
  const { userId, sessionId } = await requireUnlocked()
  const parsed = pinSchema.safeParse(newPin)
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message }
  const r = await checkPin(userId, sessionId, oldPin)
  if (!r.ok) return r
  await db.update(users).set({ pinHash: await hashPin(newPin), pinSetAt: new Date() }).where(eq(users.id, userId))
  return { ok: true }
}

/** AC-03: mark the reset and sign out; the next Google sign-in (≤ 10 min) revokes everything. */
export async function forgotPin() {
  const a = await requireSignedIn()
  await db.update(users).set({ pinResetRequestedAt: new Date() }).where(eq(users.id, a.user.id))
  await auth.api.signOut({ headers: await headers() })
}
