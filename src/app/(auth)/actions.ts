"use server"

import { hash } from "@node-rs/argon2"
import { eq } from "drizzle-orm"
import { headers } from "next/headers"
import { db } from "@/db"
import { users } from "@/db/schema"
import { auth } from "@/lib/auth"
import { pinSchema } from "@/lib/pin"
import { checkPin } from "@/lib/pin-check"
import { redirect } from "next/navigation"
import { getAuthState, markUnlocked, requireSignedIn, requireUnlocked } from "@/lib/session"

import type { PinResult } from "@/lib/pin-check"

export type { PinResult }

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
  await markUnlocked(a.session.id, a.user.id)
  return { ok: true }
}

/** Unlock screen. */
export async function unlockWithPin(pin: string): Promise<PinResult> {
  const a = await requireSignedIn()
  const r = await checkPin(a.user.id, a.session.id, pin)
  if (r.ok) await markUnlocked(a.session.id, a.user.id)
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

/** AC-15: within 30 days of deleting, a Google sign-in can bring the account back (then unlock with the PIN). */
export async function restoreAccount() {
  const a = await getAuthState()
  if (!a) redirect("/sign-in")
  await db.update(users).set({ deletedAt: null }).where(eq(users.id, a.user.id))
  redirect("/unlock")
}

export async function signOutDeleted() {
  await auth.api.signOut({ headers: await headers() })
  redirect("/sign-in")
}
