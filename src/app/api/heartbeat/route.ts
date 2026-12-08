import { getAuthState, touch } from "@/lib/session"

/** Called by the client every 30s while the tab is visible; keeps the session unlocked while in use. */
export async function POST() {
  const a = await getAuthState()
  if (!a) return Response.json({ state: "signed-out" })
  // Only unlocked sessions are extended; locked ones stay locked.
  if (a.state === "unlocked") await touch(a)
  return Response.json({ state: a.state })
}
