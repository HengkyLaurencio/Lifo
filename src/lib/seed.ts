import "server-only"
import { withUser } from "@/db"
import { calendars, categories, taskLists, userSettings } from "@/db/schema"

/** FN-03: default categories, copied per user at sign-up. Icon = Lucide name. */
export const DEFAULT_CATEGORIES = [
  { name: "Food", kind: "expense", icon: "utensils" },
  { name: "Transport", kind: "expense", icon: "bus" },
  { name: "Shopping", kind: "expense", icon: "shopping-bag" },
  { name: "Bills", kind: "expense", icon: "receipt" },
  { name: "Entertainment", kind: "expense", icon: "clapperboard" },
  { name: "Subscriptions", kind: "expense", icon: "repeat", isSystem: true, tone: "peach" },
  { name: "Other", kind: "expense", icon: "ellipsis", isSystem: true },
  { name: "Salary", kind: "income", icon: "banknote" },
  { name: "Other", kind: "income", icon: "ellipsis", isSystem: true },
] as const

/** Starter data for every new user: settings, Inbox, default calendar, categories. */
export async function seedUser(userId: string) {
  await withUser(userId, async (tx) => {
    await tx.insert(userSettings).values({ userId }).onConflictDoNothing()
    await tx.insert(taskLists).values({ userId, name: "Inbox", icon: "inbox", isInbox: true, position: 0 })
    await tx.insert(calendars).values({ userId, name: "Personal", tone: "brand", isDefault: true })
    await tx.insert(categories).values(DEFAULT_CATEGORIES.map((c) => ({ userId, ...c })))
  })
}
