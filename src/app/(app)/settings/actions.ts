"use server"

import { and, eq, ne } from "drizzle-orm"
import { refresh } from "@/lib/refresh"
import { z } from "zod"
import { withUser, db } from "@/db"
import { calendars, extensionTokens, labels, passkeys, sessions, userSettings, users } from "@/db/schema"
import { createCode } from "@/lib/newtab-db"
import { checkPin, type PinResult } from "@/lib/pin-check"
import { THEMES } from "@/lib/mood"
import { rescheduleReminders } from "@/lib/reminders-db"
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
  const v = z.enum(THEMES).safeParse(theme)
  if (!v.success) return { ok: false, error: "Unknown theme" }
  await withUser(userId, (tx) => tx.update(userSettings).set({ theme: v.data }).where(eq(userSettings.userId, userId)))
  refresh() // ThemeSync in the layout follows the saved choice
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
  await withUser(userId, async (tx) => {
    const [old] = await tx.select({ timezone: userSettings.timezone }).from(userSettings).where(eq(userSettings.userId, userId))
    await tx.update(userSettings).set(v.data).where(eq(userSettings.userId, userId))
    if (old?.timezone !== v.data.timezone) {
      await rescheduleReminders(tx, v.data.timezone)
      // all-day events are stored as local midnights: the next sync reads the Google calendars again in the new zone
      await tx.update(calendars).set({ syncToken: null, syncedAt: null }).where(eq(calendars.googleSynced, true))
    }
  })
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

/** XT-01: the PIN confirms it, because the new tab then shows Todo and Notes (and events and habits, XT-13) without one. The code is shown once. */
export async function connectNewTab(name: string, pin: string, showsAgenda = false): Promise<PinResult & { code?: string }> {
  const { userId, sessionId } = await requireUnlocked()
  const v = z.string().trim().min(1, "Name this browser").max(40, "At most 40 characters").safeParse(name)
  if (!v.success) return { ok: false, error: v.error.issues[0].message }
  const r = await checkPin(userId, sessionId, pin)
  if (!r.ok) return r
  const code = await createCode(userId, v.data, showsAgenda === true)
  refresh()
  return { ok: true, code }
}

/** XT-01 */
export async function disconnectNewTab(id: string): Promise<Result> {
  const { userId } = await requireUnlocked()
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Connection not found" }
  await db.delete(extensionTokens).where(and(eq(extensionTokens.id, id), eq(extensionTokens.userId, userId)))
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

const todayPrefs = z
  .object({
    weeklyTaskTarget: z.number().int().min(10, "At least 10%").max(100, "At most 100%"),
    hideBalance: z.boolean(),
    weeklyGoalKind: z.enum(["tasks", "budget", "savings"]),
    weeklyGoalRefId: z.uuid().nullable(),
  })
  .refine((v) => v.weeklyGoalKind !== "savings" || v.weeklyGoalRefId, { message: "Choose a savings goal", path: ["weeklyGoalRefId"] })

/** AC-16/TY-14 weekly goal (tasks %, the monthly budget, or a savings goal) and AC-17 hide the balance until tapped. */
export async function saveTodayPrefs(input: z.input<typeof todayPrefs>): Promise<Result> {
  const { userId } = await requireUnlocked()
  const v = todayPrefs.safeParse(input)
  if (!v.success) return { ok: false, error: v.error.issues[0].message }
  const data = { ...v.data, weeklyGoalRefId: v.data.weeklyGoalKind === "savings" ? v.data.weeklyGoalRefId : null }
  await withUser(userId, (tx) => tx.update(userSettings).set(data).where(eq(userSettings.userId, userId)))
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

/** AC-24: usage events on/off (off also stops new events; old ones age out after 13 months). */
export async function setUsageEvents(on: boolean): Promise<Result> {
  const { userId } = await requireUnlocked()
  if (typeof on !== "boolean") return { ok: false, error: "Invalid" }
  await withUser(userId, (tx) => tx.update(userSettings).set({ usageEventsEnabled: on }).where(eq(userSettings.userId, userId)))
  refresh()
  return { ok: true }
}
