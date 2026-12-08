import { authorized, runSend } from "@/lib/jobs"

/** Every minute (cron-job.org). */
async function handler(req: Request) {
  if (!authorized(req)) return new Response("Unauthorized", { status: 401 })
  return Response.json(await runSend())
}

export { handler as GET, handler as POST }
