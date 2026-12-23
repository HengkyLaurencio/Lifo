import { and, desc, eq, isNotNull, isNull, sql } from "drizzle-orm"
import { Trash2Icon } from "lucide-react"
import type { Metadata } from "next"
import { EmptyState } from "@/components/empty-state"
import { PageHeader, PageTitle } from "@/components/shell/page-header"
import { withUser } from "@/db"
import { categories, notes, taskLists, tasks, transactions } from "@/db/schema"
import { formatDue, todayIn } from "@/lib/dates"
import { formatIDR } from "@/lib/finance"
import { BODY_START, displayTitle } from "@/lib/notes"
import { requireUnlocked } from "@/lib/session"
import { getSettings } from "@/lib/settings"
import { TrashItem } from "./trash-row"

// Every page reads the signed-in user's data on each request, so navigations wait on the server by design.
export const instant = false

export const metadata: Metadata = { title: "Trash · Lifo" }

const LIMIT = 100

/** AC-23: deleted tasks, transactions and notes in one place; everything here is purged 30 days after deletion. */
export default async function TrashPage() {
  const { userId } = await requireUnlocked()
  const { timezone } = await getSettings(userId)
  const today = todayIn(timezone)
  const d = await withUser(userId, async (tx) => ({
    tasks: await tx
      .select({ id: tasks.id, title: tasks.title, deletedAt: tasks.deletedAt, list: taskLists.name })
      .from(tasks)
      .innerJoin(taskLists, eq(taskLists.id, tasks.listId))
      // subtasks come back with their parent
      .where(and(isNotNull(tasks.deletedAt), isNull(tasks.parentTaskId)))
      .orderBy(desc(tasks.deletedAt))
      .limit(LIMIT),
    transactions: await tx
      .select({ id: transactions.id, type: transactions.type, amount: transactions.amount, note: transactions.note, occurredOn: transactions.occurredOn, category: categories.name, deletedAt: transactions.deletedAt })
      .from(transactions)
      .leftJoin(categories, eq(categories.id, transactions.categoryId))
      .where(isNotNull(transactions.deletedAt))
      .orderBy(desc(transactions.deletedAt))
      .limit(LIMIT),
    notes: await tx
      .select({ id: notes.id, title: notes.title, body: sql<string>`left(${notes.body}, ${BODY_START})`, deletedAt: notes.deletedAt })
      .from(notes)
      .where(isNotNull(notes.deletedAt))
      .orderBy(desc(notes.deletedAt))
      .limit(LIMIT),
  }))
  const deleted = (at: Date | null) => `Deleted ${formatDue(todayIn(timezone, at ?? new Date()), null, today).toLowerCase()}`
  const groups = [
    { label: "Tasks", kind: "task" as const, rows: d.tasks.map((t) => ({ id: t.id, title: t.title, meta: `${t.list} · ${deleted(t.deletedAt)}` })) },
    {
      label: "Transactions",
      kind: "transaction" as const,
      rows: d.transactions.map((t) => ({
        id: t.id,
        title: `${t.type === "income" ? "+" : t.type === "expense" ? "−" : ""}${formatIDR(t.amount)} ${t.note || t.category || (t.type === "transfer" ? "Transfer" : "")}`.trim(),
        meta: `${formatDue(t.occurredOn, null, today)} · ${deleted(t.deletedAt)}`,
      })),
    },
    { label: "Notes", kind: "note" as const, rows: d.notes.map((n) => ({ id: n.id, title: displayTitle(n.title, n.body), meta: deleted(n.deletedAt) })) },
  ].filter((g) => g.rows.length)

  return (
    <>
      <PageHeader eyebrow="Account">
        <PageTitle>Trash</PageTitle>
      </PageHeader>
      <p className="text-sm text-ink-muted">Items here are deleted for good 30 days after you delete them.</p>
      {groups.length ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:items-start">
          {groups.map((g) => (
            <section key={g.kind} aria-labelledby={`trash-${g.kind}`} className="rounded-lg bg-surface px-5 pt-4 pb-1 shadow-card">
              <h2 id={`trash-${g.kind}`} className="text-base leading-6 font-bold">
                {g.label}
              </h2>
              <ul>
                {g.rows.map((r) => (
                  <TrashItem key={r.id} kind={g.kind} {...r} />
                ))}
              </ul>
            </section>
          ))}
        </div>
      ) : (
        <div className="rounded-lg bg-surface shadow-card">
          <EmptyState icon={Trash2Icon} title="Trash is empty" text="Deleted tasks, transactions and notes show up here for 30 days." />
        </div>
      )}
    </>
  )
}
