import { createHmac, randomBytes } from "node:crypto"
import { eq } from "drizzle-orm"
import { db } from "@/db"
import { sessions, users } from "@/db/schema"
import { seedUser } from "@/lib/seed"

// E2E_RUN=a lets two runs share one dev server: each gets its own user and files
const run = process.env.E2E_RUN ? `-${process.env.E2E_RUN}` : ""
export const STATE = `e2e/.auth${run}.json`
export const USER_FILE = `e2e/.user${run}.json`

/** A test user with a PIN and an unlocked session; returns the signed Better Auth cookie value. */
export async function createTestUser() {
  if (process.env.E2E !== "1") throw new Error("Test users are only created by `pnpm e2e`")
  const secret = process.env.BETTER_AUTH_SECRET
  if (!secret) throw new Error("BETTER_AUTH_SECRET is not set")
  const now = new Date()
  const [u] = await db
    .insert(users)
    .values({ name: "E2E Tester", email: `e2e-${Date.now()}${run}@test.invalid`, pinHash: "e2e-no-pin", pinSetAt: now, pinVerifiedAt: now, onboardedAt: now })
    .returning({ id: users.id })
  await seedUser(u.id)
  const token = randomBytes(24).toString("base64url")
  await db.insert(sessions).values({
    userId: u.id,
    token,
    expiresAt: new Date(Date.now() + 24 * 60 * 60_000),
    userAgent: "Playwright",
    unlockedAt: now,
    lastSeenAt: now,
  })
  // same format as better-call's signCookieValue: `${value}.${base64 HMAC-SHA256}`, URI-encoded
  const signature = createHmac("sha256", secret).update(token).digest("base64")
  return { userId: u.id, cookie: encodeURIComponent(`${token}.${signature}`) }
}

/** Keep the test session unlocked (the app locks after a minute without a heartbeat). */
export async function unlock(userId: string) {
  const now = new Date()
  await db.update(sessions).set({ unlockedAt: now, lastSeenAt: now }).where(eq(sessions.userId, userId))
}

export async function deleteTestUser(userId: string) {
  await db.delete(users).where(eq(users.id, userId))
}
