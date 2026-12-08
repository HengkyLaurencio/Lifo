import "server-only"
import { withUser } from "@/db"
import { calendars, categories, taskLists, userSettings } from "@/db/schema"

/** KU-03: kategori bawaan, disalin per pengguna saat daftar. Ikon = nama Lucide. */
const DEFAULT_CATEGORIES = [
  { name: "Makan", kind: "expense", icon: "utensils" },
  { name: "Transport", kind: "expense", icon: "bus" },
  { name: "Belanja", kind: "expense", icon: "shopping-bag" },
  { name: "Tagihan", kind: "expense", icon: "receipt" },
  { name: "Hiburan", kind: "expense", icon: "clapperboard" },
  { name: "Langganan", kind: "expense", icon: "repeat", isSystem: true, tone: "peach" },
  { name: "Lainnya", kind: "expense", icon: "ellipsis", isSystem: true },
  { name: "Gaji", kind: "income", icon: "banknote" },
  { name: "Lainnya", kind: "income", icon: "ellipsis", isSystem: true },
] as const

/** Data awal setiap pengguna baru: pengaturan, Kotak masuk, kalender bawaan, kategori. */
export async function seedUser(userId: string) {
  await withUser(userId, async (tx) => {
    await tx.insert(userSettings).values({ userId }).onConflictDoNothing()
    await tx.insert(taskLists).values({ userId, name: "Kotak masuk", icon: "inbox", isInbox: true, position: 0 })
    await tx.insert(calendars).values({ userId, name: "Pribadi", tone: "brand", isDefault: true })
    await tx.insert(categories).values(DEFAULT_CATEGORIES.map((c) => ({ userId, ...c })))
  })
}
