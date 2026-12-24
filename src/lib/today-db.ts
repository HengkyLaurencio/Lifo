import "server-only"
import { and, eq, gte, isNull, lt, notInArray, sql, type SQL, type SQLWrapper } from "drizzle-orm"
import type { AnyPgColumn } from "drizzle-orm/pg-core"
import type { Tx } from "@/db"
import { events, pushDevices, type SampleData, subscriptions, tasks, transactions, wallets } from "@/db/schema"
import { addDays, zonedToUtc } from "./dates"

/** TY-12/19: tasks finished and money spent in the week from `week`, and in the one before; both weeks in one query each. */
export async function weekNumbers(tx: Tx, week: string, tz: string) {
  const [prev, next] = [addDays(week, -7), addDays(week, 7)]
  const start = zonedToUtc(week, "00:00", tz)
  const [t] = await tx
    .select({
      done: sql<number>`count(*) filter (where ${gte(tasks.completedAt, start)})`.mapWith(Number),
      donePrev: sql<number>`count(*) filter (where ${lt(tasks.completedAt, start)})`.mapWith(Number),
    })
    .from(tasks)
    .where(and(isNull(tasks.deletedAt), isNull(tasks.parentTaskId), gte(tasks.completedAt, zonedToUtc(prev, "00:00", tz)), lt(tasks.completedAt, zonedToUtc(next, "00:00", tz))))
  const spentIf = (when: SQL) => sql<number>`coalesce(sum(${transactions.amount}) filter (where ${when}), 0)`.mapWith(Number)
  const [s] = await tx
    .select({ spent: spentIf(gte(transactions.occurredOn, week)), spentPrev: spentIf(lt(transactions.occurredOn, week)) })
    .from(transactions)
    .where(and(isNull(transactions.deletedAt), eq(transactions.type, "expense"), gte(transactions.occurredOn, prev), lt(transactions.occurredOn, next)))
  return { ...t, ...s }
}

const notSample = (col: AnyPgColumn, ids: string[] | undefined): SQL | undefined => (ids?.length ? notInArray(col, ids) : undefined)

/** TY-15: the Getting started checklist; sample rows don't count as the user's own. */
export async function setupProgress(tx: Tx, sample: SampleData | null) {
  // one statement: this runs on every visit to Today
  const has = (q: SQLWrapper) => sql<boolean>`exists ${q}`
  const one = { one: sql`1` }
  const [d] = await tx
    .select({
      account: has(tx.select(one).from(wallets).where(notSample(wallets.id, sample?.wallets))),
      task: has(tx.select(one).from(tasks).where(notSample(tasks.id, sample?.tasks))),
      event: has(tx.select(one).from(events).where(notSample(events.id, sample?.events))),
      bill: has(tx.select(one).from(subscriptions).where(and(eq(subscriptions.kind, "expense"), notSample(subscriptions.id, sample?.subscriptions)))),
      push: has(tx.select(one).from(pushDevices)),
    })
    .from(sql`(values (1)) as x`)
  const steps = [
    { id: "account", label: "Add an account", href: "/finance/accounts", done: d.account },
    { id: "task", label: "Add a task", href: "/todo", done: d.task },
    { id: "event", label: "Add an event", href: "/agenda", done: d.event },
    {
      id: "bill",
      label: "Add a bill or subscription",
      href: "/finance/subscriptions",
      done: d.bill,
    },
    { id: "push", label: "Turn on notifications", href: "/settings", done: d.push },
  ]
  return { steps, done: steps.filter((s) => s.done).length }
}
