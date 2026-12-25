// Assistant writes against the real actions (AI-03): Paid/Skip and task edits, with their Undo. `pnpm test:db`.
import { eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"
import { db, withUser } from "@/db"
import { categories, labels, subscriptionCharges, subscriptions, taskLists, tasks, transactions, users, userSettings, wallets } from "@/db/schema"
import { addDays, todayIn } from "../dates"

const who = vi.hoisted(() => ({ id: "" }))
vi.mock("@/lib/session", () => ({ requireUnlocked: async () => ({ userId: who.id }) }))
const { names, runTool, TOOLS } = await import("./tools")
const { purgeUser } = await import("../jobs")
const { updateTask } = await import("@/app/(app)/todo/actions")

const tz = "Asia/Jakarta"
const today = todayIn(tz)
const due = addDays(today, 2)
let bill = ""
let inbox = ""
let task = ""

beforeEach(async () => {
  if (who.id) await purgeUser(who.id)
  const [row] = await db.insert(users).values({ name: "AI writes", email: `ai-write-${crypto.randomUUID()}@test.invalid` }).returning({ id: users.id })
  const u = (who.id = row.id)
  await withUser(u, async (tx) => {
    await tx.insert(userSettings).values({ userId: u, timezone: tz })
    const [w] = await tx.insert(wallets).values({ userId: u, name: "BCA", type: "bank" }).returning()
    const [c] = await tx.insert(categories).values({ userId: u, name: "Home", kind: "expense" }).returning()
    const [s] = await tx
      .insert(subscriptions)
      .values({ userId: u, name: "Rent", amount: 900_000, cycleUnit: "week", nextBillingDate: due, billingAnchorDay: Number(due.slice(8)), walletId: w.id, categoryId: c.id })
      .returning()
    bill = s.id
    const [i] = await tx.insert(taskLists).values({ userId: u, name: "Inbox", isInbox: true, position: 0 }).returning()
    await tx.insert(taskLists).values({ userId: u, name: "Work", position: 1 })
    inbox = i.id
    const [t] = await tx.insert(tasks).values({ userId: u, listId: inbox, position: 0, title: "Report", notes: "Draft", dueDate: due, dueTime: "14:00", priority: 2, reminderMinutes: 30 }).returning()
    task = t.id
  })
})
afterAll(async () => {
  if (who.id) await purgeUser(who.id)
})

type Card = { summary: string; lines: string[]; input: Record<string, unknown> }
const propose = async (tool: string, args: unknown) =>
  (await withUser(who.id, async (tx) => runTool(tx, tool, args, { userId: who.id, tz, today }, await names(tx)))) as { error?: string; proposal?: Card }
/** As it comes back from the database. */
const card = async (tool: string, args: unknown) => {
  const r = await propose(tool, args)
  if (!r.proposal) throw new Error(r.error)
  return { ...r.proposal, input: JSON.parse(JSON.stringify(r.proposal.input)) }
}
const write = (tool: string) => TOOLS[tool] as unknown as { execute: (i: unknown) => Promise<unknown>; undo: (a: unknown, i: unknown) => Promise<void> }
const spent = () => withUser(who.id, (tx) => tx.select({ amount: transactions.amount, note: transactions.note }).from(transactions))
const next = async () => (await withUser(who.id, (tx) => tx.select({ d: subscriptions.nextBillingDate }).from(subscriptions)))[0].d
const taskRow = async () => (await withUser(who.id, (tx) => tx.select().from(tasks).where(eq(tasks.id, task))))[0]

describe("resolve_bill", () => {
  it("pays a bill, and Undo takes the transaction back", async () => {
    const p = await card("resolve_bill", { recurringId: bill, dueDate: due, action: "paid" })
    expect(p).toMatchObject({ summary: "Mark “Rent” as paid · IDR 900,000", lines: [`Due ${due}`, "Home · BCA"] })
    expect(await spent()).toEqual([])
    const affected = await write("resolve_bill").execute(p.input)
    expect(await spent()).toEqual([{ amount: 900_000, note: "Rent" }])
    expect(await next()).toBe(addDays(due, 7))
    await write("resolve_bill").undo(affected, p.input)
    expect(await spent()).toEqual([])
    expect(await next()).toBe(due)
  })

  it("skips a bill without a transaction, and Undo opens it again", async () => {
    const p = await card("resolve_bill", { recurringId: bill, dueDate: due, action: "skipped" })
    const affected = await write("resolve_bill").execute(p.input)
    expect(await spent()).toEqual([])
    expect(await next()).toBe(addDays(due, 7))
    await write("resolve_bill").undo(affected, p.input)
    expect(await next()).toBe(due)
  })

  it("uses the amount an unpaid bill had then", async () => {
    const past = addDays(today, -5)
    await withUser(who.id, (tx) => tx.insert(subscriptionCharges).values({ userId: who.id, subscriptionId: bill, dueDate: past, amount: 800_000 }))
    const p = await card("resolve_bill", { recurringId: bill, dueDate: past, action: "paid" })
    await write("resolve_bill").execute(p.input)
    expect(await spent()).toEqual([{ amount: 800_000, note: "Rent" }])
  })

  it("refuses a date that isn't open, and one too far ahead", async () => {
    expect((await propose("resolve_bill", { recurringId: bill, dueDate: today, action: "paid" })).error).toMatch(/Open dates/)
    const far = addDays(today, 20)
    await withUser(who.id, (tx) => tx.update(subscriptions).set({ nextBillingDate: far }))
    expect((await propose("resolve_bill", { recurringId: bill, dueDate: far, action: "paid" })).error).toMatch(/7 days/)
  })

  it("a card for an older amount changes nothing", async () => {
    const p = await card("resolve_bill", { recurringId: bill, dueDate: due, action: "paid" })
    await withUser(who.id, (tx) => tx.update(subscriptions).set({ amount: 1_000_000 }))
    await expect(write("resolve_bill").execute(p.input)).rejects.toThrow("changed after this card")
    expect(await spent()).toEqual([])
  })
})

describe("update_task", () => {
  it("changes only what was asked, and Undo puts it back", async () => {
    const p = await card("update_task", { taskId: task, title: "Final report", list: "work", labels: ["thesis"] })
    expect(p.lines).toEqual(["Title: Report → Final report", "List: Inbox → Work", "Labels: none → thesis"])
    const affected = await write("update_task").execute(p.input)
    expect(await taskRow()).toMatchObject({ title: "Final report", notes: "Draft", dueDate: due, dueTime: "14:00:00", priority: 2, reminderMinutes: 30 })
    expect(await withUser(who.id, (tx) => tx.select({ n: labels.name }).from(labels))).toEqual([{ n: "thesis" }])
    await write("update_task").undo(affected, p.input)
    expect(await taskRow()).toMatchObject({ title: "Report", listId: inbox })
  })

  it("removing the date takes the time and reminder along", async () => {
    const p = await card("update_task", { taskId: task, dueDate: null })
    expect(p.lines).toEqual([`Date: ${due} → none`, "Time: 14:00 → none", "Reminder: 30 min before → none"])
    await write("update_task").execute(p.input)
    expect(await taskRow()).toMatchObject({ dueDate: null, dueTime: null, reminderMinutes: null })
  })

  it("a stale card changes nothing", async () => {
    const p = await card("update_task", { taskId: task, priority: 3 })
    await withUser(who.id, (tx) => tx.update(tasks).set({ title: "Renamed" }).where(eq(tasks.id, task)))
    await expect(write("update_task").execute(p.input)).rejects.toThrow("changed after this card")
    expect(await taskRow()).toMatchObject({ title: "Renamed", priority: 2 })
  })

  it("moves a task that has a time (its form needs HH:MM)", async () => {
    const p = await card("move_tasks", { taskIds: [task], dueDate: today })
    await write("move_tasks").execute(p.input)
    expect(await taskRow()).toMatchObject({ dueDate: today, dueTime: "14:00:00" })
    // what it guards: the action refuses the database's own format
    expect(await updateTask(task, { title: "x", notes: null, dueDate: today, dueTime: "14:00:00", priority: 0, listId: inbox, reminderMinutes: null, recurrenceRule: null, labels: [] })).toMatchObject({ ok: false })
  })

  it("nothing to change is said, not proposed", async () => {
    expect((await propose("update_task", { taskId: task, title: "Report" })).error).toMatch(/Nothing would change/)
  })
})
