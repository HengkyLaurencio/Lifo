import { eq } from "drizzle-orm"
import { withUser } from "@/db"
import { transactions } from "@/db/schema"
import { getAuthState } from "@/lib/session"

/** FN-09: a transaction's receipt photo, for its owner on an unlocked session only. */
export async function GET(_req: Request, ctx: RouteContext<"/api/receipts/[id]">) {
  const a = await getAuthState()
  if (!a || a.state !== "unlocked" || a.deletedAt) return new Response(null, { status: 401 })
  const { id } = await ctx.params
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response(null, { status: 404 })
  const [t] = await withUser(a.user.id, (tx) => tx.select({ url: transactions.receiptUrl }).from(transactions).where(eq(transactions.id, id)))
  const m = t?.url?.match(/^data:(image\/(?:jpeg|png|webp));base64,(.+)$/)
  if (!m) return new Response(null, { status: 404 })
  return new Response(Buffer.from(m[2], "base64"), {
    headers: { "content-type": m[1], "cache-control": "private, no-store", "x-content-type-options": "nosniff" },
  })
}
