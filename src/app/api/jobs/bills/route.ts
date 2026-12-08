import { authorized, runBills } from "@/lib/jobs"

/** Daily 00:05 WIB (Vercel Cron, see vercel.json). Idempotent, so extra runs are harmless. */
async function handler(req: Request) {
  if (!authorized(req)) return new Response("Unauthorized", { status: 401 })
  return Response.json(await runBills())
}

export { handler as GET, handler as POST }
