import { sql } from "drizzle-orm"
import { pgPolicy, pgRole, timestamp, uuid } from "drizzle-orm/pg-core"

/** The app's runtime role (created in the Neon console, without BYPASSRLS). */
export const appRole = pgRole("lifo_app").existing()

/** The request's user_id, set by withUser() via set_config(..., true). */
export const currentUserId = sql`nullif(current_setting('app.user_id', true), '')::uuid`

export const id = () => uuid().primaryKey().default(sql`uuidv7()`)

export const timestamps = {
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp({ withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
}

export const deletedAt = () => timestamp({ withTimezone: true })

/** RLS: rows are only visible/writable by their owner. */
export const ownerPolicy = (table: string) =>
  pgPolicy(`${table}_owner`, {
    for: "all",
    to: appRole,
    using: sql`user_id = ${currentUserId}`,
    withCheck: sql`user_id = ${currentUserId}`,
  })

/** RLS for join tables: follows the parent table's RLS via EXISTS. */
export const parentPolicy = (table: string, parent: string, fk: string) =>
  pgPolicy(`${table}_owner`, {
    for: "all",
    to: appRole,
    using: sql.raw(`exists (select 1 from ${parent} p where p.id = ${fk})`),
    withCheck: sql.raw(`exists (select 1 from ${parent} p where p.id = ${fk})`),
  })
