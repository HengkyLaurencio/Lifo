"use server"

import { and, eq, inArray, isNull, or, sql } from "drizzle-orm"
import { refresh } from "@/lib/refresh"
import { z } from "zod"
import { type Tx, withUser } from "@/db"
import { debts, events, goals, LINK_KINDS, type LinkKind, links, notes, subscriptions, tasks, transactions, wallets } from "@/db/schema"
import { todayIn } from "@/lib/dates"
import { formatIDR } from "@/lib/finance"
import { itemHref } from "@/lib/item-href"
import { BODY_START, displayTitle } from "@/lib/notes"
import { searchAll } from "@/lib/search"
import { requireUnlocked } from "@/lib/session"
import { getSettings } from "@/lib/settings"

export type Ref = { kind: LinkKind; id: string }
export type Linked = Ref & { title: string; meta: string; href: string }
type Result = { ok: true } | { ok: false; error: string }

const ref = z.object({ kind: z.enum(LINK_KINDS), id: z.uuid() })
/** The pair in its stored order: the smaller (kind, id) is `a`, so each pair has one row. */
const order = (x: Ref, y: Ref) => (`${x.kind}:${x.id}` < `${y.kind}:${y.id}` ? [x, y] : [y, x])

/** One title per linked record; soft-deleted ones are left out (they come back on Restore). */
// columns are picked by hand: transactions carry the receipt photo (up to ~700 KB)
async function describe(tx: Tx, refs: Ref[]): Promise<Linked[]> {
  const ids = (k: LinkKind) => refs.filter((r) => r.kind === k).map((r) => r.id)
  const some = async <T,>(k: LinkKind, q: (list: string[]) => Promise<T[]>) => (ids(k).length ? q(ids(k)) : [])
  const out: Linked[] = []
  for (const t of await some("task", (l) => tx.select({ id: tasks.id, title: tasks.title, status: tasks.status }).from(tasks).where(and(inArray(tasks.id, l), isNull(tasks.deletedAt)))))
    out.push({ kind: "task", id: t.id, title: t.title, meta: t.status === "done" ? "Task · done" : "Task", href: itemHref("task", t.id) })
  for (const e of await some("event", (l) => tx.select({ id: events.id, title: events.title }).from(events).where(inArray(events.id, l))))
    out.push({ kind: "event", id: e.id, title: e.title, meta: "Event", href: itemHref("event", e.id) })
  for (const n of await some("note", (l) => tx.select({ id: notes.id, title: notes.title, body: sql<string>`left(${notes.body}, ${BODY_START})` }).from(notes).where(and(inArray(notes.id, l), isNull(notes.deletedAt)))))
    out.push({ kind: "note", id: n.id, title: displayTitle(n.title, n.body), meta: "Note", href: itemHref("note", n.id) })
  for (const t of await some("transaction", (l) => tx.select({ id: transactions.id, note: transactions.note, amount: transactions.amount, occurredOn: transactions.occurredOn }).from(transactions).where(and(inArray(transactions.id, l), isNull(transactions.deletedAt)))))
    out.push({ kind: "transaction", id: t.id, title: t.note || "Transaction", meta: `${formatIDR(t.amount)} · ${t.occurredOn}`, href: itemHref("transaction", t.id) })
  for (const s of await some("subscription", (l) => tx.select({ id: subscriptions.id, name: subscriptions.name, amount: subscriptions.amount }).from(subscriptions).where(inArray(subscriptions.id, l))))
    out.push({ kind: "subscription", id: s.id, title: s.name, meta: `Bill · ${formatIDR(s.amount)}`, href: itemHref("subscription", s.id) })
  for (const g of await some("goal", (l) => tx.select({ id: goals.id, name: goals.name }).from(goals).where(inArray(goals.id, l))))
    out.push({ kind: "goal", id: g.id, title: g.name, meta: "Goal", href: itemHref("goal", g.id) })
  for (const d of await some("debt", (l) => tx.select({ id: debts.id, person: debts.person, amount: debts.amount }).from(debts).where(inArray(debts.id, l))))
    out.push({ kind: "debt", id: d.id, title: d.person, meta: `Debt · ${formatIDR(d.amount)}`, href: itemHref("debt", d.id) })
  for (const w of await some("wallet", (l) => tx.select({ id: wallets.id, name: wallets.name }).from(wallets).where(inArray(wallets.id, l))))
    out.push({ kind: "wallet", id: w.id, title: w.name, meta: "Account", href: itemHref("wallet", w.id) })
  return out
}

/** CX-09: everything linked to one record, both directions. */
export async function linksOf(kind: LinkKind, id: string): Promise<Linked[]> {
  const v = ref.safeParse({ kind, id })
  if (!v.success) return []
  const { userId } = await requireUnlocked()
  return withUser(userId, async (tx) => {
    const rows = await tx
      .select()
      .from(links)
      .where(or(and(eq(links.aKind, kind), eq(links.aId, id)), and(eq(links.bKind, kind), eq(links.bId, id))))
    const other = rows.map((r) => (r.aKind === kind && r.aId === id ? { kind: r.bKind, id: r.bId } : { kind: r.aKind, id: r.aId }))
    return describe(tx, other)
  })
}

export async function linkItems(x: Ref, y: Ref): Promise<Result> {
  const v = z.tuple([ref, ref]).safeParse([x, y])
  if (!v.success || (x.kind === y.kind && x.id === y.id)) return { ok: false, error: "Can't link these" }
  const { userId } = await requireUnlocked()
  const [a, b] = order(v.data[0], v.data[1])
  return withUser(userId, async (tx) => {
    // both records must be the user's own (RLS hides the rest)
    if ((await describe(tx, [a, b])).length < 2) return { ok: false, error: "Item not found" }
    await tx.insert(links).values({ userId, aKind: a.kind, aId: a.id, bKind: b.kind, bId: b.id }).onConflictDoNothing()
    refresh()
    return { ok: true }
  })
}

export async function unlinkItems(x: Ref, y: Ref): Promise<Result> {
  const v = z.tuple([ref, ref]).safeParse([x, y])
  if (!v.success) return { ok: false, error: "Link not found" }
  const { userId } = await requireUnlocked()
  const [a, b] = order(v.data[0], v.data[1])
  await withUser(userId, (tx) =>
    tx.delete(links).where(and(eq(links.aKind, a.kind), eq(links.aId, a.id), eq(links.bKind, b.kind), eq(links.bId, b.id))),
  )
  refresh()
  return { ok: true }
}

const GROUP_KIND = { Tasks: "task", Events: "event", Transactions: "transaction", Notes: "note", "Bills & Subscriptions": "subscription", Accounts: "wallet", Goals: "goal", Debts: "debt", Categories: null } as const

/** The "Link item" dialog's search: the same search as the palette, with each hit's kind and id. */
export async function linkSearch(q: string): Promise<(Ref & { title: string; meta: string })[]> {
  if (typeof q !== "string" || q.trim().length < 2) return []
  const { userId } = await requireUnlocked()
  const { timezone } = await getSettings(userId)
  const groups = await searchAll(userId, q, todayIn(timezone), timezone)
  return groups.flatMap((g) => {
    const kind = GROUP_KIND[g.label]
    return kind ? g.hits.map((h) => ({ kind, id: h.key, title: h.title, meta: h.meta })) : [] // a category can't be linked
  })
}
