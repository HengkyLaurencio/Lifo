import { and, eq, getTableColumns, isNull, sql } from "drizzle-orm"
import type { PgColumn, PgTable } from "drizzle-orm/pg-core"
import { db, withUser } from "@/db"
import { noteImages, notifications, transactions, users, userSettings } from "@/db/schema"
import { photoFile, toCsv, zipStream } from "@/lib/export"
import { EXPORT_TABLES } from "@/lib/export-tables"
import { checkPin } from "@/lib/pin-check"
import { getAuthState } from "@/lib/session"

/** Photos stored as data URLs, by exported table name. */
const PHOTOS: Record<string, { column: string; data: PgColumn; id: PgColumn; table: PgTable }> = {
  transactions: { column: "receiptUrl", data: transactions.receiptUrl, id: transactions.id, table: transactions },
  note_images: { column: "data", data: noteImages.data, id: noteImages.id, table: noteImages },
}

/** AC-14: POST { pin } → lifo-export-YYYY-MM-DD.zip with data.json, one UTF-8 CSV per table (grouped by module) and the photos. */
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
  const userId = a.user.id
  const now = new Date()
  const data = await withUser(userId, async (tx) => {
    // AC-30: from here on the last backup is this one, so a reminder that still waits is out of date
    await tx.update(userSettings).set({ lastExportAt: now }).where(eq(userSettings.userId, userId))
    await tx.delete(notifications).where(and(eq(notifications.sourceType, "backup"), isNull(notifications.sentAt)))
    const out: Record<string, Record<string, Record<string, unknown>[]>> = {}
    for (const [module, tables] of Object.entries(EXPORT_TABLES)) {
      out[module] = {}
      for (const [name, table] of Object.entries(tables)) {
        // photos become files of their own (below); here only whether there is one
        const columns = { ...getTableColumns(table), ...(PHOTOS[name] && { [PHOTOS[name].column]: sql<boolean>`${PHOTOS[name].data} is not null` }) }
        const rows = (await tx.select(columns).from(table)) as Record<string, unknown>[]
        for (const row of rows) delete row.searchVector // derived search index, not data
        out[module][name] = rows
      }
    }
    return out
  })

  const enc = new TextEncoder()
  const texts = [
    { name: "data.json", data: enc.encode(JSON.stringify({ version: 1, exportedAt: now.toISOString(), profile, ...data }, null, 2)) },
    ...Object.entries(data).flatMap(([module, tables]) =>
      Object.entries(tables).map(([name, rows]) => ({ name: `${module}/${name}.csv`, data: enc.encode(toCsv(rows)) })),
    ),
  ]
  async function* files() {
    yield* texts
    for (const [name, p] of Object.entries(PHOTOS))
      for (const row of Object.values(data).flatMap((tables) => tables[name] ?? [])) {
        if (!row[p.column]) continue
        const [photo] = await withUser(userId, (tx) => tx.select({ url: sql<string | null>`${p.data}` }).from(p.table).where(eq(p.id, row.id as string)))
        const file = photo?.url && photoFile(`photos/${name}/${row.id}`, photo.url)
        if (file) yield file
      }
  }
  // streamed: a buffered response has a size limit on Vercel, and photos add up
  const zip = zipStream(files(), now)
  const body = new ReadableStream<Uint8Array>({
    async pull(c) {
      const { value, done } = await zip.next()
      if (done) c.close()
      else c.enqueue(value)
    },
    cancel: () => void zip.return(undefined),
  })
  return new Response(body, {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="lifo-export-${now.toISOString().slice(0, 10)}.zip"`,
      "Cache-Control": "no-store",
    },
  })
}
