import { asc, sql } from "drizzle-orm"
import type { Metadata } from "next"
import { PageHeader, PageTitle } from "@/components/shell/page-header"
import { withUser } from "@/db"
import { categories } from "@/db/schema"
import { requireUnlocked } from "@/lib/session"
import { CategoryManager } from "../finance-client"
import { FinanceNav } from "../parts"

// Every page reads the signed-in user's data on each request, so navigations wait on the server by design.
export const instant = false

export const metadata: Metadata = { title: "Categories · Lifo" }

/** FN-03 */
export default async function CategoriesPage() {
  const { userId } = await requireUnlocked()
  const rows = await withUser(userId, (tx) =>
    tx
      .select({
        id: categories.id,
        name: categories.name,
        kind: categories.kind,
        icon: categories.icon,
        tone: categories.tone,
        isSystem: categories.isSystem,
        archivedAt: categories.archivedAt,
        uses: sql<number>`(select count(*) from transactions t where t.category_id = "categories"."id" and t.deleted_at is null)`.mapWith(Number),
      })
      .from(categories)
      .orderBy(asc(categories.name)),
  )
  return (
    <>
      <PageHeader eyebrow="Finance" back="/">
        <PageTitle>Categories</PageTitle>
      </PageHeader>
      <FinanceNav current="/finance/categories" />
      <CategoryManager categories={rows.map(({ archivedAt, ...c }) => ({ ...c, archived: !!archivedAt }))} />
    </>
  )
}
