import "server-only"
import { and, eq, notInArray, sql, type SQL } from "drizzle-orm"
import type { AnyPgColumn } from "drizzle-orm/pg-core"
import type { Tx } from "@/db"
import { events, pushDevices, type SampleData, subscriptions, tasks, wallets } from "@/db/schema"

const count = sql<number>`count(*)`.mapWith(Number)
const notSample = (col: AnyPgColumn, ids: string[] | undefined): SQL | undefined => (ids?.length ? notInArray(col, ids) : undefined)

/** TY-15: the Getting started checklist; sample rows don't count as the user's own. */
export async function setupProgress(tx: Tx, sample: SampleData | null) {
  const n = async (q: Promise<{ n: number }[]>) => (await q)[0].n > 0
  const steps = [
    { id: "account", label: "Add an account", href: "/finance/accounts", done: await n(tx.select({ n: count }).from(wallets).where(notSample(wallets.id, sample?.wallets))) },
    { id: "task", label: "Add a task", href: "/todo", done: await n(tx.select({ n: count }).from(tasks).where(notSample(tasks.id, sample?.tasks))) },
    { id: "event", label: "Add an event", href: "/agenda", done: await n(tx.select({ n: count }).from(events).where(notSample(events.id, sample?.events))) },
    {
      id: "bill",
      label: "Add a bill or subscription",
      href: "/finance/subscriptions",
      done: await n(tx.select({ n: count }).from(subscriptions).where(and(eq(subscriptions.kind, "expense"), notSample(subscriptions.id, sample?.subscriptions)))),
    },
    { id: "push", label: "Turn on notifications", href: "/settings", done: await n(tx.select({ n: count }).from(pushDevices)) },
  ]
  return { steps, done: steps.filter((s) => s.done).length }
}
