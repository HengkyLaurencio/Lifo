import { sql } from "drizzle-orm"
import { bigint, check, date, index, pgTable, smallint, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core"
import { id, ownerPolicy, timestamps } from "./_common"
import { users } from "./auth"
import { categories, transactions, wallets } from "./finance"

const userId = () =>
  uuid()
    .notNull()
    .references(() => users.id, { onDelete: "cascade" })

export const subscriptions = pgTable(
  "subscriptions",
  {
    id: id(),
    userId: userId(),
    name: text().notNull(),
    amount: bigint({ mode: "number" }).notNull(),
    cycleUnit: text().$type<"week" | "month" | "year">().notNull(),
    cycleCount: smallint().notNull().default(1),
    billingAnchorDay: smallint().notNull(),
    nextBillingDate: date().notNull(),
    // SB-01: a recurring bill, income or transfer between accounts
    kind: text().$type<"expense" | "income" | "transfer">().notNull().default("expense"),
    walletId: uuid().references(() => wallets.id, { onDelete: "restrict" }),
    toWalletId: uuid().references(() => wallets.id, { onDelete: "restrict" }),
    categoryId: uuid().references(() => categories.id, { onDelete: "restrict" }),
    status: text().$type<"active" | "paused" | "cancelled">().notNull().default("active"),
    reminderDaysBefore: smallint().notNull().default(1),
    trialEndsOn: date(),
    endedOn: date(),
    initial: text(),
    tone: text().$type<"brand" | "peach">().notNull().default("brand"),
    ...timestamps,
  },
  (t) => [
    check("subscriptions_amount_ck", sql`${t.amount} > 0`),
    check("subscriptions_cycle_unit_ck", sql`${t.cycleUnit} in ('week', 'month', 'year')`),
    check("subscriptions_cycle_count_ck", sql`${t.cycleCount} > 0`),
    check("subscriptions_anchor_ck", sql`${t.billingAnchorDay} between 1 and 31`),
    check("subscriptions_status_ck", sql`${t.status} in ('active', 'paused', 'cancelled')`),
    check("subscriptions_tone_ck", sql`${t.tone} in ('brand', 'peach')`),
    check("subscriptions_kind_ck", sql`${t.kind} in ('expense', 'income', 'transfer')`),
    check(
      "subscriptions_shape_ck",
      sql`(${t.kind} = 'transfer' and ${t.walletId} is not null and ${t.toWalletId} is not null and ${t.categoryId} is null and ${t.toWalletId} <> ${t.walletId})
       or (${t.kind} <> 'transfer' and ${t.toWalletId} is null and ${t.categoryId} is not null)`,
    ),
    index("subscriptions_due_idx").on(t.userId, t.status, t.nextBillingDate),
    ownerPolicy("subscriptions"),
  ],
)

/** One row per billing date. */
export const subscriptionCharges = pgTable(
  "subscription_charges",
  {
    id: id(),
    userId: userId(),
    subscriptionId: uuid()
      .notNull()
      .references(() => subscriptions.id, { onDelete: "cascade" }),
    dueDate: date().notNull(),
    amount: bigint({ mode: "number" }).notNull(),
    status: text().$type<"pending" | "paid" | "skipped">().notNull().default("pending"),
    transactionId: uuid()
      .unique()
      .references(() => transactions.id, { onDelete: "set null" }),
    resolvedAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    check("subscription_charges_status_ck", sql`${t.status} in ('pending', 'paid', 'skipped')`),
    uniqueIndex("subscription_charges_due_uq").on(t.subscriptionId, t.dueDate),
    index("subscription_charges_job_idx").on(t.status, t.dueDate),
    ownerPolicy("subscription_charges"),
  ],
)
