"use server"

import { and, eq, ne } from "drizzle-orm"
import { refresh } from "next/cache"
import { z } from "zod"
import { withUser, db } from "@/db"
import { passkeys, sessions, userSettings, users } from "@/db/schema"
import { requireUnlocked } from "@/lib/session"

type Result = { ok: true } | { ok: false; error: string }

/** AK-06 */
export async function updateNickname(nickname: string): Promise<Result> {
  const { userId } = await requireUnlocked()
  const v = z.string().trim().max(40, "Maksimal 40 karakter").safeParse(nickname)
  if (!v.success) return { ok: false, error: v.error.issues[0].message }
  await db.update(users).set({ nickname: v.data || null }).where(eq(users.id, userId))
  refresh()
  return { ok: true }
}

/** AK-07 */
export async function saveTheme(theme: string): Promise<Result> {
  const { userId } = await requireUnlocked()
  const v = z.enum(["light", "dark", "system"]).safeParse(theme)
  if (!v.success) return { ok: false, error: "Tema tidak dikenal" }
  await withUser(userId, (tx) => tx.update(userSettings).set({ theme: v.data }).where(eq(userSettings.userId, userId)))
  return { ok: true }
}

/** AK-08 (mata uang tetap IDR di MVP) */
export async function saveRegional(timezone: string, weekStart: number): Promise<Result> {
  const { userId } = await requireUnlocked()
  const v = z
    .object({
      timezone: z.string().refine((tz) => Intl.supportedValuesOf("timeZone").includes(tz), "Zona waktu tidak dikenal"),
      weekStart: z.number().int().min(1).max(7),
    })
    .safeParse({ timezone, weekStart })
  if (!v.success) return { ok: false, error: v.error.issues[0].message }
  await withUser(userId, (tx) => tx.update(userSettings).set(v.data).where(eq(userSettings.userId, userId)))
  refresh()
  return { ok: true }
}

/** AK-12: keluarkan perangkat lain; passkey perangkat itu ikut terhapus (FK cascade). */
export async function revokeSession(sessionId: string): Promise<Result> {
  const { userId, sessionId: current } = await requireUnlocked()
  if (sessionId === current) return { ok: false, error: "Pakai Keluar untuk perangkat ini." }
  await db.delete(sessions).where(and(eq(sessions.id, sessionId), eq(sessions.userId, userId), ne(sessions.id, current)))
  refresh()
  return { ok: true }
}

/** AK-18: matikan biometrik di perangkat ini. */
export async function disableBiometric(): Promise<Result> {
  const { userId, sessionId } = await requireUnlocked()
  await db.delete(passkeys).where(and(eq(passkeys.sessionId, sessionId), eq(passkeys.userId, userId)))
  refresh()
  return { ok: true }
}
