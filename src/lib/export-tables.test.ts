import { getTableName, is } from "drizzle-orm"
import { PgTable } from "drizzle-orm/pg-core"
import { expect, it } from "vitest"
import * as schema from "@/db/schema"
import { EXPORT_TABLES, NOT_EXPORTED } from "./export-tables"

it("exports every table with user data, or says why not (QLT-04)", () => {
  const all = Object.values(schema as Record<string, unknown>).filter((t): t is PgTable => is(t, PgTable)).map((t) => getTableName(t))
  const exported = Object.values(EXPORT_TABLES).flatMap((m) => Object.values(m as Record<string, PgTable>).map((t) => getTableName(t)))
  expect(exported).toEqual(expect.arrayContaining(["note_images", "links"]))
  expect([...exported, ...NOT_EXPORTED].sort()).toEqual([...new Set(all)].sort())
})
