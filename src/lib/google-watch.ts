import "server-only"
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto"
import { and, eq } from "drizzle-orm"
import { withUser } from "@/db"
import { calendars } from "@/db/schema"
import { appOrigin, eventsPath, google } from "./google-api"

type Calendar = typeof calendars.$inferSelect
const RENEW_BEFORE_MS = 2 * 86_400_000

const sign = (ids: string) => {
  const secret = process.env.BETTER_AUTH_SECRET
  if (!secret) throw new Error("BETTER_AUTH_SECRET is not set")
  return createHmac("sha256", secret).update(`lifo-google-channel:${ids}`).digest("base64url")
}

/** Google sends it back with every signal: whose calendar it is, and that Lifo asked for it. */
export const channelToken = (userId: string, calendarId: string) => `${userId}.${calendarId}.${sign(`${userId}.${calendarId}`)}`

export function readChannelToken(token: string | null) {
  const [userId, calendarId, sig] = token?.split(".") ?? []
  if (!userId || !calendarId || !sig) return null
  const want = Buffer.from(sign(`${userId}.${calendarId}`))
  const got = Buffer.from(sig)
  return got.length === want.length && timingSafeEqual(got, want) ? { userId, calendarId } : null
}

/** Asks Google to signal changes. Channels end by themselves and can't be extended, so the daily job makes the next one early. */
export async function watch(userId: string, c: Calendar) {
  if (!appOrigin().startsWith("https://") || !c.googleId) return // Google only calls public HTTPS addresses
  if (c.channelExpiresAt && c.channelExpiresAt.getTime() > Date.now() + RENEW_BEFORE_MS) return
  const id = randomUUID()
  const r = await google<{ resourceId: string; expiration?: string }>(userId, `${eventsPath(c.googleId)}/watch`, {
    method: "POST",
    body: { id, type: "web_hook", address: `${appOrigin()}/api/google/webhook`, token: channelToken(userId, c.id) },
  })
  await withUser(userId, (tx) =>
    tx
      .update(calendars)
      .set({ channelId: id, channelResourceId: r.resourceId, channelExpiresAt: new Date(Number(r.expiration ?? Date.now() + 7 * 86_400_000)) })
      .where(and(eq(calendars.id, c.id), eq(calendars.googleSynced, true))),
  )
  await stopWatching(userId, c)
}

/** Best effort: a channel left open ends within days, and its signals are ignored. */
export async function stopWatching(userId: string, c: Pick<Calendar, "channelId" | "channelResourceId">) {
  if (c.channelId && c.channelResourceId) await google(userId, "channels/stop", { method: "POST", body: { id: c.channelId, resourceId: c.channelResourceId } }).catch(() => {})
}
