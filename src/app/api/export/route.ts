import { eq } from "drizzle-orm"
import { db, withUser } from "@/db"
import { users } from "@/db/schema"
import { toCsv, zip } from "@/lib/export"
import { EXPORT_TABLES } from "@/lib/export-tables"
import { checkPin } from "@/lib/pin-check"
import { getAuthState } from "@/lib/session"

/** AC-14: POST { pin } → lifo-export-YYYY-MM-DD.zip with data.json + one UTF-8 CSV per table, grouped by module. */
export async function POST(req: Request) {
  const a = await getAuthState()
  if (!a || a.state !== "unlocked") return Response.json({ error: "Unlock Lifo first" }, { status: 401 })
  const { pin } = (await req.json().catch(() => ({}))) as { pin?: unknown }
  const r = await checkPin(a.user.id, a.session.id, typeof pin === "string" ? pin : "")
  if (!r.ok) return Response.json(r, { status: 403 })

  const [profile] = await db
    .select({ id: users.id, name: users.name, email: users.email, nickname: users.nickname, createdAt: users.createdAt })
    .from(users)
    .where(eq(users.id, a.user.id))
  const data = await withUser(a.user.id, async (tx) => {
    const out: Record<string, Record<string, Record<string, unknown>[]>> = {}
    for (const [module, tables] of Object.entries(EXPORT_TABLES)) {
      out[module] = {}
      for (const [name, table] of Object.entries(tables)) {
        const rows = (await tx.select().from(table)) as Record<string, unknown>[]
        for (const row of rows) delete row.searchVector // derived search index, not data
        out[module][name] = rows
      }
    }
    return out
  })

  const now = new Date()
  const enc = new TextEncoder()
  const files = [
    { name: "data.json", data: enc.encode(JSON.stringify({ exportedAt: now.toISOString(), profile, ...data }, null, 2)) },
    ...Object.entries(data).flatMap(([module, tables]) =>
      Object.entries(tables).map(([name, rows]) => ({ name: `${module}/${name}.csv`, data: enc.encode(toCsv(rows)) })),
    ),
  ]
  const body = zip(files, now)
  return new Response(body, {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="lifo-export-${now.toISOString().slice(0, 10)}.zip"`,
      "Cache-Control": "no-store",
    },
  })
}
