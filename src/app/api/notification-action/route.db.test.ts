// AC-22: push buttons, signed per notification, work without a session and only do Done / Snooze / Skip. `pnpm test:db`.
import { eq } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { db, withUser } from "@/db"
import { categories, notifications, subscriptions, taskLists, tasks, users, userSettings, wallets } from "@/db/schema"
import { todayIn } from "@/lib/dates"
import { actionRef } from "@/lib/notify-action"

process.env.NOTIFY_ACTION_SECRET = "test-secret-for-notification-actions"
const { POST } = await import("./route")

let u = ""
let taskId = ""
let subId = ""
const sent = new Date(Date.now() - 60_000)
const post = (ref: string | null, action: string) => POST(new Request("http://x/api/notification-action", { method: "POST", body: JSON.stringify({ ref, action }) }))
const notify = (sourceType: string, sourceId: string, type: "task" | "subscription", body = "B") =>
  withUser(u, (tx) =>
    tx
      .insert(notifications)
      .values({ userId: u, type, sourceType, sourceId, title: "T", body, scheduledFor: new Date(Date.now() - Math.random() * 1e6), sentAt: sent })
      .returning(),
  ).then(([n]) => n)

beforeAll(async () => {
  const [row] = await db.insert(users).values({ name: "Push action test", email: `push-${Date.now()}@test.invalid` }).returning({ id: users.id })
  u = row.id
  await withUser(u, async (tx) => {
    await tx.insert(userSettings).values({ userId: u })
    const [l] = await tx.insert(taskLists).values({ userId: u, name: "Inbox", isInbox: true, position: 0 }).returning()
    ;[{ id: taskId }] = await tx.insert(tasks).values({ userId: u, listId: l.id, title: "Water plants", dueDate: "2026-12-09", position: 0 }).returning()
    const [w] = await tx.insert(wallets).values({ userId: u, name: "Cash", type: "cash" }).returning()
    const [c] = await tx.insert(categories).values({ userId: u, name: "Subscriptions", kind: "expense" }).returning()
    const today = todayIn("Asia/Jakarta")
    ;[{ id: subId }] = await tx
      .insert(subscriptions)
      .values({ userId: u, name: "Music", amount: 50_000, cycleUnit: "month", billingAnchorDay: Number(today.slice(8)), nextBillingDate: today, walletId: w.id, categoryId: c.id })
      .returning()
  })
})

afterAll(async () => {
  if (u) await db.delete(users).where(eq(users.id, u))
})

describe("POST /api/notification-action", () => {
  it("refuses a missing or forged ref", async () => {
    const n = await notify("tasks", taskId, "task")
    expect((await post(null, "done")).status).toBe(400)
    expect((await post(`${actionRef(u, n.id)}x`, "done")).status).toBe(400)
    expect((await post(actionRef(u, n.id, "other-secret"), "done")).status).toBe(400)
    expect((await post(actionRef(u, n.id), "delete")).status).toBe(400)
  })

  it("snoozes a task reminder by an hour, then marks the task done", async () => {
    const n = await notify("tasks", taskId, "task")
    expect((await post(actionRef(u, n.id), "snooze")).status).toBe(200)
    const pending = await withUser(u, (tx) => tx.select().from(notifications).where(eq(notifications.sourceId, taskId)))
    expect(pending.some((p) => !p.sentAt && p.scheduledFor.getTime() > Date.now() + 50 * 60_000)).toBe(true)
    expect((await post(actionRef(u, n.id), "done")).status).toBe(200)
    const [t] = await withUser(u, (tx) => tx.select().from(tasks).where(eq(tasks.id, taskId)))
    expect(t.status).toBe("done")
  })

  it("skips a due bill without logging money", async () => {
    const n = await notify("subscriptions", subId, "subscription", "Music is billed today")
    expect((await post(actionRef(u, n.id), "skip")).status).toBe(200)
    const [s] = await withUser(u, (tx) => tx.select().from(subscriptions).where(eq(subscriptions.id, subId)))
    expect(s.nextBillingDate > n.scheduledFor.toISOString().slice(0, 10)).toBe(true)
    // the same old reminder must not skip the next bill too (NTF-04)
    expect((await post(actionRef(u, n.id), "skip")).status).toBe(409)
  })
})
