// The unlock rules on a throwaway user: 5 wrong PINs lock for 5 minutes, 10 end the session, and
// guesses sent at the same time can't get past the limit. `pnpm test:db`.
import { hash } from "@node-rs/argon2"
import { eq } from "drizzle-orm"
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest"
import { db } from "@/db"
import { sessions, users } from "@/db/schema"
import { checkPin } from "./pin-check"

const PIN = "274913"
let u = ""
let s = ""
const row = async () => (await db.select().from(users).where(eq(users.id, u)))[0]
const wrong = () => checkPin(u, s, "111222")

beforeAll(async () => {
  u = (await db.insert(users).values({ name: "PIN test", email: `pin-${Date.now()}@test.invalid`, pinHash: await hash(PIN) }).returning({ id: users.id }))[0].id
})
beforeEach(async () => {
  await db.update(users).set({ pinFailedCount: 0, pinLockedUntil: null }).where(eq(users.id, u))
  await db.delete(sessions).where(eq(sessions.userId, u))
  s = (await db.insert(sessions).values({ userId: u, token: crypto.randomUUID(), expiresAt: new Date(Date.now() + 3_600_000) }).returning({ id: sessions.id }))[0].id
})
afterAll(async () => {
  if (u) await db.delete(users).where(eq(users.id, u))
})

describe("checkPin", () => {
  it("accepts the right PIN and forgets earlier mistakes", async () => {
    expect((await wrong()).ok).toBe(false)
    expect(await checkPin(u, s, PIN)).toEqual({ ok: true })
    expect((await row()).pinFailedCount).toBe(0)
  })

  it("locks for 5 minutes after 5 wrong PINs, also for the right one", async () => {
    for (let i = 0; i < 5; i++) await wrong()
    const r = await checkPin(u, s, PIN)
    expect(r).toMatchObject({ ok: false, error: expect.stringContaining("Too many wrong attempts") })
  })

  it("checks at most 5 of 20 guesses sent at once", async () => {
    const r = await Promise.all(Array.from({ length: 20 }, wrong))
    expect(r.filter((x) => !x.ok && !x.error.startsWith("Too many"))).toHaveLength(5)
  })

  it("ends the session at the 10th wrong PIN", async () => {
    await db.update(users).set({ pinFailedCount: 9 }).where(eq(users.id, u))
    expect(await wrong()).toMatchObject({ ok: false, signedOut: true })
    expect(await db.select().from(sessions).where(eq(sessions.id, s))).toHaveLength(0)
  })
})
