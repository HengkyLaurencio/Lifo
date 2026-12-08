import { Pool } from "@neondatabase/serverless"
import { sql } from "drizzle-orm"
import { drizzle } from "drizzle-orm/neon-serverless"
import * as schema from "./schema"

const url = process.env.DATABASE_URL
if (!url) throw new Error("DATABASE_URL belum diisi (lihat .env.example)")

/**
 * Koneksi runtime sebagai role `lifo_app` (tunduk RLS).
 * Tabel auth bisa diakses langsung; tabel data hanya lewat withUser().
 */
export const db = drizzle({ client: new Pool({ connectionString: url }), schema, casing: "snake_case" })

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]

/** Jalankan query sebagai pemilik data: RLS hanya membuka baris dengan user_id ini. */
export function withUser<T>(userId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.user_id', ${userId}, true)`)
    return fn(tx)
  })
}
