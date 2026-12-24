import "server-only"
import { and, eq, inArray, isNotNull, isNull, notInArray, or, sql } from "drizzle-orm"
import { type Tx, withUser } from "@/db"
import { calendars, eventExceptions, eventReminders, events, googleConnections, notifications } from "@/db/schema"
import { syncEventReminders } from "./agenda-db"
import { eventsPath, google, GoogleError } from "./google-api"
import { exceptionOfGoogle, type GoogleEvent, isSkipped, rowOfGoogle } from "./google-map"
import { icsCalendarId } from "./ics"

const KEEP_PAST_MS = 180 * 86_400_000
type Calendar = typeof calendars.$inferSelect
type Page = { items?: GoogleEvent[]; nextPageToken?: string; nextSyncToken?: string }

async function listEvents(userId: string, googleId: string, query: Record<string, string | undefined>) {
  const items: GoogleEvent[] = []
  for (let pageToken: string | undefined; ; ) {
    const p = await google<Page>(userId, eventsPath(googleId), { query: { maxResults: "2500", showDeleted: "true", ...query, pageToken } })
    items.push(...(p.items ?? []))
    if (!p.nextPageToken) return { items, syncToken: p.nextSyncToken ?? null }
    pageToken = p.nextPageToken
  }
}

/** A series that changed comes without its unchanged exceptions; they are read again, so its exceptions can be rebuilt whole. */
export async function withExceptions(userId: string, googleId: string, items: GoogleEvent[]) {
  const all = new Map(items.map((g) => [g.id, g]))
  for (const g of items)
    if (g.recurrence && g.iCalUID && g.status !== "cancelled")
      for (const x of (await listEvents(userId, googleId, { iCalUID: g.iCalUID })).items) if (x.recurringEventId === g.id || x.id === g.id) all.set(x.id, x)
  return [...all.values()]
}

