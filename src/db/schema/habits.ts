import { sql } from "drizzle-orm"
import { check, date, index, integer, pgTable, primaryKey, text, time, timestamp, uuid } from "drizzle-orm/pg-core"
import type { Weekday } from "../../lib/repeat"
import { id, ownerPolicy, timestamps } from "./_common"
import { users } from "./auth"
import type { Tone } from "./todo"

const userId = () =>
  uuid()
    .notNull()
    .references(() => users.id, { onDelete: "cascade" })

export const habits = pgTable(
  "habits",
  {
    id: id(),
    userId: userId(),
    name: text().notNull(),
    tone: text().$type<Tone>().notNull().default("brand"),
    days: text().array().$type<Weekday[]>().notNull(),
    // days before it are blank, not missed
    startsOn: date().notNull(),
    reminderTime: time(),
    position: integer().notNull(),
    archivedAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    check("habits_name_ck", sql`char_length(${t.name}) between 1 and 80`),
    check("habits_tone_ck", sql`${t.tone} in ('brand', 'peach')`),
    check("habits_days_ck", sql`cardinality(${t.days}) between 1 and 7 and ${t.days} <@ array['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA']`),
    index("habits_user_idx").on(t.userId, t.position),
    ownerPolicy("habits"),
  ],
)

/** HB-02: a row means done on that day, in the user's own calendar. */
export const habitChecks = pgTable(
  "habit_checks",
  {
    habitId: uuid()
      .notNull()
      .references(() => habits.id, { onDelete: "cascade" }),
    userId: userId(),
    day: date().notNull(),
  },
  (t) => [primaryKey({ columns: [t.habitId, t.day] }), index("habit_checks_user_idx").on(t.userId, t.day), ownerPolicy("habit_checks")],
)
