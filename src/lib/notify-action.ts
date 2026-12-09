import { createHmac, timingSafeEqual } from "node:crypto"

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const sign = (secret: string, body: string) => createHmac("sha256", secret).update(`lifo-notify:${body}`).digest("base64url")

/** AC-22: a signed reference to one notification, so its buttons work from a locked phone without a session. */
export function actionRef(userId: string, notificationId: string, secret = process.env.NOTIFY_ACTION_SECRET) {
  if (!secret) return null
  const body = `${userId}.${notificationId}`
  return `${body}.${sign(secret, body)}`
}

export function readActionRef(ref: unknown, secret = process.env.NOTIFY_ACTION_SECRET) {
  if (!secret || typeof ref !== "string" || ref.length > 200) return null
  const [userId, notificationId, sig] = ref.split(".")
  if (!UUID.test(userId ?? "") || !UUID.test(notificationId ?? "") || !sig) return null
  const want = Buffer.from(sign(secret, `${userId}.${notificationId}`))
  const got = Buffer.from(sig)
  return got.length === want.length && timingSafeEqual(got, want) ? { userId, notificationId } : null
}

/** The buttons a push shows (AC-22). Money changes need the app: "Paid" only opens it. */
export function pushActions(sourceType: string | null, hasNotes = false) {
  if (sourceType === "tasks")
    return [
      { action: "done", title: "Done" },
      { action: "snooze", title: "Snooze 1h" },
    ]
  if (sourceType === "subscriptions")
    return [
      { action: "paid", title: "Paid" },
      { action: "skip", title: "Skip" },
    ]
  if (sourceType === "events" && hasNotes) return [{ action: "notes", title: "Open notes" }]
  return []
}
