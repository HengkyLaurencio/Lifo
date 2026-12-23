import "server-only"
import { eq } from "drizzle-orm"
import { headers } from "next/headers"
import { redirect } from "next/navigation"
import { after } from "next/server"
import { cache } from "react"
import { db } from "@/db"
import { passkeys, sessions, users } from "@/db/schema"
import { lockState, PIN_REQUIRED_EVERY_MS } from "@/lib/pin"
import { auth } from "@/lib/auth"
import { PATH_HEADER, unlockHref } from "@/lib/return-path"
import { markActive } from "@/lib/send-gate"
import { recordUsageFor } from "@/lib/usage"

/** Better Auth session + Lifo lock state. null = signed out. Cached per request. */
export const getAuthState = cache(async () => {
  const s = await auth.api.getSession({ headers: await headers() })
  if (!s) return null
  const [row] = await db
    .select({
      unlockedAt: sessions.unlockedAt,
      lastSeenAt: sessions.lastSeenAt,
      pinHash: users.pinHash,
      nickname: users.nickname,
      deletedAt: users.deletedAt,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(eq(sessions.id, s.session.id))
  if (!row) return null
  const state = lockState({ hasPin: !!row.pinHash, unlockedAt: row.unlockedAt, lastSeenAt: row.lastSeenAt, now: new Date() })
  return { user: { ...s.user, nickname: row.nickname }, session: s.session, lastSeenAt: row.lastSeenAt, state, deletedAt: row.deletedAt }
})

export type AuthState = NonNullable<Awaited<ReturnType<typeof getAuthState>>>

/** Record activity (throttled to 15s) so the session stays unlocked while in use. */
export async function touch(a: AuthState) {
  if (a.lastSeenAt && Date.now() - a.lastSeenAt.getTime() < 15_000) return
  await db.update(sessions).set({ lastSeenAt: new Date() }).where(eq(sessions.id, a.session.id))
}

/** Every unlock is one "app opened" (AC-24). */
export async function markUnlocked(sessionId: string, userId: string) {
  const now = new Date()
  await db.update(sessions).set({ unlockedAt: now, lastSeenAt: now, unlockChallenge: null }).where(eq(sessions.id, sessionId))
  await recordUsageFor(userId, "app_opened")
}

export async function markLocked(sessionId: string) {
  await db.update(sessions).set({ unlockedAt: null }).where(eq(sessions.id, sessionId))
}

/** Any page or action may create or move a notification: the send job looks again after the response. Once per request. */
const noteActivity = cache(() => after(markActive))

/**
 * Required in every layout/page/action that reads or writes user data.
 * Signed out → /sign-in, deleted account → /restore, no PIN yet → /create-pin, locked → /unlock.
 */
export async function requireUnlocked() {
  const a = await getAuthState()
  if (!a) redirect("/sign-in")
  if (a.deletedAt) redirect("/restore")
  if (a.state === "no-pin") redirect("/create-pin")
  if (a.state === "locked") redirect(unlockHref((await headers()).get(PATH_HEADER)))
  await touch(a)
  noteActivity()
  return { userId: a.user.id, sessionId: a.session.id, user: a.user }
}

/** This device (session) has biometrics enabled and the PIN was typed ≤ 7 days ago. */
export async function biometricAvailable(sessionId: string) {
  const [row] = await db
    .select({ pinVerifiedAt: users.pinVerifiedAt })
    .from(passkeys)
    .innerJoin(users, eq(users.id, passkeys.userId))
    .where(eq(passkeys.sessionId, sessionId))
    .limit(1)
  return !!row?.pinVerifiedAt && Date.now() - row.pinVerifiedAt.getTime() <= PIN_REQUIRED_EVERY_MS
}

/** For the unlock/create-PIN screens: a Google sign-in is enough. */
export async function requireSignedIn() {
  const a = await getAuthState()
  if (!a) redirect("/sign-in")
  if (a.deletedAt) redirect("/restore")
  return a
}
