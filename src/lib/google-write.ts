import "server-only"
import { randomUUID } from "node:crypto"
import { eq, inArray } from "drizzle-orm"
import { type Tx, withUser } from "@/db"
import { calendars, events } from "@/db/schema"
import type { GoogleSteps } from "./agenda-db"
import { eventsPath, google, GoogleError } from "./google-api"
import { googleChanges, type GoogleEvent, googleOfRow, timeToGoogle } from "./google-map"
import { syncGoogleCalendar } from "./google-sync"
import { refresh } from "./refresh"

class Rehearsed extends Error {}

const hex = (id: string) => id.replaceAll("-", "")
// Google would mail guests outside the organization by default
const quiet = { sendUpdates: "none" }

/** The Google side of the steps, in order. New events of a change that fails halfway are taken back. */
async function carryOut(userId: string, steps: GoogleSteps, tz: string) {
  const saved = new Map<string, GoogleEvent>() // by Lifo event id
  const added: { googleId: string; id: string }[] = []
  const insert = async (s: GoogleSteps[number], e: typeof events.$inferSelect, id: string) => {
    const g = await google<GoogleEvent>(userId, eventsPath(s.googleId), {
      method: "POST",
      query: quiet,
      // reminders are Lifo's: with Google's own on top there would be two
      body: { id, ...googleOfRow(e, tz), reminders: { useDefault: false } },
    }).catch((err) => {
      // the same request sent twice
      if (err instanceof GoogleError && err.status === 409) return google<GoogleEvent>(userId, eventsPath(s.googleId, id))
      throw err
    })
    added.push({ googleId: s.googleId, id: g.id })
    saved.set(e.id, g)
  }
  try {
    for (const s of steps) {
      if (s.do === "insert") await insert(s, s.event, hex(s.event.id))
      else if (s.do === "change") {
        // made in Lifo while the calendar wasn't synced
        if (!s.before.externalId) await insert(s, s.after, hex(s.after.id))
        else {
          const body = googleChanges(s.before, s.after, tz)
          if (Object.keys(body).length) saved.set(s.after.id, await google(userId, eventsPath(s.googleId, s.before.externalId), { method: "PATCH", query: quiet, body, etag: s.before.etag }))
        }
      } else if (s.do === "occurrence") {
        if (!s.event.externalId) continue
        const found = await google<{ items?: GoogleEvent[] }>(userId, `${eventsPath(s.googleId, s.event.externalId)}/instances`, {
          query: { originalStart: s.event.allDay ? timeToGoogle(s.originalStart, true, tz).date! : s.originalStart.toISOString(), showDeleted: "true" },
        })
        const one = found.items?.[0]
        if (!one) throw new GoogleError("missing")
        const zone = s.event.timeZone ?? tz
        const body =
          s.to === "cancelled"
            ? { status: "cancelled" }
            : {
                status: "confirmed",
                summary: s.to.title,
                location: s.to.location ?? "",
                start: timeToGoogle(s.to.startsAt, s.event.allDay, zone),
                end: timeToGoogle(s.to.endsAt, s.event.allDay, zone),
              }
        await google(userId, eventsPath(s.googleId, one.id), { method: "PATCH", query: quiet, body, etag: one.etag })
      } else if (s.do === "delete") {
        if (s.event.externalId)
          await google(userId, eventsPath(s.googleId, s.event.externalId), { method: "DELETE", query: quiet, etag: s.event.etag }).catch((e) => {
            if (!(e instanceof GoogleError && (e.status === 404 || e.status === 410))) throw e // already gone
          })
      } else {
        const back = s.event.externalId
          ? await google<GoogleEvent>(userId, eventsPath(s.googleId, s.event.externalId), { method: "PATCH", query: quiet, body: { status: "confirmed" } }).catch((e) => {
              if (e instanceof GoogleError && ["missing", "expired", "refused"].includes(e.kind)) return null
              throw e
            })
          : null
        // Google keeps a deleted event for a while but promises nothing: then it is a new one there, the same one here
        // shortcut: changed occurrences of a series don't come along then; send them one by one if that turns out to happen
        if (back?.status === "confirmed") saved.set(s.event.id, back)
        else await insert(s, s.event, hex(randomUUID()))
      }
    }
  } catch (e) {
    for (const a of added) await google(userId, eventsPath(a.googleId, a.id), { method: "DELETE", query: quiet }).catch(() => {})
    throw e
  }
  return saved
}

/**
 * Every change to an event goes through here. One in a Lifo calendar is just saved. One in a Google calendar is tried
 * and rolled back to learn the steps, made in Google with no transaction open, then saved: if Google refuses, nothing changed.
 * `change` runs twice then, so new ids are made outside it.
 */
export async function changeEvents<R extends { ok: true } | { ok: false; error: string }>(userId: string, tz: string, change: (tx: Tx, steps: GoogleSteps) => Promise<R>): Promise<R | { ok: false; error: string }> {
  const steps: GoogleSteps = []
  let rehearsal: R
  try {
    rehearsal = await withUser(userId, async (tx) => {
      const r = await change(tx, steps)
      if (r.ok && steps.length) throw new Rehearsed()
      return r
    })
    return rehearsal
  } catch (e) {
    if (!(e instanceof Rehearsed)) throw e
  }
  let saved: Map<string, GoogleEvent>
  try {
    saved = await carryOut(userId, steps, tz)
  } catch (e) {
    if (!(e instanceof GoogleError)) throw e
    if (e.kind === "conflict" || e.kind === "missing") {
      // bring in what is there now, so the next try starts from it
      const stale = await withUser(userId, (tx) => tx.select({ id: calendars.id }).from(calendars).where(inArray(calendars.googleId, steps.map((s) => s.googleId))))
      for (const c of stale) await syncGoogleCalendar(userId, c.id, tz)
      refresh()
    }
    return { ok: false, error: e.message }
  }
  return withUser(userId, async (tx) => {
    // a sync that read Google before this change sees another time here and drops its answer
    for (const googleId of new Set(steps.map((s) => s.googleId))) await tx.update(calendars).set({ syncedAt: new Date() }).where(eq(calendars.googleId, googleId))
    const r = await change(tx, [])
    // what Google has and Lifo couldn't save comes back with the next sync
    if (r.ok)
      for (const [id, g] of saved)
        await tx.update(events).set({ externalSource: "google", externalId: g.id, etag: g.etag ?? null, googleLink: g.htmlLink ?? null }).where(eq(events.id, id))
    return r
  })
}
