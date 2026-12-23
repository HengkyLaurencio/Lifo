"use client"

import { ArrowLeftIcon, BoldIcon, CalendarDaysIcon, ImageIcon, ItalicIcon, LinkIcon, ListChecksIcon, ListIcon, ListOrderedIcon, PinIcon, Trash2Icon } from "lucide-react"
import Link from "next/link"
import { undoAction, useActionTransition } from "@/components/use-action-transition"
import { LinkedItems } from "@/components/linked-items"
import { useRouter } from "next/navigation"
import { useEffect, useRef, useState } from "react"
import { toast } from "sonner"
import { LabelField } from "@/components/label-field"
import { Markdown } from "@/components/markdown"
import { Segmented } from "@/components/segmented"
import { Button, buttonVariants } from "@/components/ui/button"
import { imageMarkdown, MAX_BODY, NOTE_TEMPLATES, type NoteTemplate, prefixLines, toggleTask, wrapSelection } from "@/lib/notes"
import { shrinkPhoto } from "@/lib/photo"
import { NOTE_COPIED, NOTE_DRAFT, type NoteDraft, openDrafts } from "@/lib/offline"
import { cn } from "@/lib/utils"
import { quickAddTask } from "../todo/actions"
import { addNoteImage, saveNote, setNoteDeleted, setNoteLabels, setNotePinned, setNoteTone } from "./actions"

type Content = { title: string; body: string }
type Tone = "none" | "brand" | "peach"
type Status = "saved" | "saving" | "local" | "error"

// a new note moves to /notes/{id} on its first save; a refresh then remounts the editor, which keeps the mode
let lastMode: { id: string | null; mode: "write" | "preview" } = { id: null, mode: "write" }

