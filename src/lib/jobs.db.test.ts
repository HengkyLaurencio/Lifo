// Jobs on a throwaway user: types turned off are never sent, quiet hours hold pushes, bills create
// pending charges, and purge removes a deleted account with all its data. `pnpm test:db`.
import { eq, inArray } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { sendNotification } from "web-push"
import { db, withUser } from "@/db"
import { categories, debts, links, notifications, pushDevices, subscriptionCharges, subscriptions, taskLists, tasks, transactions, users, userSettings, wallets } from "@/db/schema"
import { dropMovedCharge } from "./subscriptions-db"
import { purgeUser, runBills, runPurge, runSend } from "./jobs"

vi.mock("web-push", () => ({ sendNotification: vi.fn() }))

let u = ""
const noon = new Date("2026-12-08T05:00:00Z") // 12:00 in Asia/Jakarta
const night = new Date("2026-12-08T16:00:00Z") // 23:00 in Asia/Jakarta

const rows = () => withUser(u, (tx) => tx.select().from(notifications))

beforeAll(async () => {
  const [row] = await db.insert(users).values({ name: "Jobs test", email: `jobs-${Date.now()}@test.invalid` }).returning({ id: users.id })
  u = row.id
  await withUser(u, async (tx) => {
    await tx
      .insert(userSettings)
      .values({ userId: u, notifyPrefs: { task: true, event: true, subscription: false, budget: true, summary: true, credit_card: true, debt: true, habit: true, backup: true } })
    const [w] = await tx.insert(wallets).values({ userId: u, name: "Cash", type: "cash", openingBalance: 0 }).returning()
    const [c] = await tx.insert(categories).values({ userId: u, name: "Subscriptions", kind: "expense" }).returning()
    await tx.insert(transactions).values({ userId: u, walletId: w.id, categoryId: c.id, type: "expense", amount: 1000, occurredOn: "2026-12-01" })
    await tx.insert(subscriptions).values({
      userId: u,
      name: "Music",
      amount: 54_990,
      cycleUnit: "month",
      cycleCount: 1,
      nextBillingDate: "2026-12-09",
      billingAnchorDay: 9,
      walletId: w.id,
      categoryId: c.id,
      reminderDaysBefore: 1,
    })
  })
})

afterAll(async () => {
  if (u) await purgeUser(u).catch(() => {})
})

describe("send job", () => {
  it("drops turned-off types and holds pushes during quiet hours", async () => {
    await withUser(u, (tx) =>
      tx.insert(notifications).values([
        { userId: u, type: "subscription", title: "Music", body: "Music IDR 54,990 is billed tomorrow", scheduledFor: new Date(night.getTime() - 60_000) },
        { userId: u, type: "task", title: "Call mom", body: "Today, 10:59 PM", scheduledFor: new Date(night.getTime() - 60_000) },
      ]),
    )
    await runSend(night, [u])
    let r = await rows()
    expect(r.map((n) => n.type)).toEqual(["task"]) // subscription type is off → deleted
    expect(r[0].sentAt).toBeNull() // 23:00 is inside 22:00–06:00

    await runSend(new Date(night.getTime() + 8 * 3_600_000), [u]) // 07:00 next day
    r = await rows()
    expect(r[0].sentAt).not.toBeNull()
  })
})

