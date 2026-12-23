import { z } from "zod"
import { aiParse, PARSE_MAX } from "@/lib/ai/parse"
import { getAuthState } from "@/lib/session"

const input = z.object({ text: z.string().trim().min(1).max(PARSE_MAX) })

/**
 * AI-08. A route, not a server action: actions run one after another, so a slow answer would hold up Save.
 * 200 with the parse or null; 204 when there is no point in asking again now.
 */
export async function POST(req: Request) {
  const a = await getAuthState()
  if (!a || a.state !== "unlocked" || a.deletedAt) return new Response(null, { status: 401 })
  const v = input.safeParse(await req.json().catch(() => null))
  if (!v.success) return new Response(null, { status: 400 })
  const r = await aiParse(a.user.id, v.data.text)
  return r === "off" ? new Response(null, { status: 204 }) : Response.json(r, { headers: { "cache-control": "private, no-store" } })
}
