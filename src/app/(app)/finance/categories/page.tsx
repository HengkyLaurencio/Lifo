import { asc, sql } from "drizzle-orm"
import type { Metadata } from "next"
import { PageHeader, PageTitle } from "@/components/shell/page-header"
import { withUser } from "@/db"
import { categories, payees } from "@/db/schema"
import { requireUnlocked } from "@/lib/session"
import { CategoryManager } from "../categories"
import { FinanceNav, FinanceTabs } from "../parts"
import { PayeeManager } from "./payees"

// Every page reads the signed-in user's data on each request, so navigations wait on the server by design.
export const instant = false

export const metadata: Metadata = { title: "Categories · Lifo" }

/** FN-03 */
export default async function CategoriesPage() {
  const { userId } = await requireUnlocked()
  const [rows, people] = await withUser(userId, async (tx) => [
    await tx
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
    await tx
      .select({ id: payees.id, name: payees.name, uses: sql<number>`(select count(*) from transactions t where t.payee_id = "payees"."id" and t.deleted_at is null)`.mapWith(Number) })
      .from(payees)
      .orderBy(asc(payees.name)),
  ])
  return (
    <>
      <PageHeader eyebrow="Finance" tabs={<FinanceTabs />}>
        <PageTitle>Categories</PageTitle>
      </PageHeader>
      <FinanceNav />
      <CategoryManager categories={rows.map(({ archivedAt, ...c }) => ({ ...c, archived: !!archivedAt }))} />
      <PayeeManager payees={people} />
    </>
  )
}
