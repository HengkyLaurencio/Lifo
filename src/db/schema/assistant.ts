import { sql } from "drizzle-orm"
import { check, date, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core"
import { id, ownerPolicy, timestamps } from "./_common"
import { users } from "./auth"

const userId = () =>
  uuid()
    .notNull()
    .references(() => users.id, { onDelete: "cascade" })

/** AI-12: the user's own Gemini API key, AES-256-GCM encrypted (base64 text instead of bytea: simpler to carry). Never exported. */
export const userAiKeys = pgTable(
  "user_ai_keys",
  {
    userId: uuid()
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    ciphertext: text().notNull(), // ciphertext + 16-byte auth tag
    iv: text().notNull(),
    last4: text().notNull(),
    verifiedAt: timestamp({ withTimezone: true }).notNull(),
    failedAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  () => [ownerPolicy("user_ai_keys")],
)

export type AiAffected = { table: string; id: string; before?: Record<string, unknown> }[]

/** AI-04/05/06: a write the Assistant proposed; executed only by the user's Confirm, logged, undoable. No chat text. */
export const aiActions = pgTable(
  "ai_actions",
  {
    id: id(),
    userId: userId(),
    tool: text().notNull(),
    summary: text().notNull(),
    input: jsonb().notNull(),
    status: text().$type<"proposed" | "confirmed" | "undone">().notNull().default("proposed"),
    affected: jsonb().$type<AiAffected>(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    confirmedAt: timestamp({ withTimezone: true }),
    undoneAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    check("ai_actions_status_ck", sql`${t.status} in ('proposed', 'confirmed', 'undone')`),
    index("ai_actions_user_idx").on(t.userId, t.createdAt.desc()),
    ownerPolicy("ai_actions"),
  ],
)

/** Requests per day, shown in Settings (no cap of Lifo's own). */
export const aiUsage = pgTable(
  "ai_usage",
  {
    userId: userId(),
    day: date().notNull(),
    requests: integer().notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.userId, t.day] }), ownerPolicy("ai_usage")],
)
