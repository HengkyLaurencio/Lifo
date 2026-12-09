import type { Metadata } from "next"
import { requireUnlocked } from "@/lib/session"
import { NoteEditor } from "../editor-loader"

// Every page reads the signed-in user's data on each request, so navigations wait on the server by design.
export const instant = false

export const metadata: Metadata = { title: "New note · Lifo" }

/** NT-01: the note is created on its first non-empty autosave. */
export default async function NewNotePage() {
  await requireUnlocked()
  return <NoteEditor id={null} title="" body="" pinned={false} savedAt={0} />
}
