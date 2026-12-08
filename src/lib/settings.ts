import "server-only"
import { eq } from "drizzle-orm"
import { cache } from "react"
import { withUser } from "@/db"
import { userSettings } from "@/db/schema"

/** Pengaturan pengguna (dibuat saat daftar; fallback bawaan bila belum ada). */
export const getSettings = cache(async (userId: string) => {
  const [s] = await withUser(userId, (tx) => tx.select().from(userSettings).where(eq(userSettings.userId, userId)))
  return s ?? { theme: "system", timezone: "Asia/Jakarta", weekStart: 1 }
})
