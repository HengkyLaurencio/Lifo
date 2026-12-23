import "server-only"
import { and, asc, eq, ilike, isNull, or, sql } from "drizzle-orm"
import { withUser } from "@/db"
import { categories, debts, events, goals, notes, payees, subscriptions, taskLists, tasks, transactions, wallets } from "@/db/schema"
import { nearestOccurrence, wallClock } from "./agenda"
import { exceptionsOf } from "./agenda-db"
import { formatDue, formatTime } from "./dates"
import { amountValue, WALLET_LABELS } from "./finance"
import { transactionRows } from "./finance-db"
import { itemHref } from "./item-href"
import { BODY_START, displayTitle, excerpt, toTsQuery } from "./notes"

/** Hits per group in the command palette, and on the Search page. */
const LIMIT = 5
export const PAGE_LIMIT = 50
export type Hit = { key: string; href: string; title: string; meta: string; amount?: { type: "income" | "expense" | "transfer"; value: number } }
export type Group = { label: "Tasks" | "Events" | "Transactions" | "Notes" | "Bills & Subscriptions" | "Accounts" | "Goals" | "Debts" | "Categories"; all: string; hits: Hit[] }

/** AC-13/19: one query across modules, grouped by module (the Search page and the command palette share it). An amount ("25k") finds money too. */
export async function searchAll(userId: string, rawQ: string, today: string, tz: string, limit = LIMIT): Promise<Group[]> {
  const q = rawQ.trim().slice(0, 100)
  if (!q) return []
  const like = `%${q.replace(/[\\%_]/g, (c) => "\\" + c)}%`
  const tsq = toTsQuery(q)
  const amount = amountValue(q)
  const d = await withUser(userId, async (tx) => {
    const found = {
        tasks: await tx
          .select({ id: tasks.id, title: tasks.title, dueDate: tasks.dueDate, dueTime: tasks.dueTime, status: tasks.status, listId: tasks.listId, listName: taskLists.name })
          .from(tasks)
          .innerJoin(taskLists, eq(taskLists.id, tasks.listId))
          .where(and(isNull(tasks.deletedAt), or(ilike(tasks.title, like), ilike(tasks.notes, like))))
          .orderBy(sql`${tasks.status} = 'done'`, sql`${tasks.dueDate} asc nulls last`)
          .limit(limit),
        events: await tx
          .select()
          .from(events)
          .where(or(ilike(events.title, like), ilike(events.location, like)))
          // nearest to now first, past or future
          .orderBy(sql`abs(extract(epoch from ${events.startsAt} - now()))`)
          .limit(limit),
        transactions: await transactionRows(tx, or(ilike(transactions.note, like), ilike(categories.name, like), ilike(payees.name, like), amount ? eq(transactions.amount, amount) : undefined), limit),
        notes: tsq
          ? await tx
              .select({ id: notes.id, title: notes.title, body: sql<string>`left(${notes.body}, ${BODY_START})` })
              .from(notes)
              .where(and(isNull(notes.deletedAt), sql`${notes.searchVector} @@ to_tsquery('simple', ${tsq})`))
              .orderBy(sql`ts_rank(${notes.searchVector}, to_tsquery('simple', ${tsq})) desc`)
              .limit(limit)
          : [],
        subscriptions: await tx
          .select()
          .from(subscriptions)
          .where(or(ilike(subscriptions.name, like), amount ? eq(subscriptions.amount, amount) : undefined))
          .orderBy(asc(subscriptions.name))
          .limit(limit),
        wallets: await tx.select({ id: wallets.id, name: wallets.name, type: wallets.type, archivedAt: wallets.archivedAt }).from(wallets).where(ilike(wallets.name, like)).orderBy(asc(wallets.name)).limit(limit),
        goals: await tx.select({ id: goals.id, name: goals.name, amount: goals.targetAmount }).from(goals).where(ilike(goals.name, like)).orderBy(asc(goals.name)).limit(limit),
        debts: await tx.select().from(debts).where(or(ilike(debts.person, like), amount ? eq(debts.amount, amount) : undefined)).orderBy(sql`${debts.settledAt} is not null`, asc(debts.person)).limit(limit),
        categories: await tx.select({ id: categories.id, name: categories.name, kind: categories.kind }).from(categories).where(ilike(categories.name, like)).orderBy(asc(categories.name)).limit(limit),
    }
    return { ...found, exceptions: await exceptionsOf(tx, found.events.map((e) => e.id)) }
  })
  const enc = encodeURIComponent(q)
  return [
        {
          label: "Tasks",
          all: "/todo",
          hits: d.tasks.map((t) => ({
            key: t.id,
            href: itemHref("task", t.id),
            title: t.title,
            meta: [t.status === "done" ? "Done" : t.dueDate && formatDue(t.dueDate, t.dueTime, today), t.listName].filter(Boolean).join(" · "),
          })),
        },
        {
          label: "Events",
          all: "/agenda",
          hits: d.events.map((e) => {
            const s = wallClock(nearestOccurrence(e, d.exceptions, new Date(), tz), tz)
            return {
              key: e.id,
              href: itemHref("event", e.id),
              title: e.title,
              meta: [formatDue(s.date, null, today), e.allDay ? "All day" : formatTime(s.time), e.location].filter(Boolean).join(" · "),
            }
          }),
        },
        {
          label: "Transactions",
          all: `/finance/transactions?q=${enc}`,
          hits: d.transactions.map((t) => ({
            key: t.id,
            href: itemHref("transaction", t.id),
            title: t.note || t.payee || t.categoryName || (t.type === "transfer" ? `Transfer to ${t.toWalletName}` : "Transaction"),
            meta: [formatDue(t.occurredOn, null, today), t.categoryName, t.walletName].filter(Boolean).join(" · "),
            amount: { type: t.type, value: t.amount },
          })),
        },
        {
          label: "Notes",
          all: `/notes?q=${enc}`,
          hits: d.notes.map((n) => ({ key: n.id, href: `/notes/${n.id}`, title: displayTitle(n.title, n.body), meta: excerpt(n.title, n.body) })),
        },
        {
          label: "Bills & Subscriptions",
          all: "/finance/subscriptions",
          hits: d.subscriptions.map((s) => ({
            key: s.id,
            href: itemHref("subscription", s.id),
            title: s.name,
            meta: s.status === "active" ? `Next ${formatDue(s.nextBillingDate, null, today)}` : s.status === "paused" ? "Paused" : "Cancelled",
            amount: { type: "transfer" as const, value: s.amount },
          })),
        },
        {
          label: "Accounts",
          all: "/finance/accounts",
          hits: d.wallets.map((w) => ({ key: w.id, href: itemHref("wallet", w.id), title: w.name, meta: [WALLET_LABELS[w.type], w.archivedAt && "Archived"].filter(Boolean).join(" · ") })),
        },
        {
          label: "Goals",
          all: "/finance/goals",
          hits: d.goals.map((g) => ({ key: g.id, href: itemHref("goal", g.id), title: g.name, meta: "Goal", amount: { type: "transfer" as const, value: g.amount } })),
        },
        {
          label: "Debts",
          all: "/finance/debts",
          hits: d.debts.map((x) => ({
            key: x.id,
            href: itemHref("debt", x.id),
            title: x.person,
            meta: [x.direction === "i_owe" ? "You owe" : "Owes you", x.settledAt && "Settled"].filter(Boolean).join(" · "),
            amount: { type: "transfer" as const, value: x.amount },
          })),
        },
        {
          label: "Categories",
          all: "/finance/categories",
          hits: d.categories.map((c) => ({ key: c.id, href: `/finance/transactions?category=${c.id}`, title: c.name, meta: c.kind === "income" ? "Income category" : "Expense category" })),
        },
      ].filter((g) => g.hits.length) as Group[]
}
