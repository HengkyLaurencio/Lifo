// Paid bills and their transactions: FIN-03 (delete and restore) and FIN-15 (several unpaid bills). `pnpm test:db`.
import { eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it } from "vitest"
import { db, withUser } from "@/db"
import { categories, subscriptionCharges, subscriptions, transactions, users, userSettings, wallets } from "@/db/schema"
import { purgeUser } from "./jobs"
import { settleCharge } from "./subscriptions-db"

const tz = "Asia/Jakarta"
let u = ""
let bill = ""

beforeEach(async () => {
  if (u) await purgeUser(u)
  const [row] = await db.insert(users).values({ name: "Charges test", email: `charges-${crypto.randomUUID()}@test.invalid` }).returning({ id: users.id })
  u = row.id
  await withUser(u, async (tx) => {
    await tx.insert(userSettings).values({ userId: u, timezone: tz })
    const [w] = await tx.insert(wallets).values({ userId: u, name: "Cash", type: "cash", openingBalance: 0 }).returning()
    const [c] = await tx.insert(categories).values({ userId: u, name: "Home", kind: "expense" }).returning()
    const [s] = await tx
      .insert(subscriptions)
      .values({ userId: u, name: "Rent", amount: 900_000, cycleUnit: "month", nextBillingDate: "2026-10-05", billingAnchorDay: 5, walletId: w.id, categoryId: c.id })
      .returning()
    bill = s.id
  })
})

afterAll(async () => {
  if (u) await purgeUser(u)
})

const charges = async () =>
  (await withUser(u, (tx) => tx.select().from(subscriptionCharges).orderBy(subscriptionCharges.dueDate))).map((c) => [c.dueDate, c.status])
const pay = (due: string, paid = true) => withUser(u, (tx) => settleCharge(tx, u, tz, bill, due, paid))
const all = () => withUser(u, (tx) => tx.select().from(transactions).orderBy(transactions.createdAt))
const setDeleted = (id: string, deletedAt: Date | null) => withUser(u, (tx) => tx.update(transactions).set({ deletedAt }).where(eq(transactions.id, id)))

describe("FIN-03: the transaction of a paid bill", () => {
  it("makes the bill unpaid when deleted, and paid again when restored", async () => {
    await pay("2026-10-05")
    const [t] = await all()
    await setDeleted(t.id, new Date())
    expect(await charges()).toEqual([["2026-10-05", "pending"]])
    await setDeleted(t.id, null)
    expect(await charges()).toEqual([["2026-10-05", "paid"]])
  })

  it("leaves the bill to a second payment made meanwhile", async () => {
    await pay("2026-10-05")
    const [first] = await all()
    await setDeleted(first.id, new Date())
    expect(await pay("2026-10-05")).toMatchObject({ ok: true })
    const second = (await all()).find((t) => t.id !== first.id)!
    await setDeleted(first.id, null)
    await setDeleted(second.id, new Date())
    expect(await charges()).toEqual([["2026-10-05", "pending"]])
  })

  it("doesn't undo a skip, and a permanent delete leaves the bill unpaid", async () => {
    await pay("2026-10-05")
    const [t] = await all()
    await setDeleted(t.id, new Date())
    await pay("2026-10-05", false)
    await setDeleted(t.id, null)
    expect(await charges()).toEqual([["2026-10-05", "skipped"]])

    await pay("2026-11-05")
    const paid = (await all()).find((x) => x.id !== t.id)!
    await setDeleted(paid.id, new Date())
    await withUser(u, (tx) => tx.delete(transactions).where(eq(transactions.id, paid.id)))
    expect((await charges())[1]).toEqual(["2026-11-05", "pending"])
  })
})
