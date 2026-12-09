import { and, eq, isNull, sql } from "drizzle-orm"
import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { withUser } from "@/db"
import { events, labels, noteLabels, notes } from "@/db/schema"
import { formatDue, todayIn } from "@/lib/dates"
import { requireUnlocked } from "@/lib/session"
import { getSettings } from "@/lib/settings"
import { labelNames } from "@/lib/todo-db"
import { NoteEditor } from "../editor-loader"

// Every page reads the signed-in user's data on each request, so navigations wait on the server by design.
export const instant = false

export const metadata: Metadata = { title: "Note · Lifo" }

export default async function NotePage({ params }: PageProps<"/notes/[id]">) {
  const { userId } = await requireUnlocked()
  const { timezone } = await getSettings(userId)
  const { id } = await params
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound()
  const data = await withUser(userId, async (tx) => {
    const [n] = await tx
      .select({ note: notes, eventTitle: events.title, eventStart: events.startsAt })
      .from(notes)
      .leftJoin(events, eq(events.id, notes.eventId))
      .where(and(eq(notes.id, id), isNull(notes.deletedAt)))
    if (!n) return null
    const own = await tx
      .select({ name: labels.name })
      .from(noteLabels)
      .innerJoin(labels, eq(labels.id, noteLabels.labelId))
      .where(eq(noteLabels.noteId, id))
      .orderBy(sql`lower(${labels.name})`)
    return { ...n, labels: own.map((l) => l.name), allLabels: await labelNames(tx) }
  })
  if (!data) notFound()
  const { note: n } = data
  const eventDate = data.eventStart ? todayIn(timezone, data.eventStart) : null
  return (
    <NoteEditor
      key={n.id}
      id={n.id}
      title={n.title ?? ""}
      body={n.body}
      pinned={n.isPinned}
      savedAt={n.updatedAt.getTime()}
      labels={data.labels}
      allLabels={data.allLabels}
      tone={n.tone}
      event={
        data.eventTitle && eventDate
          ? { title: data.eventTitle, date: eventDate, label: formatDue(eventDate, null, todayIn(timezone)) }
          : null
      }
    />
  )
}
