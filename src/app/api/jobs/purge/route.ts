import { authorized, runPurge } from "@/lib/jobs"

/** Daily 03:00 WIB (Vercel Cron, see vercel.json). */
async function handler(req: Request) {
  if (!authorized(req)) return new Response("Unauthorized", { status: 401 })
  return Response.json(await runPurge())
}

export { handler as GET, handler as POST }
