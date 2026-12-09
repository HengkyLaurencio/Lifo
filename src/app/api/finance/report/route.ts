import { and, gte, lte } from "drizzle-orm"
import { withUser } from "@/db"
import { transactions } from "@/db/schema"
import { toCsv } from "@/lib/export"
import { monthEnd } from "@/lib/finance"
import { transactionRows } from "@/lib/finance-db"
import { getAuthState } from "@/lib/session"

/** FN-10: GET ?month=YYYY-MM → that month's transactions as UTF-8 CSV. */
export async function GET(req: Request) {
  const a = await getAuthState()
  if (!a || a.state !== "unlocked" || a.deletedAt) return Response.json({ error: "Unlock Lifo first" }, { status: 401 })
  const m = new URL(req.url).searchParams.get("month") ?? ""
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(m)) return Response.json({ error: "Pick a month" }, { status: 400 })
  const month = `${m}-01`
  const rows = await withUser(a.user.id, (tx) =>
    transactionRows(tx, and(gte(transactions.occurredOn, month), lte(transactions.occurredOn, monthEnd(month))), 100_000),
  )
  const csv = toCsv(
    rows.reverse().map((t) => ({
      date: t.occurredOn,
      type: t.type,
      amount: t.amount,
      category: t.categoryName ?? "",
      account: t.walletName,
      to_account: t.toWalletName ?? "",
      note: t.note ?? "",
    })),
  )
  return new Response(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="lifo-report-${m}.csv"`,
      "cache-control": "private, no-store",
    },
  })
}
