"use client"

import { ArrowLeftIcon, BoldIcon, ItalicIcon, LinkIcon, ListIcon, ListOrderedIcon, PinIcon, Trash2Icon } from "lucide-react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useEffect, useRef, useState, useTransition } from "react"
import { toast } from "sonner"
import { Markdown } from "@/components/markdown"
import { Segmented } from "@/components/segmented"
import { Button, buttonVariants } from "@/components/ui/button"
import { MAX_BODY, prefixLines, wrapSelection } from "@/lib/notes"
import { NOTE_DRAFT, openDrafts } from "@/lib/offline"
import { cn } from "@/lib/utils"
import { saveNote, setNoteDeleted, setNotePinned } from "./actions"

type Content = { title: string; body: string }
type Draft = Content & { at: number }
type Status = "saved" | "saving" | "local" | "error"

const draftKey = (id: string | null) => `${NOTE_DRAFT}${id ?? "new"}`
function readDraft(id: string | null): Draft | null {
  try {
    return JSON.parse(localStorage.getItem(draftKey(id)) ?? "null")
  } catch {
    return null
  }
}

const STATUS: Record<Status, string> = {
  saved: "Saved",
  saving: "Saving…",
  local: "Offline · kept on this device",
  error: "Not saved",
}

/**
 * NT-01: autosaves 1 s after typing stops. Every keystroke is first written to localStorage,
 * so a crash or a closed tab loses nothing; the draft is cleared once the server has it.
 * Rendered on the client only (see editor-loader), so the draft can seed the first render.
 */
