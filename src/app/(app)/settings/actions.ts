"use server"

import { and, eq, ne } from "drizzle-orm"
import { refresh } from "next/cache"
import { z } from "zod"
import { withUser, db } from "@/db"
import { labels, passkeys, sessions, userSettings, users } from "@/db/schema"
import { checkPin, type PinResult } from "@/lib/pin-check"
import { requireUnlocked } from "@/lib/session"

type Result = { ok: true } | { ok: false; error: string }

/** AC-06 */
export async function updateNickname(nickname: string): Promise<Result> {
  const { userId } = await requireUnlocked()
  const v = z.string().trim().max(40, "At most 40 characters").safeParse(nickname)
  if (!v.success) return { ok: false, error: v.error.issues[0].message }
  await db.update(users).set({ nickname: v.data || null }).where(eq(users.id, userId))
  refresh()
  return { ok: true }
}

/** AC-07 */
export async function saveTheme(theme: string): Promise<Result> {
  const { userId } = await requireUnlocked()
  const v = z.enum(["light", "dark", "system"]).safeParse(theme)
  if (!v.success) return { ok: false, error: "Unknown theme" }
  await withUser(userId, (tx) => tx.update(userSettings).set({ theme: v.data }).where(eq(userSettings.userId, userId)))
  return { ok: true }
}

/** AC-08 (currency stays IDR in the MVP) */
export async function saveRegional(timezone: string, weekStart: number): Promise<Result> {
  const { userId } = await requireUnlocked()
  const v = z
    .object({
      timezone: z.string().refine((tz) => Intl.supportedValuesOf("timeZone").includes(tz), "Unknown time zone"),
      weekStart: z.number().int().min(1).max(7),
    })
    .safeParse({ timezone, weekStart })
  if (!v.success) return { ok: false, error: v.error.issues[0].message }
  await withUser(userId, (tx) => tx.update(userSettings).set(v.data).where(eq(userSettings.userId, userId)))
  refresh()
  return { ok: true }
}

/** AC-12: sign out another device; its passkey is deleted too (FK cascade). */
export async function revokeSession(sessionId: string): Promise<Result> {
  const { userId, sessionId: current } = await requireUnlocked()
  if (sessionId === current) return { ok: false, error: "Use Sign out for this device." }
  await db.delete(sessions).where(and(eq(sessions.id, sessionId), eq(sessions.userId, userId), ne(sessions.id, current)))
  refresh()
  return { ok: true }
}

/** AC-18: turn off biometrics on this device. */
export async function disableBiometric(): Promise<Result> {
  const { userId, sessionId } = await requireUnlocked()
  await db.delete(passkeys).where(and(eq(passkeys.sessionId, sessionId), eq(passkeys.userId, userId)))
  refresh()
  return { ok: true }
}

/**
 * AC-15 step 1: the PIN confirms the request. The client then signs in with Google again;
 * that fresh sign-in (≤ 10 minutes) deletes the account (see the session hook in lib/auth).
 */
export async function requestAccountDeletion(pin: string): Promise<PinResult> {
  const { userId, sessionId } = await requireUnlocked()
  const r = await checkPin(userId, sessionId, pin)
  if (r.ok) await db.update(users).set({ deleteRequestedAt: new Date() }).where(eq(users.id, userId))
  return r
}

/** AC-16 weekly goal (percent of this week's tasks) and AC-17 hide the balance until tapped. */
export async function saveTodayPrefs(weeklyTaskTarget: number, hideBalance: boolean): Promise<Result> {
  const { userId } = await requireUnlocked()
  const v = z.object({ weeklyTaskTarget: z.number().int().min(10, "At least 10%").max(100, "At most 100%"), hideBalance: z.boolean() }).safeParse({
    weeklyTaskTarget,
    hideBalance,
  })
  if (!v.success) return { ok: false, error: v.error.issues[0].message }
  await withUser(userId, (tx) => tx.update(userSettings).set(v.data).where(eq(userSettings.userId, userId)))
  refresh()
  return { ok: true }
}

const labelName = z.string().trim().transform((s) => s.replace(/^#/, "")).pipe(z.string().min(1, "Add a name").max(30, "At most 30 characters"))

/** TD-09/NT-07: rename a label everywhere it is used (Todo and Notes share labels). */
export async function renameLabel(id: string, name: string): Promise<Result> {
  const { userId } = await requireUnlocked()
  const v = labelName.safeParse(name)
  if (!v.success || !z.uuid().safeParse(id).success) return { ok: false, error: v.error?.issues[0].message ?? "Label not found" }
  try {
    await withUser(userId, (tx) => tx.update(labels).set({ name: v.data, updatedAt: new Date() }).where(eq(labels.id, id)))
  } catch {
    return { ok: false, error: "A label with that name already exists" }
  }
  refresh()
  return { ok: true }
}

/** Deleting a label takes it off every task and note (the link rows cascade); the items stay. */
export async function deleteLabel(id: string): Promise<Result> {
  const { userId } = await requireUnlocked()
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Label not found" }
  await withUser(userId, (tx) => tx.delete(labels).where(eq(labels.id, id)))
  refresh()
  return { ok: true }
}
