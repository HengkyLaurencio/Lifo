import { sql } from "drizzle-orm"
import { bigint, boolean, check, date, index, integer, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core"
import { deletedAt, id, ownerPolicy, timestamps } from "./_common"
import { users } from "./auth"

const userId = () =>
  uuid()
    .notNull()
    .references(() => users.id, { onDelete: "cascade" })
/** Rupiah utuh, selalu positif; aman di Number sampai 9 kuadriliun. */
const money = () => bigint({ mode: "number" })

/** Dompet/akun keuangan (ERD awal: `accounts`, diganti karena dipakai Better Auth). */
export const wallets = pgTable(
  "wallets",
  {
    id: id(),
    userId: userId(),
    name: text().notNull(),
    type: text().$type<"cash" | "bank" | "ewallet" | "credit" | "other">().notNull(),
    openingBalance: money().notNull().default(0),
    position: integer().notNull().default(0),
    archivedAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    check("wallets_type_ck", sql`${t.type} in ('cash', 'bank', 'ewallet', 'credit', 'other')`),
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
    // tanpa default: "hari ini" bergantung zona waktu pengguna, diisi aplikasi
    occurredOn: date().notNull(),
    occurredAt: timestamp({ withTimezone: true }),
    note: text(),
    receiptUrl: text(),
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
    ownerPolicy("transactions"),
  ],
)

export const budgets = pgTable(
  "budgets",
  {
    id: id(),
    userId: userId(),
    // kategori kind = expense dicek aplikasi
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
