import { sql } from "drizzle-orm"
import { check, index, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core"
import { id, ownerPolicy } from "./_common"
import { users } from "./auth"

export const LINK_KINDS = ["task", "event", "note", "transaction", "subscription", "goal", "debt", "wallet"] as const
export type LinkKind = (typeof LINK_KINDS)[number]
const kinds = sql.raw(LINK_KINDS.map((k) => `'${k}'`).join(", "))

/** CX-09: a link between any two records, stored once per pair (smaller (kind, id) as `a`) and read both ways. */
export const links = pgTable(
  "links",
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    aKind: text().$type<LinkKind>().notNull(),
    aId: uuid().notNull(),
    bKind: text().$type<LinkKind>().notNull(),
    bId: uuid().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("links_a_kind_ck", sql`${t.aKind} in (${kinds})`),
    check("links_b_kind_ck", sql`${t.bKind} in (${kinds})`),
    check("links_not_self_ck", sql`(${t.aKind}, ${t.aId}) <> (${t.bKind}, ${t.bId})`),
    unique("links_pair_uq").on(t.userId, t.aKind, t.aId, t.bKind, t.bId),
    index("links_a_idx").on(t.userId, t.aKind, t.aId),
    index("links_b_idx").on(t.userId, t.bKind, t.bId),
    ownerPolicy("links"),
  ],
)
