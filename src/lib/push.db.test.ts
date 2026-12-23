// SEC-03: signing a device out, also from another one, stops its push. `pnpm test:db`.
import { eq } from "drizzle-orm"
import { afterAll, expect, it } from "vitest"
import { db, withUser } from "@/db"
import { pushDevices, sessions, users } from "@/db/schema"

let u = ""
afterAll(async () => {
  if (u) await db.delete(users).where(eq(users.id, u))
})

it("a session that ends takes its push device with it, and no other", async () => {
  const [row] = await db.insert(users).values({ name: "Push test", email: `push-${Date.now()}@test.invalid` }).returning({ id: users.id })
  u = row.id
  const [phone, laptop] = await db
    .insert(sessions)
    .values(["phone", "laptop"].map((n) => ({ userId: u, token: `${n}-${u}`, expiresAt: new Date(Date.now() + 86_400_000) })))
    .returning({ id: sessions.id })
  const device = (name: string, sessionId: string | null) => ({ userId: u, endpoint: `https://push.test.invalid/${name}-${u}`, p256dh: "k", authKey: "a", deviceLabel: name, sessionId })
  await withUser(u, (tx) => tx.insert(pushDevices).values([device("phone", phone.id), device("laptop", laptop.id), device("older", null)]))
  await db.delete(sessions).where(eq(sessions.id, phone.id))
  expect((await withUser(u, (tx) => tx.select().from(pushDevices))).map((d) => d.deviceLabel).sort()).toEqual(["laptop", "older"])
})
