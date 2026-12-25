import { withUser } from "@/db"
import { errorFacts } from "@/lib/error-facts"
import { logError } from "@/lib/error-log"
import { checkPin } from "@/lib/pin-check"
import { BackupError, restoreBackup, type RestoreResult } from "@/lib/restore"
import { markActive } from "@/lib/send-gate"
import { getAuthState, touch } from "@/lib/session"
import { collect, inflate, MAX_BACKUP_GZIP, MAX_BACKUP_JSON, TooLargeError } from "@/lib/unzip"

/** Undoes everything the dry run did. */
class DryRun extends Error {}

const fail = (status: number, error: string) => Response.json({ error }, { status })

/**
 * AC-29: POST a form with `pin`, `data` (data.json, gzipped) and `dryRun`. Anything but dryRun=false only counts:
 * the same code runs and is rolled back, so the preview can't differ from the real run. Photos follow one by one (./photo).
 */
export async function POST(req: Request) {
  const a = await getAuthState()
  if (!a || a.state !== "unlocked" || a.deletedAt) return fail(401, "Unlock Lifo first")
  await touch(a)
  let form: FormData
  try {
    if (!req.body) return fail(400, "Pick a backup")
    const body = await collect(req.body, MAX_BACKUP_GZIP + 10_000)
    form = await new Response(body, { headers: { "content-type": req.headers.get("content-type") ?? "" } }).formData()
  } catch (e) {
    return e instanceof TooLargeError ? fail(413, "This backup is too large to restore.") : fail(400, "Pick a backup")
  }
  const pin = form.get("pin")
  const r = await checkPin(a.user.id, a.session.id, typeof pin === "string" ? pin : "")
  if (!r.ok) return Response.json(r, { status: 403 })
  const packed = form.get("data")
  if (!packed || typeof packed === "string") return fail(400, "Pick a backup")

  let file: unknown
  try {
    file = JSON.parse(new TextDecoder().decode(await inflate(packed, "gzip", MAX_BACKUP_JSON)))
  } catch (e) {
    return e instanceof TooLargeError ? fail(413, "This backup is too large to restore.") : fail(400, "This backup can't be read. Export it again.")
  }

  const dryRun = form.get("dryRun") !== "false"
  let result: RestoreResult | undefined
  try {
    await withUser(a.user.id, async (tx) => {
      result = await restoreBackup(tx, a.user.id, file)
      if (dryRun) throw new DryRun()
    })
  } catch (e) {
    if (e instanceof BackupError) return fail(400, e.message)
    if (!(e instanceof DryRun)) {
      // never thrown on: the message of a database error quotes the user's data. 22 and 23: a value the database refuses
      if (/^2[23]/.test(errorFacts(e).code)) return fail(400, "Part of this backup can't be read. Nothing was added.")
      await logError("route", "restore", e)
      return fail(500, "Restore failed. Nothing was added. Try again.")
    }
  }
  if (!dryRun) await markActive()
  return Response.json(result)
}
