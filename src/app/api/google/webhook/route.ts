import { and, eq } from "drizzle-orm"
import { after } from "next/server"
import { db, withUser } from "@/db"
import { calendars, users } from "@/db/schema"
import { logError } from "@/lib/error-log"
import { syncGoogleCalendar } from "@/lib/google-sync"
import { readChannelToken } from "@/lib/google-watch"
import { markActive } from "@/lib/send-gate"
import { getSettings } from "@/lib/settings"

/** Google signals that a calendar changed, without saying what. Answer at once, read the changes after. */
export async function POST(req: Request) {
  const t = readChannelToken(req.headers.get("x-goog-channel-token"))
  if (!t) return new Response(null, { status: 401 })
  if (req.headers.get("x-goog-resource-state") === "sync") return new Response(null, { status: 204 }) // the channel was made
  const channelId = req.headers.get("x-goog-channel-id") ?? ""
  after(async () => {
    try {
      const [u] = await db.select({ deletedAt: users.deletedAt }).from(users).where(eq(users.id, t.userId))
      if (!u || u.deletedAt) return
      const [cal] = await withUser(t.userId, (tx) => tx.select({ id: calendars.id }).from(calendars).where(and(eq(calendars.id, t.calendarId), eq(calendars.channelId, channelId))))
      if (!cal) return // a channel that was replaced
      const { timezone } = await getSettings(t.userId)
      const r = await syncGoogleCalendar(t.userId, cal.id, timezone)
      if (r.ok && r.changed) await markActive() // event reminders may have moved
    } catch (e) {
      await logError("route", "google webhook", e)
    }
  })
  return new Response(null, { status: 204 })
}
