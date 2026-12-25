"use server"

import { and, eq, isNull } from "drizzle-orm"
import { refresh } from "@/lib/refresh"
import { headers } from "next/headers"
import { z } from "zod"
import { withUser } from "@/db"
import { notifications, pushDevices, userSettings } from "@/db/schema"
import { deviceLabel } from "@/lib/device"
import { shown } from "@/lib/notify-db"
import { requireUnlocked } from "@/lib/session"
import { getSettings } from "@/lib/settings"

type Result = { ok: true } | { ok: false; error: string }

/** AC-09: tapping a notification marks it read (the client then opens its source). */
export async function markNotificationRead(id: string): Promise<Result> {
  const { userId } = await requireUnlocked()
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Notification not found" }
  await withUser(userId, (tx) =>
    tx
      .update(notifications)
      .set({ readAt: new Date() })
      .where(and(eq(notifications.id, id), isNull(notifications.readAt))),
  )
  return { ok: true }
}

export async function markAllRead(): Promise<Result> {
  const { userId } = await requireUnlocked()
  const { notifyPrefs } = await getSettings(userId)
  // only what the page shows: reminders still to come must arrive unread
  await withUser(userId, (tx) => tx.update(notifications).set({ readAt: new Date() }).where(and(shown(notifyPrefs), isNull(notifications.readAt))))
  refresh()
  return { ok: true }
}

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Pick a time")
const prefsInput = z.object({
  task: z.boolean(),
  event: z.boolean(),
  subscription: z.boolean(),
  budget: z.boolean(),
  summary: z.boolean(),
  credit_card: z.boolean(),
  debt: z.boolean(),
  habit: z.boolean(),
  backup: z.boolean(),
  quietStart: time,
  quietEnd: time,
  summaryTime: time,
})

/** AC-10: on/off per type + quiet hours. */
export async function saveNotificationPrefs(input: z.input<typeof prefsInput>): Promise<Result> {
  const { userId } = await requireUnlocked()
  const p = prefsInput.safeParse(input)
  if (!p.success) return { ok: false, error: p.error.issues[0].message }
  const { quietStart, quietEnd, summaryTime, ...types } = p.data
  await withUser(userId, async (tx) => {
    const [s] = await tx.select({ prefs: userSettings.notifyPrefs }).from(userSettings).where(eq(userSettings.userId, userId))
    await tx
      .update(userSettings)
      .set({ notifyPrefs: { ...s.prefs, ...types }, quietStart, quietEnd, dailySummaryTime: summaryTime })
      .where(eq(userSettings.userId, userId))
  })
  refresh()
  return { ok: true }
}

const subInput = z.object({
  endpoint: z.url().startsWith("https://").max(2000),
  keys: z.object({ p256dh: z.string().min(1).max(200), auth: z.string().min(1).max(100) }),
})

/** AC-11: register this device's push subscription (re-registering the same endpoint just refreshes it). */
export async function savePushDevice(sub: unknown): Promise<{ ok: true; sessionId: string } | { ok: false; error: string }> {
  const { userId, sessionId } = await requireUnlocked()
  const p = subInput.safeParse(sub)
  if (!p.success) return { ok: false, error: "This browser returned an invalid push subscription" }
  const label = deviceLabel((await headers()).get("user-agent"))
  const values = { sessionId, endpoint: p.data.endpoint, p256dh: p.data.keys.p256dh, authKey: p.data.keys.auth, deviceLabel: label, lastSeenAt: new Date() }
  try {
    await withUser(userId, (tx) =>
      tx
        .insert(pushDevices)
        .values({ userId, ...values })
        .onConflictDoUpdate({ target: pushDevices.endpoint, set: values }),
    )
  } catch {
    // endpoints are unique across users and RLS hides the other owner's row
    return { ok: false, error: "This browser is registered to another Lifo account" }
  }
  return { ok: true, sessionId }
}

/** SEC-03: a device registered before devices belonged to a session joins this one. Unknown devices stay out. */
export async function tiePushDevice(endpoint: string): Promise<Result> {
  const { userId, sessionId } = await requireUnlocked()
  const [d] = await withUser(userId, (tx) => tx.update(pushDevices).set({ sessionId }).where(eq(pushDevices.endpoint, endpoint)).returning({ id: pushDevices.id }))
  return d ? { ok: true } : { ok: false, error: "Not registered" }
}

export async function removePushDevice(endpoint: string): Promise<Result> {
  const { userId } = await requireUnlocked()
  await withUser(userId, (tx) => tx.delete(pushDevices).where(eq(pushDevices.endpoint, endpoint)))
  return { ok: true }
}