export function NoteEditor({
  id: initialId,
  title,
  body,
  pinned: initialPinned,
  savedAt,
}: {
  id: string | null
  title: string
  body: string
  pinned: boolean
  savedAt: number
}) {
  const router = useRouter()
  const [f, setF] = useState<Content>(() => {
    const d = readDraft(initialId)
    // a draft newer than the server copy was never saved
    return d && d.at > savedAt ? { title: d.title, body: d.body } : { title, body }
  })
  const [status, setStatus] = useState<Status>("saved")
  const [error, setError] = useState<string>()
  const [mode, setMode] = useState<"write" | "preview">("write")
  const [pinned, setPinned] = useState(initialPinned)
  const [busy, start] = useTransition()
  const idRef = useRef(initialId)
  const [hasId, setHasId] = useState(!!initialId)
  const latest = useRef(f)
  const saved = useRef(JSON.stringify({ title, body }))
  const queue = useRef(Promise.resolve())
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const area = useRef<HTMLTextAreaElement>(null)

  // saves run one after another, so a new note is created once
  const flush = () => {
    clearTimeout(timer.current)
    queue.current = queue.current.then(async () => {
      const content = latest.current
      const snapshot = JSON.stringify(content)
      if (snapshot === saved.current) return setStatus("saved")
      setStatus("saving")
      try {
        const r = await saveNote(idRef.current, content)
        if (!r.ok) {
          setError(r.error)
          return setStatus("error")
        }
        saved.current = snapshot
        if (r.id && !idRef.current) {
          localStorage.removeItem(draftKey(null))
          idRef.current = r.id
          openDrafts.add(draftKey(r.id))
          window.history.replaceState(null, "", `/notes/${r.id}`)
          setHasId(true)
        }
        if (JSON.stringify(latest.current) === snapshot) localStorage.removeItem(draftKey(idRef.current))
        setError(undefined)
        setStatus("saved")
      } catch {
        setStatus("local") // offline: the draft stays in localStorage and is saved on the next change or visit
      }
    })
    return queue.current
  }

  const change = (next: Content) => {
    setF(next)
    latest.current = next
    localStorage.setItem(draftKey(idRef.current), JSON.stringify({ ...next, at: Date.now() }))
    clearTimeout(timer.current)
    timer.current = setTimeout(flush, 1000)
  }

  useEffect(() => {
    // a restored draft is saved right away; leaving the page or the app saves what is pending
    if (JSON.stringify(latest.current) !== saved.current) void flush()
    else localStorage.removeItem(draftKey(idRef.current)) // an older draft the server already has
    const keys = [draftKey(idRef.current)]
    openDrafts.add(keys[0])
    const hide = () => document.visibilityState === "hidden" && void flush()
    const online = () => void flush()
    document.addEventListener("visibilitychange", hide)
    window.addEventListener("online", online)
    return () => {
      document.removeEventListener("visibilitychange", hide)
      window.removeEventListener("online", online)
      void flush().finally(() => [...keys, draftKey(idRef.current)].forEach((k) => openDrafts.delete(k)))
    }
  }, [])

  const edit = (fn: (text: string, s: number, e: number) => { text: string; start: number; end: number }) => {
    const el = area.current
    if (!el) return
    const r = fn(f.body, el.selectionStart, el.selectionEnd)
    change({ ...f, body: r.text })
    requestAnimationFrame(() => {
      el.focus()
      el.setSelectionRange(r.start, r.end)
    })
  }
  const link = (text: string, s: number, e: number) => {
    const label = text.slice(s, e) || "link"
    const md = `[${label}](https://)`
    const urlAt = s + label.length + 3
    return { text: text.slice(0, s) + md + text.slice(e), start: urlAt, end: urlAt + 8 }
  }

  const remove = () =>
    start(async () => {
      await flush()
      const id = idRef.current
      if (!id) return router.push("/notes")
      const r = await setNoteDeleted(id, true)
      if (!r.ok) return void toast.error(r.error)
      localStorage.removeItem(draftKey(id))
      router.push("/notes")
      toast("Note moved to Trash", { duration: 5000, action: { label: "Undo", onClick: () => void setNoteDeleted(id, false) } })
    })

  const tool = "size-10"
  return (
    <article className="mx-auto flex w-full max-w-3xl flex-col gap-4">
      <div className="flex items-center gap-2">
        <Link href="/notes" className={buttonVariants({ variant: "ghost", size: "icon" })} aria-label="Back to notes">
          <ArrowLeftIcon />
        </Link>
        <p role="status" className={cn("flex-1 text-[13px] font-medium text-ink-muted", status === "error" && "text-negative")}>
          {error ?? STATUS[status]}
        </p>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Pin note"
          aria-pressed={pinned}
          disabled={busy || !hasId}
          className="aria-pressed:bg-brand-soft aria-pressed:text-brand-ink"
          onClick={() =>
            start(async () => {
              setPinned(!pinned)
              const r = await setNotePinned(idRef.current!, !pinned)
              if (!r.ok) setPinned(pinned)
            })
          }
        >
          <PinIcon />
        </Button>
        <Button variant="ghost" size="icon" aria-label="Delete note" disabled={busy} onClick={remove}>
          <Trash2Icon />
        </Button>
      </div>
      <section className="flex flex-col gap-3 rounded-lg bg-surface p-5 shadow-card">
        <input
          aria-label="Title"
          placeholder="Title"
          value={f.title}
          maxLength={500}
          onChange={(e) => change({ ...f, title: e.target.value })}
          className="bg-transparent font-display text-[24px] leading-8 font-bold tracking-[-0.02em] outline-none placeholder:text-ink-muted"
        />
        <div className="flex flex-wrap items-center justify-between gap-2 border-y border-line py-2">
          <div role="toolbar" aria-label="Formatting" className={cn("flex gap-1", mode === "preview" && "invisible")}>
            <Button variant="ghost" size="icon" className={tool} aria-label="Bold" onClick={() => edit((t, s, e) => wrapSelection(t, s, e, "**"))}>
              <BoldIcon />
            </Button>
            <Button variant="ghost" size="icon" className={tool} aria-label="Italic" onClick={() => edit((t, s, e) => wrapSelection(t, s, e, "_"))}>
              <ItalicIcon />
            </Button>
            <Button variant="ghost" size="icon" className={tool} aria-label="Bulleted list" onClick={() => edit((t, s, e) => prefixLines(t, s, e, "ul"))}>
              <ListIcon />
            </Button>
            <Button variant="ghost" size="icon" className={tool} aria-label="Numbered list" onClick={() => edit((t, s, e) => prefixLines(t, s, e, "ol"))}>
              <ListOrderedIcon />
            </Button>
            <Button variant="ghost" size="icon" className={tool} aria-label="Link" onClick={() => edit(link)}>
              <LinkIcon />
            </Button>
          </div>
          <Segmented
            label="Mode"
            value={mode}
            onChange={setMode}
            options={[
              ["write", "Write"],
              ["preview", "Preview"],
            ]}
          />
        </div>
        {mode === "write" ? (
          <textarea
            ref={area}
            aria-label="Note"
            placeholder="Start writing…"
            autoFocus={!initialId}
            value={f.body}
            maxLength={MAX_BODY}
            onChange={(e) => change({ ...f, body: e.target.value })}
            className="field-sizing-content min-h-[50dvh] w-full resize-none bg-transparent text-[15px] leading-6 outline-none placeholder:text-ink-muted"
          />
        ) : (
          <div className="min-h-[50dvh]">
            {f.body.trim() ? <Markdown source={f.body} /> : <p className="text-ink-muted">Nothing to preview yet.</p>}
          </div>
        )}
      </section>
    </article>
  )
}
