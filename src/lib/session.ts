import "server-only"
import { eq } from "drizzle-orm"
import { headers } from "next/headers"
import { redirect } from "next/navigation"
import { cache } from "react"
import { db } from "@/db"
import { passkeys, sessions, users } from "@/db/schema"
import { lockState, PIN_REQUIRED_EVERY_MS } from "@/lib/pin"
import { auth } from "@/lib/auth"

/** Sesi Better Auth + status kunci Lifo. null = belum masuk. Di-cache per request. */
export const getAuthState = cache(async () => {
  const s = await auth.api.getSession({ headers: await headers() })
  if (!s) return null
  const [row] = await db
    .select({
      unlockedAt: sessions.unlockedAt,
      lastSeenAt: sessions.lastSeenAt,
      pinHash: users.pinHash,
      nickname: users.nickname,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(eq(sessions.id, s.session.id))
  if (!row) return null
  const state = lockState({ hasPin: !!row.pinHash, unlockedAt: row.unlockedAt, lastSeenAt: row.lastSeenAt, now: new Date() })
  return { user: { ...s.user, nickname: row.nickname }, session: s.session, lastSeenAt: row.lastSeenAt, state }
})

export type AuthState = NonNullable<Awaited<ReturnType<typeof getAuthState>>>

/** Catat aktivitas (throttle 15 dtk) agar sesi tetap terbuka selama dipakai. */
export async function touch(a: AuthState) {
  if (a.lastSeenAt && Date.now() - a.lastSeenAt.getTime() < 15_000) return
  await db.update(sessions).set({ lastSeenAt: new Date() }).where(eq(sessions.id, a.session.id))
}

export async function markUnlocked(sessionId: string) {
  const now = new Date()
  await db.update(sessions).set({ unlockedAt: now, lastSeenAt: now, unlockChallenge: null }).where(eq(sessions.id, sessionId))
}

export async function markLocked(sessionId: string) {
  await db.update(sessions).set({ unlockedAt: null }).where(eq(sessions.id, sessionId))
}

/**
 * Wajib di setiap layout/halaman/aksi yang membaca atau menulis data pengguna.
 * Belum masuk → /masuk, belum ada PIN → /buat-pin, terkunci → /kunci.
 */
export async function requireUnlocked() {
  const a = await getAuthState()
  if (!a) redirect("/masuk")
  if (a.state === "no-pin") redirect("/buat-pin")
  if (a.state === "locked") redirect("/kunci")
  await touch(a)
  return { userId: a.user.id, sessionId: a.session.id, user: a.user }
}

/** Perangkat (sesi) ini punya biometrik aktif dan PIN diketik ≤ 7 hari lalu. */
export async function biometricAvailable(sessionId: string) {
  const [row] = await db
    .select({ pinVerifiedAt: users.pinVerifiedAt })
    .from(passkeys)
    .innerJoin(users, eq(users.id, passkeys.userId))
    .where(eq(passkeys.sessionId, sessionId))
    .limit(1)
  return !!row?.pinVerifiedAt && Date.now() - row.pinVerifiedAt.getTime() <= PIN_REQUIRED_EVERY_MS
}

/** Untuk layar kunci/buat PIN: cukup sudah masuk Google. */
export async function requireSignedIn() {
  const a = await getAuthState()
  if (!a) redirect("/masuk")
  return a
}
