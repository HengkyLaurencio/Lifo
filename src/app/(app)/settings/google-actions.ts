"use server"

import { eq } from "drizzle-orm"
import { after } from "next/server"
import { z } from "zod"
import { withUser } from "@/db"
import { calendars } from "@/db/schema"
import { GoogleError } from "@/lib/google-api"
import { disconnectGoogle } from "@/lib/google-connect"
import { googleCalendars, isConnected, pickCalendar, syncedCalendars, syncGoogleCalendar, unpicked } from "@/lib/google-sync"
import { stopWatching, watch } from "@/lib/google-watch"
import { refresh } from "@/lib/refresh"
import { requireUnlocked } from "@/lib/session"
import { getSettings } from "@/lib/settings"

type Result = { ok: true } | { ok: false; error: string }
const STALE_MS = 5 * 60_000

const failed = (e: unknown): { ok: false; error: string } => {
  if (!(e instanceof GoogleError)) throw e
  return { ok: false, error: e.message.replace(" Nothing was changed.", "") }
}

/** AG-11: the calendars of the connected account, with the ones shown in Agenda. */
export async function listGoogleCalendars(): Promise<{ ok: true; calendars: { id: string; name: string; writable: boolean; picked: boolean }[] } | { ok: false; error: string }> {
  const { userId } = await requireUnlocked()
  try {
    const all = await googleCalendars(userId)
    const picked = new Set((await withUser(userId, syncedCalendars)).map((c) => c.googleId))
    return { ok: true, calendars: all.map(({ id, name, writable }) => ({ id, name, writable, picked: picked.has(id) })) }
  } catch (e) {
    return failed(e)
  }
}

export async function setGoogleCalendar(googleId: string, on: boolean): Promise<Result> {
  const { userId } = await requireUnlocked()
  if (!z.string().min(1).max(300).safeParse(googleId).success) return { ok: false, error: "Calendar not found" }
  const { timezone } = await getSettings(userId)
  if (!on) {
    const cal = (await withUser(userId, syncedCalendars)).find((c) => c.googleId === googleId)
    if (cal) {
      await withUser(userId, (tx) => tx.update(calendars).set(unpicked).where(eq(calendars.id, cal.id)))
      await stopWatching(userId, cal)
    }
    refresh()
    return { ok: true }
  }
  try {
    const g = (await googleCalendars(userId)).find((c) => c.id === googleId)
    if (!g) return { ok: false, error: "Calendar not found" }
    const cal = await pickCalendar(userId, g)
    const r = await syncGoogleCalendar(userId, cal.id, timezone)
    refresh()
    if (!r.ok) return r
    after(() => watch(userId, cal).catch(() => {})) // the syncs on opening a page still run without it
    return { ok: true }
  } catch (e) {
    return failed(e)
  }
}

export async function disconnectGoogleCalendar(): Promise<Result> {
  const { userId } = await requireUnlocked()
  await disconnectGoogle(userId)
  refresh()
  return { ok: true }
}

/** Agenda and Today call it once when they open with calendars that weren't synced for a while. */
export async function syncStaleCalendars() {
  const { userId } = await requireUnlocked()
  if (!(await isConnected(userId))) return
  const { timezone } = await getSettings(userId)
  const stale = (await withUser(userId, syncedCalendars)).filter((c) => !c.syncedAt || Date.now() - c.syncedAt.getTime() > STALE_MS)
  const results = await Promise.all(stale.map((c) => syncGoogleCalendar(userId, c.id, timezone)))
  if (results.some((r) => (r.ok ? r.changed : true))) refresh()
}
