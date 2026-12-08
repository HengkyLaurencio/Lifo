import { Pool } from "@neondatabase/serverless"
import { sql } from "drizzle-orm"
import { drizzle } from "drizzle-orm/neon-serverless"
import * as schema from "./schema"

const url = process.env.DATABASE_URL
if (!url) throw new Error("DATABASE_URL is not set (see .env.example)")

/**
 * Runtime connection as role `lifo_app` (subject to RLS).
 * Auth tables are accessed directly; data tables only through withUser().
 */
export const db = drizzle({ client: new Pool({ connectionString: url }), schema, casing: "snake_case" })

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]

/** Run queries as the data owner: RLS only exposes rows with this user_id. */
export function withUser<T>(userId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.user_id', ${userId}, true)`)
    return fn(tx)
  })
}