const draftKey = (id: string | null) => `${NOTE_DRAFT}${id ?? "new"}`
function readDraft(id: string | null): NoteDraft | null {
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
  labels: initialLabels = [],
  allLabels = [],
  tone: initialTone = "none",
  event = null,
}: {
  id: string | null
  title: string
  body: string
  pinned: boolean
  savedAt: number
  labels?: string[]
  allLabels?: string[]
  tone?: Tone
  /** NT-09: the event this note was written from */
  event?: { title: string; date: string; label: string } | null
}) {
  const router = useRouter()
  // a draft that is still here was never confirmed as saved; if the note changed elsewhere, saving it makes a copy
  const [draft] = useState(() => {
    const d = readDraft(initialId)
    return d && (d.base || d.at > savedAt) ? d : null
  })
  const [f, setF] = useState<Content>(() => (draft ? { title: draft.title, body: draft.body } : { title, body }))
  const [status, setStatus] = useState<Status>("saved")
  const [error, setError] = useState<string>()
  // CX-07: a saved note opens to read; a new note (or one with an unsaved draft) opens to write
  const [mode, setMode] = useState<"write" | "preview">(() =>
    lastMode.id && lastMode.id === initialId ? lastMode.mode : initialId && body.trim() && f.body === body ? "preview" : "write",
  )
  const [pinned, setPinned] = useState(initialPinned)
  const [labels, setLabels] = useState(initialLabels)
  const [tone, setTone] = useState<Tone>(initialTone)
  const [busy, start] = useActionTransition()
  const idRef = useRef(initialId)
  const [hasId, setHasId] = useState(!!initialId)
  const latest = useRef(f)
  const saved = useRef(JSON.stringify({ title, body }))
  const queue = useRef(Promise.resolve())
  // the version this edit started from, an id for a copy, and texts whose answer never arrived (syncOutcome)
  const version = useRef({ base: draft?.base ?? new Date(savedAt).toISOString(), copyId: draft?.copyId ?? crypto.randomUUID(), sent: draft?.sent ?? [] })
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const area = useRef<HTMLTextAreaElement>(null)
  const photoRef = useRef<HTMLInputElement>(null)

  const keepDraft = () => {
    const d: NoteDraft = { ...latest.current, at: Date.now(), ...(idRef.current ? version.current : {}) }
    localStorage.setItem(draftKey(idRef.current), JSON.stringify(d))
  }

  // saves run one after another, so a new note is created once
  const flush = () => {
    clearTimeout(timer.current)
    queue.current = queue.current.then(async () => {
      let content = latest.current
      const { base, copyId, sent } = version.current
      const snapshot = JSON.stringify(content)
      if (snapshot === saved.current) return setStatus("saved")
      setStatus("saving")
      try {
        const r = await saveNote(idRef.current, content, idRef.current ? { base, copyId, sent } : undefined)
        if (!r.ok) {
          setError(r.error)
          return setStatus("error")
        }
        if (r.copied) {
          // go on in the copy; the other device's text stays in the original
          const { title } = r.copied
          const typed = latest.current
          latest.current = { ...typed, title: typed.title === content.title ? title : typed.title }
          content = { ...content, title }
          setF(latest.current)
          setLabels([])
          setPinned(false)
          setTone("none")
          toast.info(NOTE_COPIED)
        }
        saved.current = JSON.stringify(content)
        version.current = { base: r.savedAt ?? base, copyId: crypto.randomUUID(), sent: [] }
        if (r.id && r.id !== idRef.current) {
          localStorage.removeItem(draftKey(idRef.current))
          idRef.current = r.id
          openDrafts.add(draftKey(r.id))
          window.history.replaceState(null, "", `/notes/${r.id}`)
          setHasId(true)
        }
        if (JSON.stringify(latest.current) === saved.current) localStorage.removeItem(draftKey(idRef.current))
        else keepDraft() // typed meanwhile: the draft now starts from the saved version
        setError(undefined)
        setStatus("saved")
      } catch {
        // it may have arrived: remember it, so the next try isn't taken for another device's edit
        version.current.sent = [...sent.filter((s) => s.body !== content.body || s.title !== content.title), content].slice(-3)
        if (idRef.current) keepDraft()
        setStatus("local") // offline: the draft stays in localStorage and is saved on the next change or visit
      }
    })
    return queue.current
  }

  const change = (next: Content) => {
    setF(next)
    latest.current = next
    version.current.copyId = crypto.randomUUID() // a copy always holds the latest text
    keepDraft()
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
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per open editor; flush reads refs only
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
      toast("Note moved to Trash", { duration: 5000, action: { label: "Undo", onClick: () => undoAction(() => setNoteDeleted(id, false)) } })
    })

  const tool = "size-11"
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
          readOnly={mode === "preview"}
          onChange={(e) => change({ ...f, title: e.target.value })}
          className="bg-transparent font-display text-[24px] leading-8 font-light tracking-[-0.02em] outline-none placeholder:text-ink-muted"
        />
        <div className="flex flex-wrap items-center justify-between gap-2 border-y border-line py-2">
          <div role="toolbar" aria-label="Formatting" className={cn("flex min-w-0 flex-wrap gap-1", mode === "preview" && "invisible")}>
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
            <Button variant="ghost" size="icon" className={tool} aria-label="Checklist" onClick={() => edit((t, s, e) => prefixLines(t, s, e, "task"))}>
              <ListChecksIcon />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className={tool}
              aria-label={hasId ? "Photo" : "Photo (type something first to save the note)"}
              disabled={!hasId || busy}
              onClick={() => photoRef.current?.click()}
            >
              <ImageIcon />
            </Button>
            <input
              ref={photoRef}
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => {
                const file = e.target.files?.[0]
                e.target.value = ""
                if (!file) return
                start(async () => {
                  try {
                    const r = await addNoteImage(idRef.current!, await shrinkPhoto(file))
                    if (!r.ok || !r.id) return void toast.error(r.ok ? "Couldn't add the photo" : r.error)
                    // the latest text: the user may have typed while the photo uploaded
                    const cur = latest.current
                    const el = area.current
                    const at = el ? el.selectionStart : cur.body.length
                    const head = cur.body.slice(0, at)
                    const md = `${head && !head.endsWith("\n") ? "\n" : ""}${imageMarkdown(r.id)}\n`
                    change({ ...cur, body: head + md + cur.body.slice(at) })
                    requestAnimationFrame(() => el?.setSelectionRange(at + md.length, at + md.length))
                  } catch {
                    toast.error("Couldn't read that photo")
                  }
                })
              }}
            />
            <Button variant="ghost" size="icon" className={tool} aria-label="Link" onClick={() => edit(link)}>
              <LinkIcon />
            </Button>
          </div>
          <Segmented
            label="Mode"
            value={mode}
            onChange={(m) => {
              setMode(m)
              lastMode = { id: idRef.current, mode: m }
            }}
            options={[
              ["preview", "Read"],
              ["write", "Edit"],
            ]}
          />
        </div>
        {mode === "write" && !hasId && !f.body && (
          <div role="group" aria-label="Start from a template" className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-ink-muted">Start from</span>
            {(Object.keys(NOTE_TEMPLATES) as NoteTemplate[]).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => {
                  change({ ...f, body: NOTE_TEMPLATES[t] })
                  area.current?.focus()
                }}
                className="tap relative h-8 rounded-full bg-sunken px-3 text-xs font-semibold text-ink-muted capitalize hover:text-ink"
              >
                {t}
              </button>
            ))}
          </div>
        )}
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
            {f.body.trim() ? (
              <Markdown
                source={f.body}
                onToggle={(line) => change({ ...f, body: toggleTask(f.body, line) })}
                onTodo={(text) =>
                  start(async () => {
                    const r = await quickAddTask(text, null, null)
                    if (r.ok) toast.success("Added to Todo")
                    else toast.error(r.error)
                  })
                }
              />
            ) : (
              <p className="text-ink-muted">Nothing to preview yet.</p>
            )}
          </div>
        )}
      </section>
      {initialId && mode === "preview" && (
        <section aria-label="Linked items" className="rounded-lg bg-surface p-5 shadow-card">
          <LinkedItems kind="note" id={initialId} />
        </section>
      )}
      {event && (
        <Link
          href={`/agenda?date=${event.date}`}
          className="flex min-h-11 items-center gap-2 self-start rounded-full bg-brand-soft px-4 text-sm font-semibold text-brand-ink"
        >
          <CalendarDaysIcon className="size-4" aria-hidden="true" /> {event.title} · {event.label}
        </Link>
      )}
      <section aria-label="Labels and color" className="flex flex-col gap-4 rounded-lg bg-surface p-5 shadow-card">
        {hasId ? (
          <>
            <LabelField
              value={labels}
              options={allLabels}
              onChange={(next) => {
                const before = labels
                setLabels(next)
                start(async () => {
                  const r = await setNoteLabels(idRef.current!, next)
                  if (!r.ok) {
                    setLabels(before)
                    toast.error(r.error)
                  }
                })
              }}
            />
            <div className="flex flex-col gap-1.5">
              <span className="text-[13px] leading-[18px] font-semibold">Card color</span>
              <Segmented
                label="Card color"
                value={tone}
                onChange={(next) => {
                  const before = tone
                  setTone(next)
                  start(async () => {
                    const r = await setNoteTone(idRef.current!, next)
                    if (!r.ok) setTone(before)
                  })
                }}
                options={[
                  ["none", "None"],
                  ["brand", "Teal"],
                  ["peach", "Peach"],
                ]}
              />
            </div>
          </>
        ) : (
          <p className="text-sm text-ink-muted">Labels and color can be set once the note is saved.</p>
        )}
      </section>
    </article>
  )
}
