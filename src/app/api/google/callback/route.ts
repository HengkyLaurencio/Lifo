import { cookies } from "next/headers"
import { redirect } from "next/navigation"
import { connectGoogle, STATE_COOKIE, validState } from "@/lib/google-connect"
import { logError } from "@/lib/error-log"
import { getAuthState } from "@/lib/session"

/**
 * Google's answer. The app may have locked while the user was at Google, so an unlocked session isn't needed here:
 * the state proves this same session asked while it was, at most 10 minutes ago. Settings asks for the PIN.
 */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams
  const a = await getAuthState()
  if (!a || a.deletedAt) redirect("/sign-in")
  const jar = await cookies()
  const cookie = jar.get(STATE_COOKIE)?.value
  jar.delete({ name: STATE_COOKIE, path: "/api/google" })
  const code = q.get("code")
  let result = "failed"
  if (q.get("error") === "access_denied") result = "denied"
  else if (code && validState(q.get("state"), cookie, a.session.id))
    result = await connectGoogle(a.user.id, code).catch(async (e) => {
      await logError("route", "google connect", e)
      return "failed"
    })
  redirect(`/settings?google=${result}#google`)
}
