import { authorized, runBills } from "@/lib/jobs"
import { markActive } from "@/lib/send-gate"

/** Daily 00:05 WIB (Vercel Cron, see vercel.json). Idempotent, so extra runs are harmless. */
async function handler(req: Request) {
  if (!authorized(req)) return new Response("Unauthorized", { status: 401 })
  const r = await runBills()
  await markActive() // it queues card, debt and recurring event reminders: the send job must look again
  return Response.json(r)
}

export { handler as GET, handler as POST }