/** `full`: `items` is the whole calendar, so what is missing was deleted. Lifo's reminders, notes, tasks and links stay on the rows. */
async function saveGoogleEvents(tx: Tx, userId: string, calendarId: string, items: GoogleEvent[], full: boolean, tz: string) {
  const since = Date.now() - KEEP_PAST_MS
  const gone = new Set<string>()
  const old = new Set<string>() // too long ago to bring in, but no reason to drop one that is here
  const rows = new Map<string, NonNullable<ReturnType<typeof rowOfGoogle>>>()
  for (const g of items) {
    if (g.recurringEventId) continue
    const r = g.status === "cancelled" || isSkipped(g) ? null : rowOfGoogle(g, tz)
    if (!r) gone.add(g.id)
    else if (full && !r.row.recurrenceRule && r.row.endsAt.getTime() < since) old.add(g.id)
    else rows.set(g.id, r)
  }

  if (full) {
    // a calendar that was imported by address: its rows carry the iCal UID, and go on under Google's own id
    const imported = await tx.select({ id: events.id, uid: events.externalId }).from(events).where(and(eq(events.calendarId, calendarId), eq(events.externalSource, "ics")))
    const byUid = new Map(items.filter((g) => g.iCalUID && rows.has(g.id)).map((g) => [g.iCalUID!, g.id]))
    for (const o of imported) if (byUid.has(o.uid!)) await tx.update(events).set({ externalSource: "google", externalId: byUid.get(o.uid!)! }).where(eq(events.id, o.id))
  }

  const ids = new Map<string, string>()
  const values = [...rows.values()].map((r) => ({ userId, calendarId, ...r.row }))
  for (let i = 0; i < values.length; i += 200) {
    const x = (c: string) => sql.raw(`excluded.${c}`)
    const saved = await tx
      .insert(events)
      .values(values.slice(i, i + 200))
      .onConflictDoUpdate({
        target: [events.calendarId, events.externalId],
        targetWhere: isNotNull(events.externalId),
        set: {
          title: x("title"), location: x("location"), description: x("description"), startsAt: x("starts_at"), endsAt: x("ends_at"), allDay: x("all_day"),
          recurrenceRule: x("recurrence_rule"), recurrenceUntil: x("recurrence_until"), timeZone: x("time_zone"),
          externalSource: x("external_source"), etag: x("etag"), googleLink: x("google_link"), googleLocked: x("google_locked"), updatedAt: new Date(),
        },
      })
      .returning({ id: events.id, externalId: events.externalId })
    for (const r of saved) ids.set(r.externalId!, r.id)
  }

  const live = [...rows.keys(), ...old]
  const missing = full
    ? and(inArray(events.externalSource, ["google", "ics"]), live.length ? notInArray(events.externalId, live) : undefined)
    : gone.size
      ? inArray(events.externalId, [...gone])
      : sql`false`
  const dropped = (await tx.delete(events).where(and(eq(events.calendarId, calendarId), isNotNull(events.externalId), missing)).returning({ id: events.id })).map((r) => r.id)
  if (dropped.length)
    await tx.delete(notifications).where(and(eq(notifications.sourceType, "events"), inArray(notifications.sourceId, dropped), isNull(notifications.sentAt)))

  // a series in `items` came with all its exceptions: rebuilt. An occurrence that came alone is added to its series.
  if (ids.size) await tx.delete(eventExceptions).where(inArray(eventExceptions.eventId, [...ids.values()]))
  const occurrences = items.filter((g) => g.recurringEventId && g.originalStartTime)
  const alone = [...new Set(occurrences.map((g) => g.recurringEventId!))].filter((id) => !ids.has(id))
  const others = alone.length ? await tx.select({ id: events.id, externalId: events.externalId }).from(events).where(and(eq(events.calendarId, calendarId), inArray(events.externalId, alone))) : []
  const series = new Map([...ids, ...others.map((o) => [o.externalId!, o.id] as const)])
  const exceptions = new Map<string, typeof eventExceptions.$inferInsert>()
  const blank = { isCancelled: true, newStartsAt: null, newEndsAt: null, newTitle: null, newLocation: null }
  for (const [googleId, r] of rows)
    for (const originalStart of r.skipped) exceptions.set(`${googleId}|${originalStart.getTime()}`, { userId, eventId: ids.get(googleId)!, originalStart, ...blank })
  for (const g of occurrences) {
    const eventId = series.get(g.recurringEventId!)
    if (!eventId) continue
    const x = exceptionOfGoogle(g, tz)
    exceptions.set(`${g.recurringEventId}|${x.originalStart.getTime()}`, { userId, eventId, ...x })
  }
  const list = [...exceptions.values()]
  for (let i = 0; i < list.length; i += 200)
    await tx
      .insert(eventExceptions)
      .values(list.slice(i, i + 200))
      .onConflictDoUpdate({
        target: [eventExceptions.eventId, eventExceptions.originalStart],
        set: { isCancelled: sql`excluded.is_cancelled`, newStartsAt: sql`excluded.new_starts_at`, newEndsAt: sql`excluded.new_ends_at`, newTitle: sql`excluded.new_title`, newLocation: sql`excluded.new_location` },
      })

  // reminders set in Lifo follow an event that moved in Google
  const touched = [...new Set([...ids.values(), ...list.map((x) => x.eventId)])]
  if (touched.length)
    for (const e of await tx.selectDistinct({ id: eventReminders.eventId }).from(eventReminders).where(inArray(eventReminders.eventId, touched))) await syncEventReminders(tx, e.id, tz)
}

export type SyncResult = { ok: true; changed: boolean } | { ok: false; error: string }

