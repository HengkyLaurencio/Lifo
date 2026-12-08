import { sql } from "drizzle-orm"
import { pgPolicy, pgRole, timestamp, uuid } from "drizzle-orm/pg-core"

/** Role runtime aplikasi (dibuat di Neon console, tanpa BYPASSRLS). */
export const appRole = pgRole("lifo_app").existing()

/** user_id milik request, di-set oleh withUser() lewat set_config(..., true). */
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

/** RLS: baris hanya terlihat/bisa ditulis oleh pemiliknya. */
export const ownerPolicy = (table: string) =>
  pgPolicy(`${table}_owner`, {
    for: "all",
    to: appRole,
    using: sql`user_id = ${currentUserId}`,
    withCheck: sql`user_id = ${currentUserId}`,
  })

/** RLS untuk tabel penghubung: ikut RLS tabel induk lewat EXISTS. */
export const parentPolicy = (table: string, parent: string, fk: string) =>
  pgPolicy(`${table}_owner`, {
    for: "all",
    to: appRole,
    using: sql.raw(`exists (select 1 from ${parent} p where p.id = ${fk})`),
    withCheck: sql.raw(`exists (select 1 from ${parent} p where p.id = ${fk})`),
  })
