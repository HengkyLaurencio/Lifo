import { sql } from "drizzle-orm"
import { boolean, char, check, date, index, integer, jsonb, pgTable, smallint, text, time, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core"
import { id, ownerPolicy, timestamps } from "./_common"
import { sessions, users } from "./auth"

const userId = () =>
  uuid()
    .notNull()
    .references(() => users.id, { onDelete: "cascade" })

export type TodayLayout = { main: string[]; side: string[]; hidden: string[] }
export type SampleData = { tasks: string[]; events: string[]; transactions: string[]; notes: string[]; subscriptions: string[]; wallets: string[] }

export const USAGE_EVENTS = ["app_opened", "capture_saved", "bill_missed", "ai_confirmed", "ai_undone"] as const
export type UsageEvent = (typeof USAGE_EVENTS)[number]

/** AC-24: first-party usage events, no content; purged after 13 months. */
export const usageEvents = pgTable(
  "usage_events",
  {
    id: id(),
    userId: userId(),
    name: text().$type<UsageEvent>().notNull(),
    props: jsonb().$type<Record<string, string | number>>(),
    occurredAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("usage_events_name_ck", sql.raw(`name in (${USAGE_EVENTS.map((n) => `'${n}'`).join(", ")})`)),
    index("usage_events_user_idx").on(t.userId, t.occurredAt),
    ownerPolicy("usage_events"),
  ],
)

export const NOTIFY_TYPES = ["task", "event", "subscription", "budget", "summary", "credit_card", "debt", "habit", "backup"] as const
export type NotifyType = (typeof NOTIFY_TYPES)[number]

export const userSettings = pgTable(
  "user_settings",
  {
    userId: uuid()
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    // AC-07: auto = light by day, dark at dusk and night (lib/mood.ts)
    theme: text().notNull().default("auto"),
    timezone: text().notNull().default("Asia/Jakarta"),
    currency: char({ length: 3 }).notNull().default("IDR"),
    weekStart: smallint().notNull().default(1),
    weeklyTaskTarget: smallint().notNull().default(80),
    quietStart: time().notNull().default("22:00"),
    quietEnd: time().notNull().default("06:00"),
    dailySummaryTime: time().notNull().default("21:00"),
    notifyPrefs: jsonb()
      .$type<Record<NotifyType, boolean>>()
      .notNull()
      .default({ task: true, event: true, subscription: true, budget: true, summary: true, credit_card: true, debt: true, habit: true, backup: true }),
    hideBalance: boolean().notNull().default(false),
    // AI-11: the Assistant stays off until the user accepts what is sent to Google
    aiEnabled: boolean().notNull().default(false),
    aiConsentedAt: timestamp({ withTimezone: true }),
    // TY-14: what the weekly goal card tracks; refId = the savings goal
    weeklyGoalKind: text().$type<"tasks" | "budget" | "savings">().notNull().default("tasks"),
    weeklyGoalRefId: uuid(),
    // TY-10: card order per column and hidden cards; null = default layout
    todayLayout: jsonb().$type<TodayLayout>(),
    usageEventsEnabled: boolean().notNull().default(true),
    // TY-19: first day of the last week that was reviewed
    reviewedWeek: date(),
    // AC-30: when the last export started
    lastExportAt: timestamp({ withTimezone: true }),
    // TY-15: ids of the sample rows, so one tap removes exactly them; null = none
    sampleData: jsonb().$type<SampleData>(),
    ...timestamps,
  },
  (t) => [
    check("user_settings_theme_ck", sql`${t.theme} in ('light', 'dark', 'system', 'auto')`),
    check("user_settings_week_start_ck", sql`${t.weekStart} between 1 and 7`),
    check("user_settings_target_ck", sql`${t.weeklyTaskTarget} between 0 and 100`),
    check("user_settings_goal_kind_ck", sql`${t.weeklyGoalKind} in ('tasks', 'budget', 'savings')`),
    ownerPolicy("user_settings"),
  ],
)

/**
 * QLT-01: server errors, one row per day, place and kind. No user and no content (the message is left out),
 * so like sessions it has no row-level security. Purged after 90 days.
 */
export const errorLog = pgTable(
  "error_log",
  {
    id: id(),
    day: date().notNull(),
    kind: text().notNull(),
    route: text().notNull(),
    name: text().notNull(),
    code: text().notNull(),
    // Next.js prints the same one next to the full error in the server log
    digest: text().notNull(),
    count: integer().notNull().default(1),
    lastAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("error_log_uq").on(t.day, t.kind, t.route, t.name, t.code)],
)

export const pushDevices = pgTable(
  "push_devices",
  {
    id: id(),
    userId: userId(),
    // SEC-03: signing the device out, here or from another one, ends its push. Null: registered before this column
    sessionId: uuid().references(() => sessions.id, { onDelete: "cascade" }),
    endpoint: text().notNull().unique(),
    p256dh: text().notNull(),
    authKey: text().notNull(),
    deviceLabel: text(),
    lastSeenAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (t) => [index("push_devices_user_idx").on(t.userId), ownerPolicy("push_devices")],
)

export const notifications = pgTable(
  "notifications",
  {
    id: id(),
    userId: userId(),
    type: text().$type<NotifyType>().notNull(),
    sourceType: text(),
    sourceId: uuid(),
    title: text().notNull(),
    body: text().notNull(),
    scheduledFor: timestamp({ withTimezone: true }).notNull(),
    sentAt: timestamp({ withTimezone: true }),
    readAt: timestamp({ withTimezone: true }),
    // pushes retried after a temporary failure on every device (429, 5xx, network)
    attempts: smallint().notNull().default(0),
    ...timestamps,
  },
  (t) => [
    check("notifications_type_ck", sql`${t.type} in ('task', 'event', 'subscription', 'budget', 'summary', 'credit_card', 'debt', 'habit', 'backup')`),
    // one notification per source per scheduled time
    uniqueIndex("notifications_source_uq").on(t.userId, t.sourceType, t.sourceId, t.scheduledFor),
    index("notifications_pending_idx").on(t.scheduledFor).where(sql`${t.sentAt} is null`),
    index("notifications_user_idx").on(t.userId, t.scheduledFor),
    ownerPolicy("notifications"),
  ],
)