/** Changes since the last sync, or everything the first time and when Google no longer knows the token. */
export async function syncGoogleCalendar(userId: string, calendarId: string, tz: string): Promise<SyncResult> {
  const [cal] = await withUser(userId, (tx) => tx.select().from(calendars).where(eq(calendars.id, calendarId)))
  if (!cal?.googleId || !cal.googleSynced) return { ok: false, error: "Calendar not found" }
  const { googleId } = cal
  try {
    let full = !cal.syncToken
    let r = await listEvents(userId, googleId, { syncToken: cal.syncToken ?? undefined }).catch((e) => {
      if (!(e instanceof GoogleError && e.kind === "expired")) throw e
      full = true
      return listEvents(userId, googleId, {})
    })
    if (!full) r = { ...r, items: await withExceptions(userId, googleId, r.items) }
    const saved = await withUser(userId, async (tx) => {
      const [now] = await tx.select().from(calendars).where(eq(calendars.id, calendarId)).for("update")
      // another sync, or a change made in Lifo, was faster: this answer may be older. The next sync starts from the token again
      if (!now?.googleSynced || now.syncedAt?.getTime() !== cal.syncedAt?.getTime()) return false
      if (r.items.length || full) await saveGoogleEvents(tx, userId, calendarId, r.items, full, tz)
      await tx.update(calendars).set({ syncToken: r.syncToken, syncedAt: new Date() }).where(eq(calendars.id, calendarId))
      return true
    })
    return { ok: true, changed: saved && (full || r.items.length > 0) }
  } catch (e) {
    if (!(e instanceof GoogleError)) throw e
    return { ok: false, error: e.kind === "missing" ? "This calendar is no longer in Google Calendar" : e.message.replace(" Nothing was changed.", "") }
  }
}

export type GoogleCalendar = { id: string; name: string; writable: boolean; primary: boolean }

export async function googleCalendars(userId: string): Promise<GoogleCalendar[]> {
  type Entry = { id: string; summary?: string; summaryOverride?: string; accessRole: string; primary?: boolean }
  const out: Entry[] = []
  for (let pageToken: string | undefined; ; ) {
    const p = await google<{ items?: Entry[]; nextPageToken?: string }>(userId, "users/me/calendarList", { query: { maxResults: "250", minAccessRole: "reader", pageToken } })
    out.push(...(p.items ?? []))
    if (!p.nextPageToken) break
    pageToken = p.nextPageToken
  }
  return out
    .map((c) => ({ id: c.id, name: (c.summaryOverride ?? c.summary ?? c.id).slice(0, 50), writable: c.accessRole === "owner" || c.accessRole === "writer", primary: !!c.primary }))
    .sort((a, b) => Number(b.primary) - Number(a.primary) || a.name.localeCompare(b.name))
}

/** Shows a Google calendar in Agenda. One picked before, or imported by its iCal address, goes on with the same events. */
export async function pickCalendar(userId: string, g: GoogleCalendar) {
  return withUser(userId, async (tx) => {
    const own = await tx.select().from(calendars).where(or(eq(calendars.googleId, g.id), isNotNull(calendars.icsUrl))).orderBy(calendars.createdAt)
    const had = own.find((c) => c.googleId === g.id) ?? own.find((c) => !c.googleId && c.icsUrl && icsCalendarId(c.icsUrl) === g.id)
    const set = { googleId: g.id, googleSynced: true, googleWritable: g.writable, icsUrl: null, syncToken: null }
    if (had) return (await tx.update(calendars).set(set).where(eq(calendars.id, had.id)).returning())[0]
    return (await tx.insert(calendars).values({ userId, name: g.name, tone: "peach", ...set }).returning())[0]
  })
}

/** The events stay as ordinary Lifo events. */
export const unpicked = { googleSynced: false, googleWritable: false, syncToken: null, channelId: null, channelResourceId: null, channelExpiresAt: null }

export async function isConnected(userId: string) {
  const [c] = await withUser(userId, (tx) => tx.select({ status: googleConnections.status }).from(googleConnections).where(eq(googleConnections.userId, userId)))
  return c?.status === "active"
}

export const syncedCalendars = (tx: Tx): Promise<Calendar[]> => tx.select().from(calendars).where(and(eq(calendars.googleSynced, true), isNotNull(calendars.googleId)))
