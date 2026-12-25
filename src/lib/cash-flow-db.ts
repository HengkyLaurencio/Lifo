import { and, asc, eq, gte, isNull, or, sql } from "drizzle-orm"
import type { Tx } from "@/db"
import { debts, goals, subscriptionCharges, subscriptions } from "@/db/schema"
import { debtPaid, goalSaved, walletsWithBalance } from "./finance-db"

/** FN-27/29: what Today and the Finance overview read about the money ahead. Both use the same rows for their bills, debts and goals. */
export async function moneyAhead(tx: Tx) {
  return {
    wallets: await walletsWithBalance(tx),
    items: await tx.select().from(subscriptions).where(eq(subscriptions.status, "active")),
    // all unpaid ones; the settled ones only where the item's next dates could meet them
    charges: await tx
      .select({ subscriptionId: subscriptionCharges.subscriptionId, dueDate: subscriptionCharges.dueDate, amount: subscriptionCharges.amount, status: subscriptionCharges.status })
      .from(subscriptionCharges)
      .innerJoin(subscriptions, and(eq(subscriptions.id, subscriptionCharges.subscriptionId), eq(subscriptions.status, "active")))
      .where(or(eq(subscriptionCharges.status, "pending"), gte(subscriptionCharges.dueDate, subscriptions.nextBillingDate))),
    debts: await tx
      .select({ id: debts.id, person: debts.person, direction: debts.direction, dueDate: debts.dueDate, left: sql<number>`greatest(${debts.amount} - ${debtPaid}, 0)`.mapWith(Number) })
      .from(debts)
      .where(isNull(debts.settledAt))
      .orderBy(asc(debts.dueDate)),
    goals: await tx.select({ walletId: goals.walletId, target: goals.targetAmount, saved: goalSaved }).from(goals).where(isNull(goals.archivedAt)),
  }
}
