import "server-only"
import { and, eq, notInArray, sql, type SQL, type SQLWrapper } from "drizzle-orm"
import type { AnyPgColumn } from "drizzle-orm/pg-core"
import type { Tx } from "@/db"
import { events, pushDevices, type SampleData, subscriptions, tasks, wallets } from "@/db/schema"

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
