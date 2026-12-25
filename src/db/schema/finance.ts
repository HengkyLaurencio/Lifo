import { sql } from "drizzle-orm"
import { bigint, boolean, check, date, index, integer, jsonb, pgTable, smallint, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core"
import { deletedAt, id, ownerPolicy, timestamps } from "./_common"
import { users } from "./auth"

const userId = () =>
  uuid()
    .notNull()
    .references(() => users.id, { onDelete: "cascade" })
/** Whole rupiah, always positive; safe in a Number up to 9 quadrillion. */
const money = () => bigint({ mode: "number" })

/** FN-12: the columns of the bank's CSV, by header name. */
export type StatementFormat = { date: string; amount: string; note: string; type: string | null; dateFormat: "YYYY-MM-DD" | "DD/MM/YYYY" | "MM/DD/YYYY"; positiveIsSpending: boolean }

/** Wallets/finance accounts (original ERD: `accounts`, renamed because Better Auth uses it). */
export const wallets = pgTable(
  "wallets",
  {
    id: id(),
    userId: userId(),
    name: text().notNull(),
    type: text().$type<"cash" | "bank" | "ewallet" | "credit" | "other">().notNull(),
    openingBalance: money().notNull().default(0),
    // FN-18: credit cards only
    statementDay: smallint(),
    dueDay: smallint(),
    // FN-12: how the last statement import read the file
    statementFormat: jsonb().$type<StatementFormat>(),
    position: integer().notNull().default(0),
    archivedAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    check("wallets_type_ck", sql`${t.type} in ('cash', 'bank', 'ewallet', 'credit', 'other')`),
    check(
      "wallets_card_days_ck",
      sql`(${t.statementDay} is null or (${t.type} = 'credit' and ${t.statementDay} between 1 and 31))
       and (${t.dueDay} is null or (${t.type} = 'credit' and ${t.dueDay} between 1 and 31))`,
    ),
    index("wallets_user_idx").on(t.userId, t.position),
    ownerPolicy("wallets"),
  ],
)

export const categories = pgTable(
  "categories",
  {
    id: id(),
    userId: userId(),
    name: text().notNull(),
    kind: text().$type<"income" | "expense">().notNull(),
    icon: text(),
    tone: text().$type<"brand" | "peach">().notNull().default("brand"),
    isSystem: boolean().notNull().default(false),
    archivedAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    check("categories_kind_ck", sql`${t.kind} in ('income', 'expense')`),
    check("categories_tone_ck", sql`${t.tone} in ('brand', 'peach')`),
    uniqueIndex("categories_name_uq").on(t.userId, t.kind, sql`lower(${t.name})`),
    ownerPolicy("categories"),
  ],
)

export const transactions = pgTable(
  "transactions",
  {
    id: id(),
    userId: userId(),
    walletId: uuid()
      .notNull()
      .references(() => wallets.id, { onDelete: "restrict" }),
    type: text().$type<"income" | "expense" | "transfer">().notNull(),
    amount: money().notNull(),
    categoryId: uuid().references(() => categories.id, { onDelete: "restrict" }),
    toWalletId: uuid().references(() => wallets.id, { onDelete: "restrict" }),
    // no default: "today" depends on the user's time zone, set by the app
    occurredOn: date().notNull(),
    occurredAt: timestamp({ withTimezone: true }),
    note: text(),
    receiptUrl: text(),
    payeeId: uuid().references(() => payees.id, { onDelete: "set null" }),
    goalId: uuid().references(() => goals.id, { onDelete: "set null" }),
    debtId: uuid().references(() => debts.id, { onDelete: "set null" }),
    deletedAt: deletedAt(),
    ...timestamps,
  },
  (t) => [
    check("transactions_type_ck", sql`${t.type} in ('income', 'expense', 'transfer')`),
    check("transactions_amount_ck", sql`${t.amount} > 0`),
    check(
      "transactions_shape_ck",
      sql`(${t.type} = 'transfer' and ${t.toWalletId} is not null and ${t.categoryId} is null and ${t.toWalletId} <> ${t.walletId})
       or (${t.type} <> 'transfer' and ${t.toWalletId} is null and ${t.categoryId} is not null)`,
    ),
    index("transactions_date_idx").on(t.userId, t.occurredOn.desc()).where(sql`${t.deletedAt} is null`),
    index("transactions_category_idx").on(t.userId, t.categoryId, t.occurredOn),
    index("transactions_goal_idx").on(t.goalId).where(sql`${t.goalId} is not null`),
    index("transactions_debt_idx").on(t.debtId).where(sql`${t.debtId} is not null`),
    ownerPolicy("transactions"),
  ],
)

export const budgets = pgTable(
  "budgets",
  {
    id: id(),
    userId: userId(),
    // category kind = expense is checked by the app
    categoryId: uuid()
      .notNull()
      .references(() => categories.id, { onDelete: "restrict" }),
    month: date().notNull(),
    amount: money().notNull(),
    ...timestamps,
  },
  (t) => [
    check("budgets_month_ck", sql`extract(day from ${t.month}) = 1`),
    check("budgets_amount_ck", sql`${t.amount} > 0`),
    uniqueIndex("budgets_uq").on(t.userId, t.categoryId, t.month),
    ownerPolicy("budgets"),
  ],
)

/** FN-17: who was paid; remembers the last category for suggestions. */
export const payees = pgTable(
  "payees",
  {
    id: id(),
    userId: userId(),
    name: text().notNull(),
    defaultCategoryId: uuid().references(() => categories.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [uniqueIndex("payees_name_uq").on(t.userId, sql`lower(${t.name})`), ownerPolicy("payees")],
)

/** FN-24: parts of a split expense; budgets count the parts instead of the transaction's category. */
export const transactionSplits = pgTable(
  "transaction_splits",
  {
    id: id(),
    userId: userId(),
    transactionId: uuid()
      .notNull()
      .references(() => transactions.id, { onDelete: "cascade" }),
    categoryId: uuid()
      .notNull()
      .references(() => categories.id, { onDelete: "restrict" }),
    amount: money().notNull(),
    note: text(),
    ...timestamps,
  },
  (t) => [
    check("transaction_splits_amount_ck", sql`${t.amount} > 0`),
    index("transaction_splits_tx_idx").on(t.transactionId),
    ownerPolicy("transaction_splits"),
  ],
)

/** FN-15: one-tap transactions. */
export const transactionTemplates = pgTable(
  "transaction_templates",
  {
    id: id(),
    userId: userId(),
    name: text().notNull(),
    type: text().$type<"income" | "expense" | "transfer">().notNull(),
    amount: money(),
    walletId: uuid().references(() => wallets.id, { onDelete: "set null" }),
    toWalletId: uuid().references(() => wallets.id, { onDelete: "set null" }),
    categoryId: uuid().references(() => categories.id, { onDelete: "set null" }),
    payeeId: uuid().references(() => payees.id, { onDelete: "set null" }),
    note: text(),
    position: integer().notNull().default(0),
    ...timestamps,
  },
  (t) => [
    check("transaction_templates_type_ck", sql`${t.type} in ('income', 'expense', 'transfer')`),
    check("transaction_templates_amount_ck", sql`${t.amount} is null or ${t.amount} > 0`),
    ownerPolicy("transaction_templates"),
  ],
)

/** FN-22: savings goals; progress = transfers into the goal − transfers out of it. */
export const goals = pgTable(
  "goals",
  {
    id: id(),
    userId: userId(),
    name: text().notNull(),
    targetAmount: money().notNull(),
    targetDate: date(),
    walletId: uuid().references(() => wallets.id, { onDelete: "set null" }),
    tone: text().$type<"brand" | "peach">().notNull().default("brand"),
    archivedAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    check("goals_amount_ck", sql`${t.targetAmount} > 0`),
    check("goals_tone_ck", sql`${t.tone} in ('brand', 'peach')`),
    ownerPolicy("goals"),
  ],
)

/** FN-23: money owed by or to the user; repayments are transactions with this debt_id. */
export const debts = pgTable(
  "debts",
  {
    id: id(),
    userId: userId(),
    direction: text().$type<"i_owe" | "owed_to_me">().notNull(),
    person: text().notNull(),
    amount: money().notNull(),
    dueDate: date(),
    note: text(),
    settledAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    check("debts_direction_ck", sql`${t.direction} in ('i_owe', 'owed_to_me')`),
    check("debts_amount_ck", sql`${t.amount} > 0`),
    index("debts_due_idx").on(t.userId, t.dueDate).where(sql`${t.settledAt} is null`),
    ownerPolicy("debts"),
  ],
)
