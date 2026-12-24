import { sql } from "drizzle-orm"
import {
  type AnyPgColumn,
  boolean,
  check,
  date,
  index,
  integer,
  pgTable,
  primaryKey,
  smallint,
  text,
  time,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core"
import { deletedAt, id, ownerPolicy, parentPolicy, timestamps } from "./_common"
import { events } from "./agenda"
import { users } from "./auth"

const userId = () =>
  uuid()
    .notNull()
    .references(() => users.id, { onDelete: "cascade" })

export const TONES = ["brand", "peach"] as const
export type Tone = (typeof TONES)[number]

/** Shared by Todo and Notes. */
export const labels = pgTable(
  "labels",
  {
    id: id(),
    userId: userId(),
    name: text().notNull(),
    tone: text().$type<Tone>().notNull().default("brand"),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("labels_name_uq").on(t.userId, sql`lower(${t.name})`),
    check("labels_tone_ck", sql`${t.tone} in ('brand', 'peach')`),
    ownerPolicy("labels"),
  ],
)

export const taskLists = pgTable(
  "task_lists",
  {
    id: id(),
    userId: userId(),
    name: text().notNull(),
    icon: text(),
    isInbox: boolean().notNull().default(false),
    position: integer().notNull(),
    archivedAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("task_lists_inbox_uq").on(t.userId).where(sql`${t.isInbox}`),
    index("task_lists_user_idx").on(t.userId, t.position),
    ownerPolicy("task_lists"),
  ],
)

export const tasks = pgTable(
  "tasks",
  {
    id: id(),
    userId: userId(),
    // deleting a list: the app moves its tasks to Inbox first
    listId: uuid()
      .notNull()
      .references(() => taskLists.id, { onDelete: "restrict" }),
    parentTaskId: uuid().references((): AnyPgColumn => tasks.id, { onDelete: "cascade" }),
    eventId: uuid().references(() => events.id, { onDelete: "set null" }),
    title: text().notNull(),
    notes: text(),
    dueDate: date(),
    dueTime: time(),
    priority: smallint().notNull().default(0),
    status: text().$type<"open" | "done">().notNull().default("open"),
    completedAt: timestamp({ withTimezone: true }),
    reminderMinutes: integer(),
    // TD-23
    estimateMinutes: integer(),
    recurrenceRule: text(),
    position: integer().notNull(),
    deletedAt: deletedAt(),
    ...timestamps,
  },
  (t) => [
    check("tasks_title_ck", sql`char_length(${t.title}) between 1 and 500`),
    check("tasks_due_time_ck", sql`${t.dueTime} is null or ${t.dueDate} is not null`),
    check("tasks_priority_ck", sql`${t.priority} between 0 and 3`),
    check("tasks_estimate_ck", sql`${t.estimateMinutes} between 5 and 1440`),
    check("tasks_status_ck", sql`${t.status} in ('open', 'done')`),
    index("tasks_due_idx").on(t.userId, t.status, t.dueDate).where(sql`${t.deletedAt} is null`),
    index("tasks_list_position_idx").on(t.listId, t.position),
    ownerPolicy("tasks"),
  ],
)

export const taskLabels = pgTable(
  "task_labels",
  {
    taskId: uuid()
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    labelId: uuid()
      .notNull()
      .references(() => labels.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.taskId, t.labelId] }), parentPolicy("task_labels", "tasks", "task_id")],
)
