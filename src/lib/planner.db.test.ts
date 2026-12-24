// Habits (HB) and the weekly review (TY-19) on throwaway users. `pnpm test:db`.
import { and, eq } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { db, withUser } from "@/db"
import { habitChecks, habits, notes, notifications, users, userSettings } from "@/db/schema"
import { addDays, todayIn, zonedToUtc } from "./dates"
import { habitsWithDays, setDone, syncHabitReminders } from "./habits-db"
import { purgeUser, runSend } from "./jobs"
import { WEEKDAYS } from "./repeat"
import { markReviewed } from "./review-db"

const tz = "Asia/Jakarta"
const today = todayIn(tz)
let u = ""
let other = ""

beforeAll(async () => {
  const add = async (n: string) => (await db.insert(users).values({ name: n, email: `${n}-${Date.now()}@test.invalid` }).returning({ id: users.id }))[0].id
  u = await add("planner-a")
  other = await add("planner-b")
  for (const id of [u, other]) await withUser(id, (tx) => tx.insert(userSettings).values({ userId: id, timezone: tz, weekStart: 1 }))
})
afterAll(async () => {
  for (const id of [u, other]) if (id) await purgeUser(id).catch(() => {})
})

const habit = (userId: string, o: Partial<typeof habits.$inferInsert> = {}) =>
  withUser(userId, async (tx) => (await tx.insert(habits).values({ userId, name: "Read", days: [...WEEKDAYS], startsOn: addDays(today, -30), position: 0, ...o }).returning())[0])
const tick = (id: string, day: string, done = true, as = u) => withUser(as, (tx) => setDone(tx, as, tz, id, day, done))
const waiting = (id: string) => withUser(u, (tx) => tx.select().from(notifications).where(and(eq(notifications.sourceType, "habits"), eq(notifications.sourceId, id))))

describe("habits", () => {
  it("ticking twice is the same as once, and so is unticking", async () => {
    const h = await habit(u)
    expect(await tick(h.id, today)).toEqual({ ok: true, changed: true })
    expect(await tick(h.id, today)).toEqual({ ok: true, changed: false })
    expect((await withUser(u, (tx) => habitsWithDays(tx))).find((x) => x.id === h.id)!.done).toEqual([today])
    expect(await tick(h.id, today, false)).toEqual({ ok: true, changed: true })
    expect(await tick(h.id, today, false)).toEqual({ ok: true, changed: false })
  })

  it("only the last 7 days, and only the user's own", async () => {
    const h = await habit(u)
    expect(await tick(h.id, addDays(today, -7))).toMatchObject({ ok: true })
    expect(await tick(h.id, addDays(today, -8))).toMatchObject({ ok: false })
    expect(await tick(h.id, addDays(today, 1))).toMatchObject({ ok: false })
    expect(await tick(h.id, today, true, other)).toEqual({ ok: false, error: "Habit not found" })
    expect(await withUser(other, (tx) => tx.select().from(habitChecks))).toEqual([])
    expect(await withUser(other, (tx) => tx.select().from(habits))).toEqual([])
  })

  it("plans reminders on scheduled days, and none for a day that is done", async () => {
    // 23:59 is still ahead at any hour this runs, but for one minute
    const h = await habit(u, { reminderTime: "23:59", days: [...WEEKDAYS] })
    await withUser(u, (tx) => syncHabitReminders(tx, h.id, tz))
    const at = zonedToUtc(today, "23:59", tz).getTime()
    const hasToday = async () => (await waiting(h.id)).some((n) => n.scheduledFor.getTime() === at)
    expect((await waiting(h.id)).length).toBe(30)
    expect(await hasToday()).toBe(true)
    await tick(h.id, today)
    expect(await hasToday()).toBe(false)
    await tick(h.id, today, false)
    expect(await hasToday()).toBe(true)
    await withUser(u, async (tx) => {
      await tx.update(habits).set({ archivedAt: new Date() }).where(eq(habits.id, h.id))
      await syncHabitReminders(tx, h.id, tz)
    })
    expect(await waiting(h.id)).toEqual([])
  })
})

describe("weekly review", () => {
  const reviewNotes = () => withUser(u, (tx) => tx.select().from(notes))
  it("makes one note per week, and none without text", async () => {
    expect(await withUser(u, (tx) => markReviewed(tx, u, "2026-12-07", ""))).toEqual({ ok: true })
    expect(await reviewNotes()).toHaveLength(0)
    const [a, b] = await Promise.all([1, 2].map(() => withUser(u, (tx) => markReviewed(tx, u, "2026-12-14", "Good week"))))
    expect([a.ok, b.ok].sort()).toEqual([false, true])
    expect(await reviewNotes()).toMatchObject([{ title: "Weekly review · Dec 14 – 20", body: "Good week" }])
    // an earlier week doesn't take the mark back
    expect(await withUser(u, (tx) => markReviewed(tx, u, "2026-12-07", ""))).toEqual({ ok: true })
  })

  it("the summary on the last day asks for the review, once, also with nothing else to say", async () => {
    // Sunday, Jan 3, 2027, 9:10 PM
    const now = new Date("2027-01-03T14:10:00Z")
    const mine = () => withUser(other, (tx) => tx.select().from(notifications).where(eq(notifications.type, "summary")))
    await runSend(now, [other])
    await runSend(new Date(now.getTime() + 60_000), [other])
    expect(await mine()).toMatchObject([{ sourceType: "review", title: "Time to review your week" }])
    // the next day there is nothing to say
    await runSend(new Date("2027-01-04T14:10:00Z"), [other])
    expect(await mine()).toHaveLength(1)
    // reviewed before the evening: no reminder
    await withUser(other, (tx) => tx.update(userSettings).set({ reviewedWeek: "2027-01-04" }))
    await runSend(new Date("2027-01-10T14:10:00Z"), [other])
    expect(await mine()).toHaveLength(1)
  })
})
