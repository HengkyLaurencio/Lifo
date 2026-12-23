import "server-only"
import { and, asc, eq, ilike, isNull, or, sql } from "drizzle-orm"
import { withUser } from "@/db"
import { categories, events, notes, payees, subscriptions, taskLists, tasks, transactions } from "@/db/schema"
import { nearestOccurrence, wallClock } from "./agenda"
import { exceptionsOf } from "./agenda-db"
import { formatDue, formatTime } from "./dates"
import { transactionRows } from "./finance-db"
import { itemHref } from "./item-href"
import { BODY_START, displayTitle, excerpt, toTsQuery } from "./notes"

const LIMIT = 5
export type Hit = { key: string; href: string; title: string; meta: string; amount?: { type: "income" | "expense" | "transfer"; value: number } }
export type Group = { label: "Tasks" | "Events" | "Transactions" | "Notes" | "Bills & Subscriptions"; all: string; hits: Hit[] }

/** AC-13/19: one query across modules, grouped by module (the Search page and the command palette share it). */
export async function searchAll(userId: string, rawQ: string, today: string, tz: string): Promise<Group[]> {
  const q = rawQ.trim().slice(0, 100)
  if (!q) return []
  const like = `%${q.replace(/[\\%_]/g, (c) => "\\" + c)}%`
  const tsq = toTsQuery(q)
  const d = await withUser(userId, async (tx) => {
    const found = {
        tasks: await tx
          .select({ id: tasks.id, title: tasks.title, dueDate: tasks.dueDate, dueTime: tasks.dueTime, status: tasks.status, listId: tasks.listId, listName: taskLists.name })
          .from(tasks)
          .innerJoin(taskLists, eq(taskLists.id, tasks.listId))
          .where(and(isNull(tasks.deletedAt), or(ilike(tasks.title, like), ilike(tasks.notes, like))))
          .orderBy(sql`${tasks.status} = 'done'`, sql`${tasks.dueDate} asc nulls last`)
          .limit(LIMIT),
        events: await tx
          .select()
          .from(events)
          .where(or(ilike(events.title, like), ilike(events.location, like)))
          // nearest to now first, past or future
          .orderBy(sql`abs(extract(epoch from ${events.startsAt} - now()))`)
          .limit(LIMIT),
        transactions: await transactionRows(tx, or(ilike(transactions.note, like), ilike(categories.name, like), ilike(payees.name, like)), LIMIT),
        notes: tsq
          ? await tx
              .select({ id: notes.id, title: notes.title, body: sql<string>`left(${notes.body}, ${BODY_START})` })
              .from(notes)
              .where(and(isNull(notes.deletedAt), sql`${notes.searchVector} @@ to_tsquery('simple', ${tsq})`))
              .orderBy(sql`ts_rank(${notes.searchVector}, to_tsquery('simple', ${tsq})) desc`)
              .limit(LIMIT)
          : [],
        subscriptions: await tx
          .select()
          .from(subscriptions)
          .where(ilike(subscriptions.name, like))
          .orderBy(asc(subscriptions.name))
          .limit(LIMIT),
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
            title: t.note || t.categoryName || (t.type === "transfer" ? `Transfer to ${t.toWalletName}` : "Transaction"),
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
      ].filter((g) => g.hits.length) as Group[]
}