describe("send job: next due time and retries", () => {
  const send = vi.mocked(sendNotification)
  const clear = () => withUser(u, (tx) => tx.delete(notifications))
  const task = async (at: Date) =>
    (await withUser(u, (tx) => tx.insert(notifications).values({ userId: u, type: "task", title: "Pay rent", body: "Today", scheduledFor: at }).returning()))[0]
  const failWith = (statusCode: number) => send.mockRejectedValue(Object.assign(new Error(`push ${statusCode}`), { statusCode }))

  beforeAll(async () => {
    Object.assign(process.env, { VAPID_SUBJECT: "mailto:test@test.invalid", NEXT_PUBLIC_VAPID_PUBLIC_KEY: "test", VAPID_PRIVATE_KEY: "test" })
    await withUser(u, (tx) => tx.insert(pushDevices).values({ userId: u, endpoint: `https://push.test.invalid/${u}`, p256dh: "k", authKey: "a" }))
  })

  it("is the earliest future notification, else the next daily summary", async () => {
    await clear()
    expect((await runSend(noon, [u])).nextDue).toBe(Date.parse("2026-12-08T14:00:00Z")) // 21:00 WIB summary
    const t = await task(new Date(noon.getTime() + 2 * 3_600_000))
    expect((await runSend(noon, [u])).nextDue).toBe(t.scheduledFor.getTime())
  })

  it("is the end of quiet hours while a push is held", async () => {
    await clear()
    await task(new Date(night.getTime() - 60_000))
    expect((await runSend(night, [u])).nextDue).toBe(Date.parse("2026-12-08T23:00:00Z")) // 06:00 WIB
  })

  it("pushes what quiet hours held, once they end (NTF-01)", async () => {
    await clear()
    send.mockReset()
    await task(new Date(night.getTime() - 60_000))
    await runSend(night, [u])
    expect(send).not.toHaveBeenCalled()
    await runSend(new Date("2026-12-08T23:00:30Z"), [u]) // 06:00 WIB
    expect(send).toHaveBeenCalledTimes(1)
  })

  it("retries a push that failed on every device for a temporary reason", async () => {
    await clear()
    failWith(503)
    await task(new Date(noon.getTime() - 60_000))
    expect((await runSend(noon, [u])).nextDue).toBe(noon.getTime())
    const [n] = await rows()
    expect(n.sentAt).toBeNull()
    expect(n.attempts).toBe(1)
  })

  it("drops a device the browser unsubscribed, without retrying", async () => {
    await clear()
    failWith(410)
    await task(new Date(noon.getTime() - 60_000))
    await runSend(noon, [u])
    const [n] = await rows()
    expect(n.sentAt).not.toBeNull()
    expect(n.attempts).toBe(0)
    expect(await withUser(u, (tx) => tx.select().from(pushDevices))).toEqual([])
  })
})

describe("bills job", () => {
  it("creates one pending charge when the bill enters its reminder window", async () => {
    await runBills(noon, [u])
    await runBills(noon, [u]) // idempotent
    const c = await withUser(u, (tx) => tx.select().from(subscriptionCharges))
    expect(c.map((x) => [x.dueDate, x.status])).toEqual([["2026-12-09", "pending"]])
  })

  it("reminds about what is left of a debt, once, also when it was added late (FIN-05, NTF-03)", async () => {
    const remind = async () => (await rows()).filter((n) => n.type === "debt").map((n) => [n.body, n.scheduledFor.toISOString()])
    await withUser(u, async (tx) => {
      const [d] = await tx.insert(debts).values({ userId: u, direction: "i_owe", person: "Budi", amount: 100_000, dueDate: "2026-12-09" }).returning()
      const [t] = await tx.select().from(transactions)
      await tx.insert(transactions).values({ userId: u, walletId: t.walletId, categoryId: t.categoryId, type: "expense", amount: 40_000, occurredOn: "2026-12-08", debtId: d.id })
    })
    await runBills(noon, [u]) // 12:00 on Dec 8: 8:00 AM today has passed
    expect(await remind()).toEqual([["IDR 60,000 is due today", "2026-12-09T01:00:00.000Z"]])
    await runBills(new Date("2026-12-08T17:05:00Z"), [u])
    expect(await remind()).toHaveLength(1)
  })

  it("reminds about a credit card's balance once, and not when it is paid off", async () => {
    const [card, clear] = await withUser(u, (tx) =>
      tx
        .insert(wallets)
        .values(["Visa", "Paid card"].map((name, i) => ({ userId: u, name, type: "credit" as const, openingBalance: i ? 0 : -750_000, dueDay: 10 })))
        .returning(),
    )
    await runBills(noon, [u])
    await runBills(noon, [u])
    const r = (await rows()).filter((n) => n.sourceType === "wallets")
    expect(r.map((n) => n.sourceId)).toEqual([card.id])
    expect(r[0].body).toContain("IDR 750,000 is due")
    await withUser(u, (tx) => tx.delete(wallets).where(inArray(wallets.id, [card.id, clear.id])))
  })
  it("moving the bill drops the unpaid charge on its old date, and only that one (FIN-06)", async () => {
    const left = await withUser(u, async (tx) => {
      const [s] = await tx.select().from(subscriptions)
      await tx.insert(subscriptionCharges).values({ userId: u, subscriptionId: s.id, dueDate: "2026-11-09", amount: s.amount })
      const [moved] = await tx.update(subscriptions).set({ nextBillingDate: "2026-12-20" }).where(eq(subscriptions.id, s.id)).returning()
      await dropMovedCharge(tx, moved, "2026-12-09")
      return tx.select().from(subscriptionCharges)
    })
    expect(left.map((x) => x.dueDate)).toEqual(["2026-11-09"])
  })
})

