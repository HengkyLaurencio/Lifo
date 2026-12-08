import type { Metadata } from "next"
import { requireUnlocked } from "@/lib/session"
import { NoteEditor } from "../editor-loader"

export const metadata: Metadata = { title: "New note · Lifo" }

/** NT-01: the note is created on its first non-empty autosave. */
export default async function NewNotePage() {
  await requireUnlocked()
  return <NoteEditor id={null} title="" body="" pinned={false} savedAt={0} />
}
