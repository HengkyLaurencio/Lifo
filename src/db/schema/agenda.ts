import { sql } from "drizzle-orm"
import { type AnyPgColumn, boolean, check, date, index, integer, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core"
import { id, ownerPolicy, timestamps } from "./_common"
import { users } from "./auth"
import { tasks } from "./todo"

const userId = () =>
  uuid()
    .notNull()
    .references(() => users.id, { onDelete: "cascade" })
const ts = () => timestamp({ withTimezone: true })

export const calendars = pgTable(
  "calendars",
  {
    id: id(),
    userId: userId(),
    name: text().notNull(),
    tone: text().$type<"brand" | "peach">().notNull().default("brand"),
    isDefault: boolean().notNull().default(false),
    isVisible: boolean().notNull().default(true),
    // AG-11: a Google Calendar secret iCal address, imported one-way into this calendar
    icsUrl: text(),
    // AG-11: a calendar of the connected Google account. It stays set after syncing stops, so picking it again finds its events
    googleId: text(),
    googleSynced: boolean().notNull().default(false),
    googleWritable: boolean().notNull().default(false),
    syncToken: text(),
    syncedAt: ts(),
    // the push channel Google tells about changes
    channelId: text(),
    channelResourceId: text(),
    channelExpiresAt: ts(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("calendars_google_uq").on(t.userId, t.googleId).where(sql`${t.googleId} is not null`),
    check("calendars_tone_ck", sql`${t.tone} in ('brand', 'peach')`),
    uniqueIndex("calendars_default_uq").on(t.userId).where(sql`${t.isDefault}`),
    ownerPolicy("calendars"),
  ],
)

/** One row per event or per recurring series (RRULE). */
export const events = pgTable(
  "events",
  {
    id: id(),
    userId: userId(),
    calendarId: uuid()
      .notNull()
      .references(() => calendars.id, { onDelete: "cascade" }),
    title: text().notNull(),
    location: text(),
    description: text(),
    startsAt: ts().notNull(),
    endsAt: ts().notNull(),
    allDay: boolean().notNull().default(false),
    recurrenceRule: text(),
    recurrenceUntil: date(),
    // AGD-01: the zone an imported series repeats in; null = the user's own
    timeZone: text(),
    externalSource: text(),
    externalId: text(),
    etag: text(),
    googleLink: text(),
    // guests, or a kind of event Lifo can't write: read-only here
    googleLocked: boolean().notNull().default(false),
    // AG-16: time reserved for this task
    taskId: uuid().references((): AnyPgColumn => tasks.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    check("events_range_ck", sql`${t.endsAt} > ${t.startsAt}`),
    index("events_starts_idx").on(t.userId, t.startsAt),
    index("events_task_idx").on(t.taskId).where(sql`${t.taskId} is not null`),
    index("events_recurring_idx").on(t.userId, t.recurrenceUntil).where(sql`${t.recurrenceRule} is not null`),
    uniqueIndex("events_external_uq").on(t.calendarId, t.externalId).where(sql`${t.externalId} is not null`),
    ownerPolicy("events"),
  ],
)

/** One occurrence of a series that was changed or cancelled. */
export const eventExceptions = pgTable(
  "event_exceptions",
  {
    id: id(),
    userId: userId(),
    eventId: uuid()
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    originalStart: ts().notNull(),
    isCancelled: boolean().notNull().default(false),
    newStartsAt: ts(),
    newEndsAt: ts(),
    newTitle: text(),
    newLocation: text(),
    ...timestamps,
  },
  (t) => [uniqueIndex("event_exceptions_uq").on(t.eventId, t.originalStart), ownerPolicy("event_exceptions")],
)

export const eventReminders = pgTable(
  "event_reminders",
  {
    id: id(),
    userId: userId(),
    eventId: uuid()
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    minutesBefore: integer().notNull(),
    ...timestamps,
  },
  (t) => [
    check("event_reminders_minutes_ck", sql`${t.minutesBefore} between 0 and 10080`),
    uniqueIndex("event_reminders_uq").on(t.eventId, t.minutesBefore),
    ownerPolicy("event_reminders"),
  ],
)

/** AG-11: the Google account whose calendars Lifo reads and writes. Tokens are encrypted (lib/ai/crypto.ts). */
export const googleConnections = pgTable(
  "google_connections",
  {
    userId: uuid()
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    email: text().notNull(),
    refreshToken: text().notNull(),
    refreshIv: text().notNull(),
    accessToken: text(),
    accessIv: text(),
    accessExpiresAt: ts(),
    // reconnect: Google no longer accepts the token
    status: text().$type<"active" | "reconnect">().notNull().default("active"),
    ...timestamps,
  },
  (t) => [check("google_connections_status_ck", sql`${t.status} in ('active', 'reconnect')`), ownerPolicy("google_connections")],
)
