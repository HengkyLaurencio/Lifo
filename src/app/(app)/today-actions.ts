"use server"

import { eq, inArray, or, sql } from "drizzle-orm"
import { refresh } from "@/lib/refresh"
import { z } from "zod"
import { withUser } from "@/db"
import { calendars, categories, events, notes, type SampleData, subscriptions, taskLists, tasks, transactions, userSettings, wallets } from "@/db/schema"
import { addDays, todayIn, zonedToUtc } from "@/lib/dates"
import { requireUnlocked } from "@/lib/session"
import { getSettings } from "@/lib/settings"

type Result = { ok: true; kept?: boolean } | { ok: false; error: string }

const ids = z.array(z.string().min(1).max(40)).max(30)
const layoutInput = z.object({ main: ids, side: ids, hidden: ids }).nullable()

/** TY-10: card order and hidden cards follow the account (null = default layout). */
export async function saveTodayLayout(layout: z.input<typeof layoutInput>): Promise<Result> {
  const { userId } = await requireUnlocked()
  const v = layoutInput.safeParse(layout)
  if (!v.success) return { ok: false, error: "Couldn't save the layout" }
  await withUser(userId, (tx) => tx.update(userSettings).set({ todayLayout: v.data }).where(eq(userSettings.userId, userId)))
  return { ok: true }
}

/** TY-15: a small, realistic week to try Lifo with; every row is remembered so one tap removes exactly these. */
export async function loadSampleData(): Promise<Result> {
  const { userId } = await requireUnlocked()
  const { timezone: tz, sampleData } = await getSettings(userId)
  if (sampleData) return { ok: false, error: "Sample data is already there" }
  const today = todayIn(tz)
  await withUser(userId, async (tx) => {
    const [inbox] = await tx.select({ id: taskLists.id }).from(taskLists).where(eq(taskLists.isInbox, true))
    const [cal] = await tx.select({ id: calendars.id }).from(calendars).where(eq(calendars.isDefault, true))
    const cats = await tx.select({ id: categories.id, name: categories.name, kind: categories.kind }).from(categories)
    const cat = (name: string, kind: "income" | "expense") => cats.find((c) => c.name === name && c.kind === kind)?.id ?? cats.find((c) => c.kind === kind)?.id ?? null
    const out: SampleData = { tasks: [], events: [], transactions: [], notes: [], subscriptions: [], wallets: [] }
    const [w] = await tx.insert(wallets).values({ userId, name: "Sample wallet", type: "ewallet", openingBalance: 1_500_000 }).returning({ id: wallets.id })
    out.wallets.push(w.id)
    if (inbox)
      out.tasks = (
        await tx
          .insert(tasks)
          .values([
            { userId, listId: inbox.id, title: "Buy groceries", dueDate: today, position: 0 },
            { userId, listId: inbox.id, title: "Finish the weekly report", dueDate: today, dueTime: "16:00", priority: 2, position: 1 },
            { userId, listId: inbox.id, title: "Call the dentist", dueDate: addDays(today, 1), position: 2 },
          ])
          .returning({ id: tasks.id })
      ).map((r) => r.id)
    if (cal)
      out.events = (
        await tx
          .insert(events)
          .values([
            { userId, calendarId: cal.id, title: "Team sync", startsAt: zonedToUtc(today, "10:00", tz), endsAt: zonedToUtc(today, "10:30", tz) },
            { userId, calendarId: cal.id, title: "Dinner with friends", location: "Downtown", startsAt: zonedToUtc(addDays(today, 2), "19:00", tz), endsAt: zonedToUtc(addDays(today, 2), "21:00", tz) },
          ])
          .returning({ id: events.id })
      ).map((r) => r.id)
    out.transactions = (
      await tx
        .insert(transactions)
        .values([
          { userId, walletId: w.id, type: "expense", amount: 35_000, categoryId: cat("Food", "expense"), occurredOn: today, note: "Lunch" },
          { userId, walletId: w.id, type: "expense", amount: 20_000, categoryId: cat("Transport", "expense"), occurredOn: today, note: "Ride home" },
          { userId, walletId: w.id, type: "expense", amount: 120_000, categoryId: cat("Shopping", "expense"), occurredOn: addDays(today, -1), note: "Groceries" },
        ])
        .returning({ id: transactions.id })
    ).map((r) => r.id)
    const subCat = cat("Subscriptions", "expense")
    if (subCat)
      out.subscriptions = (
        await tx
          .insert(subscriptions)
          .values({ userId, name: "Music streaming", amount: 55_000, cycleUnit: "month", billingAnchorDay: Number(addDays(today, 3).slice(8)), nextBillingDate: addDays(today, 3), walletId: w.id, categoryId: subCat })
          .returning({ id: subscriptions.id })
      ).map((r) => r.id)
    out.notes = (
      await tx
        .insert(notes)
        .values({ userId, title: "Welcome to Lifo", body: "This is a sample note. Notes support **Markdown**, #labels and checklists:\n\n- [x] Look around\n- [ ] Remove the sample data from Today" })
        .returning({ id: notes.id })
    ).map((r) => r.id)
    await tx.update(userSettings).set({ sampleData: out }).where(eq(userSettings.userId, userId))
  })
  refresh()
  return { ok: true }
}

/** TY-15: removes exactly the sample rows; the sample wallet stays only if the user has used it for their own records. */
export async function removeSampleData(): Promise<Result> {
  const { userId } = await requireUnlocked()
  const { sampleData: s } = await getSettings(userId)
  if (!s) return { ok: true }
  const kept = await withUser(userId, async (tx) => {
    const del = async <T extends typeof tasks | typeof events | typeof notes | typeof subscriptions | typeof transactions>(t: T, list: string[]) => {
      if (list.length) await tx.delete(t).where(inArray(t.id, list))
    }
    await del(tasks, s.tasks)
    await del(events, s.events)
    await del(notes, s.notes)
    await del(subscriptions, s.subscriptions)
    await del(transactions, s.transactions)
    let kept = false
    if (s.wallets.length) {
      // never delete the user's own records: a wallet they used stays
      const [used] = await tx
        .select({ n: sql<number>`count(*)`.mapWith(Number) })
        .from(transactions)
        .where(or(inArray(transactions.walletId, s.wallets), inArray(transactions.toWalletId, s.wallets)))
      const [subs] = await tx
        .select({ n: sql<number>`count(*)`.mapWith(Number) })
        .from(subscriptions)
        .where(or(inArray(subscriptions.walletId, s.wallets), inArray(subscriptions.toWalletId, s.wallets)))
      kept = used.n + subs.n > 0
      if (!kept) await tx.delete(wallets).where(inArray(wallets.id, s.wallets))
    }
    await tx.update(userSettings).set({ sampleData: null }).where(eq(userSettings.userId, userId))
    return kept
  })
  refresh()
  return { ok: true, kept }
}
