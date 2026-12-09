import { eq } from "drizzle-orm"
import { withUser } from "@/db"
import { noteImages } from "@/db/schema"
import { getAuthState } from "@/lib/session"

/** NT-11: a photo inside a note, for its owner on an unlocked session only. */
export async function GET(_req: Request, ctx: RouteContext<"/api/note-images/[id]">) {
  const a = await getAuthState()
  if (!a || a.state !== "unlocked" || a.deletedAt) return new Response(null, { status: 401 })
  const { id } = await ctx.params
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response(null, { status: 404 })
  const [img] = await withUser(a.user.id, (tx) => tx.select({ data: noteImages.data }).from(noteImages).where(eq(noteImages.id, id)))
  const m = img?.data.match(/^data:(image\/(?:jpeg|png|webp));base64,(.+)$/)
  if (!m) return new Response(null, { status: 404 })
  return new Response(Buffer.from(m[2], "base64"), {
    headers: { "content-type": m[1], "cache-control": "private, no-store", "x-content-type-options": "nosniff" },
  })
}
