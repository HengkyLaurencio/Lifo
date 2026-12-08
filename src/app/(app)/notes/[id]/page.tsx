import { and, eq, isNull } from "drizzle-orm"
import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { withUser } from "@/db"
import { notes } from "@/db/schema"
import { requireUnlocked } from "@/lib/session"
import { NoteEditor } from "../editor-loader"

export const metadata: Metadata = { title: "Note · Lifo" }

export default async function NotePage({ params }: PageProps<"/notes/[id]">) {
  const { userId } = await requireUnlocked()
  const { id } = await params
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound()
  const [n] = await withUser(userId, (tx) =>
    tx
      .select()
      .from(notes)
      .where(and(eq(notes.id, id), isNull(notes.deletedAt))),
  )
  if (!n) notFound()
  return <NoteEditor key={n.id} id={n.id} title={n.title ?? ""} body={n.body} pinned={n.isPinned} savedAt={n.updatedAt.getTime()} />
}
