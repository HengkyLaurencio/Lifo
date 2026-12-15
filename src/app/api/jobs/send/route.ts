import { authorized, runSend } from "@/lib/jobs"
import { gateSkips, saveCheck } from "@/lib/send-gate"

/** Every minute (cron-job.org). Skips the database while nothing is due, so Neon can scale to zero. */
async function handler(req: Request) {
  if (!authorized(req)) {
    console.error("jobs/send: unauthorized (check CRON_SECRET)")
    return new Response("Unauthorized", { status: 401 })
  }
  if (await gateSkips(Date.now())) return Response.json({ skipped: true })
  // taken before reading the database: activity that commits during the run triggers the next one
  const started = Date.now()
  const r = await runSend()
  await saveCheck(started, r.nextDue)
  return Response.json(r)
}

export { handler as GET, handler as POST }
