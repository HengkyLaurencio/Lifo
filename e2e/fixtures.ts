import { readFileSync } from "node:fs"
import { test as base } from "@playwright/test"
import { unlock, USER_FILE } from "./db"

/** Every test starts with the seeded session unlocked. */
export const test = base.extend<{ userId: string }>({
  userId: [
    async ({}, use) => {
      const { userId } = JSON.parse(readFileSync(USER_FILE, "utf8")) as { userId: string }
      await unlock(userId)
      await use(userId)
    },
    { auto: true },
  ],
})
export { expect } from "@playwright/test"
