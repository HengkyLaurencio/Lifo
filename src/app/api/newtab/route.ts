import { eq } from "drizzle-orm"
import { db, withUser } from "@/db"
import { extensionTokens } from "@/db/schema"
import { setDone } from "@/lib/habits-db"
import { isUnchanged, newTabRequest } from "@/lib/newtab"
import { noteChoices, readCode, snapshot, timezoneOf } from "@/lib/newtab-db"
import { noteInput, syncNote } from "@/lib/notes-db"
import { markActive, readActive } from "@/lib/send-gate"
import { addPlainTask, addQuickTask, markTaskDone } from "@/lib/todo-db"

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } })

/**
 * XT-02: everything the new tab extension may do, with its connection code instead of a session.
 * No CORS headers: the extension has host permission, other sites stay blocked.
 */
export async function POST(req: Request) {
  const parsed = newTabRequest.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return json({ error: "Invalid request" }, 400)
  const r = parsed.data

  // the marker is read before the data: a change in between shows up as a newer marker next time, never lost
  let version = r.op === "sync" ? await readActive() : null
  // answered before the code is checked (that needs the database); it says nothing about the user
  if (r.op === "sync" && isUnchanged(r, version)) return json({ unchanged: true })

  const user = await readCode(req.headers.get("authorization"))
  if (!user) return json({ error: "Connect Lifo again" }, 401)
  const { userId } = user

  if (r.op === "disconnect") {
    await db.delete(extensionTokens).where(eq(extensionTokens.id, user.id))
    return json({ ok: true })
  }
  if (r.op === "list-notes") return json({ notes: await withUser(userId, noteChoices) })

  let copied: boolean | undefined
  if (r.op !== "sync") {
    const done = await withUser(userId, async (tx): Promise<{ ok: true; copied?: boolean } | { ok: false; error: string }> => {
      if (r.op === "save-note") {
        const v = noteInput.safeParse(r)
        if (!v.success) return { ok: false, error: v.error.issues[0].message }
        return { ok: true, ...(await syncNote(tx, userId, r)) }
      }
      if (r.op === "save-task") {
        await addPlainTask(tx, userId, r)
        return { ok: true }
      }
      if (r.op === "set-habit" && !user.showsAgenda) return { ok: false, error: "This connection doesn't include habits. Connect Lifo again to allow them." }
      const tz = await timezoneOf(tx, userId)
      if (r.op === "set-done") return markTaskDone(tx, userId, tz, r.id, r.done)
      if (r.op === "set-habit") return setDone(tx, userId, tz, r.id, r.day, r.done)
      return addQuickTask(tx, userId, tz, r.text, { listId: null, day: "today", client: { id: r.id, at: r.at } })
    })
    if (!done.ok) return json({ error: done.error }, 400)
    copied = done.copied
    version = await markActive() // committed above; the snapshot below is read after it
  }
  return json({ ...(await withUser(userId, (tx) => snapshot(tx, user, r, version))), copied })
}