describe("backup reminder (AC-30)", () => {
  const settings = (v: Partial<typeof userSettings.$inferInsert>) => withUser(u, (tx) => tx.update(userSettings).set(v).where(eq(userSettings.userId, u)))
  const reminders = async () => (await rows()).filter((n) => n.type === "backup")
  const daysAgo = (n: number, from = noon) => new Date(from.getTime() - n * 86_400_000)

  it("comes when the last export is over 30 days old, at most every 30 days", async () => {
    await settings({ lastExportAt: daysAgo(29) })
    await runBills(noon, [u])
    expect(await reminders()).toEqual([])
    await settings({ lastExportAt: daysAgo(31) })
    await runBills(noon, [u])
    await runBills(noon, [u])
    const later = (days: number) => runBills(daysAgo(-days), [u])
    await later(5)
    const [n, ...more] = await reminders()
    expect(more).toEqual([])
    expect([n.body, n.scheduledFor.toISOString()]).toEqual(["Your last export is over 30 days old. Download a copy in Settings.", "2026-12-09T01:00:00.000Z"])
    await later(32)
    expect(await reminders()).toHaveLength(2)
  })
  it("counts from the start of the account without an export, and stays quiet when it is off", async () => {
    await withUser(u, (tx) => tx.delete(notifications))
    const { notifyPrefs } = await withUser(u, async (tx) => (await tx.select().from(userSettings))[0])
    await settings({ lastExportAt: null, createdAt: daysAgo(31), notifyPrefs: { ...notifyPrefs, backup: false } })
    await runBills(noon, [u])
    expect(await reminders()).toEqual([])
    await settings({ notifyPrefs })
    await runBills(noon, [u])
    expect((await reminders()).map((n) => n.body)).toEqual(["You haven't exported your data yet. Download a copy in Settings."])
  })
})

describe("purge job", () => {
  it("clears old notifications and links to deleted records (NTF-08)", async () => {
    const left = await withUser(u, async (tx) => {
      const [w] = await tx.select().from(wallets)
      const [t] = await tx.select().from(transactions)
      await tx.delete(notifications)
      await tx.insert(notifications).values([91, 89].map((days) => ({ userId: u, type: "task" as const, title: `${days} days`, body: "", scheduledFor: new Date(noon.getTime() - days * 86_400_000) })))
      await tx.insert(links).values([
        { userId: u, aKind: "transaction", aId: t.id, bKind: "wallet", bId: w.id },
        { userId: u, aKind: "task", aId: crypto.randomUUID(), bKind: "wallet", bId: w.id },
      ])
    }).then(async () => {
      await runPurge(noon, [u])
      return withUser(u, async (tx) => ({ n: await tx.select().from(notifications), l: await tx.select().from(links) }))
    })
    expect(left.n.map((n) => n.title)).toEqual(["89 days"])
    expect(left.l.map((l) => l.aKind)).toEqual(["transaction"])
  })
  it("permanently deletes an account 30 days after deletion, tasks included", async () => {
    await withUser(u, async (tx) => {
      const [list] = await tx.insert(taskLists).values({ userId: u, name: "Inbox", isInbox: true, position: 0 }).returning()
      await tx.insert(tasks).values({ userId: u, listId: list.id, title: "Call mom", position: 0 })
    })
    await db.update(users).set({ deletedAt: new Date(noon.getTime() - 31 * 86_400_000) }).where(eq(users.id, u))
    expect(await runPurge(noon, [u])).toEqual({ users: 1 })
    expect(await db.select().from(users).where(eq(users.id, u))).toEqual([])
    u = ""
  })
})
