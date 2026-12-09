import { sql } from "drizzle-orm"
import { boolean, char, check, index, jsonb, pgTable, smallint, text, time, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core"
import { id, ownerPolicy, timestamps } from "./_common"
import { users } from "./auth"

const userId = () =>
  uuid()
    .notNull()
    .references(() => users.id, { onDelete: "cascade" })

export const NOTIFY_TYPES = ["task", "event", "subscription", "budget", "summary", "credit_card", "debt"] as const
export type NotifyType = (typeof NOTIFY_TYPES)[number]

export const userSettings = pgTable(
  "user_settings",
  {
    userId: uuid()
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    theme: text().notNull().default("system"),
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
      .default({ task: true, event: true, subscription: true, budget: true, summary: true, credit_card: true, debt: true }),
    hideBalance: boolean().notNull().default(false),
    // AI-11: the Assistant stays off until the user accepts what is sent to Google
    aiEnabled: boolean().notNull().default(false),
    aiConsentedAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    check("user_settings_theme_ck", sql`${t.theme} in ('light', 'dark', 'system')`),
    check("user_settings_week_start_ck", sql`${t.weekStart} between 1 and 7`),
    check("user_settings_target_ck", sql`${t.weeklyTaskTarget} between 0 and 100`),
    ownerPolicy("user_settings"),
  ],
)

export const pushDevices = pgTable(
  "push_devices",
  {
    id: id(),
    userId: userId(),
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
    ...timestamps,
  },
  (t) => [
    check("notifications_type_ck", sql`${t.type} in ('task', 'event', 'subscription', 'budget', 'summary', 'credit_card', 'debt')`),
    // one notification per source per scheduled time
    uniqueIndex("notifications_source_uq").on(t.userId, t.sourceType, t.sourceId, t.scheduledFor),
    index("notifications_pending_idx").on(t.scheduledFor).where(sql`${t.sentAt} is null`),
    index("notifications_user_idx").on(t.userId, t.scheduledFor),
    ownerPolicy("notifications"),
  ],
)
