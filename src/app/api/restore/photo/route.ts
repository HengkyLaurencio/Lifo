import { withUser } from "@/db"
import { logError } from "@/lib/error-log"
import { photoInput, restorePhoto } from "@/lib/restore"
import { getAuthState, touch } from "@/lib/session"
import { collect } from "@/lib/unzip"

/** AC-29: POST { photo, dataUrl }: one photo of a restored backup. No PIN: it only fills a row of this user that has no photo. */
export async function POST(req: Request) {
  const a = await getAuthState()
  if (!a || a.state !== "unlocked" || a.deletedAt) return Response.json({ error: "Unlock Lifo first" }, { status: 401 })
  await touch(a)
  const body = req.body && (await collect(req.body, 710_000).catch(() => null))
  let json: unknown = null
  try {
    json = body && JSON.parse(new TextDecoder().decode(body))
  } catch {}
  const v = photoInput.safeParse(json)
  if (!v.success) return Response.json({ error: "That photo can't be added" }, { status: 400 })
  try {
    return Response.json({ added: await withUser(a.user.id, (tx) => restorePhoto(tx, a.user.id, v.data)) })
  } catch (e) {
    // never thrown on: the message of a database error quotes the photo
    await logError("route", "restore photo", e)
    return Response.json({ error: "That photo can't be added" }, { status: 500 })
  }
}
