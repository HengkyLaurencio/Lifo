"use client"

import dynamic from "next/dynamic"

// client-only: the editor's first render reads the local draft from localStorage
export const NoteEditor = dynamic(() => import("./note-editor").then((m) => m.NoteEditor), {
  ssr: false,
  loading: () => <p className="text-[13px] text-ink-muted">Loading note…</p>,
})
