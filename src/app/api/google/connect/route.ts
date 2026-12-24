import { cookies } from "next/headers"
import { redirect } from "next/navigation"
import { appOrigin } from "@/lib/google-api"
import { consentUrl, newState, STATE_COOKIE } from "@/lib/google-connect"
import { getAuthState } from "@/lib/session"

/** AG-11: Settings → "Connect Google Calendar". */
export async function GET() {
  const a = await getAuthState()
  if (!a || a.state !== "unlocked" || a.deletedAt) redirect("/settings")
  const state = newState(a.session.id)
  const jar = await cookies()
  // lax: Google's answer is a navigation from another site
  jar.set(STATE_COOKIE, state, { httpOnly: true, secure: appOrigin().startsWith("https:"), sameSite: "lax", path: "/api/google", maxAge: 600 })
  redirect(consentUrl(state).toString())
}
