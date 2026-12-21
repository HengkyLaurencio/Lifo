import { PencilIcon } from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"
import { Markdown } from "@/components/markdown"
import { Button } from "@/components/ui/button"
import { MAX_BODY, toggleTask } from "@/lib/notes"
import { applyQueue, type ShownNote } from "../queue"
import { MAX_NOTES, noteIdsOf, type WidgetOf, withoutPhotos } from "../settings"
import { editWidget, get, useStore } from "../store"
import { listNotes, saveNote, sync, useStatus } from "../sync"
import { WIDTH } from "./todo"

const quiet = "hover:bg-white/10"

export function Note({ w }: { w: WidgetOf<"note"> }) {
  const { code, snapshot, queue } = useStore()
  const status = useStatus()
  const [editing, setEditing] = useState(false)
  if (!code) return <p className="text-sm">Connect Lifo in settings to see a note.</p>
  if (!snapshot) return <p className="text-sm">Loading your note…</p>
  const note = applyQueue(snapshot, queue).notes.find((n) => n.id === w.noteId)
  if (!note && w.noteId && status === "busy") return <p className="text-sm">Loading your note…</p>
  if (!note) return <Choose w={w} onNew={() => setEditing(true)} />
  return editing ? <Editor w={w} note={note} onClose={() => setEditing(false)} /> : <Reader w={w} note={note} onEdit={() => setEditing(true)} />
}

const save = (note: ShownNote, change: { title?: string; body?: string }) => saveNote({ id: note.id, base: note.updatedAt, title: note.title ?? "", body: note.body, ...change })

function Reader({ w, note, onEdit }: { w: WidgetOf<"note">; note: ShownNote; onEdit: () => void }) {
  const href = `${__LIFO_URL__}/notes/${note.id}`
  // a click on the text edits too; the pencil does the same for the keyboard
  const clickText = (e: React.MouseEvent) => {
    if (!(e.target as HTMLElement).closest("a, li:has(> input)") && !getSelection()?.toString()) onEdit()
  }
  return (
    <section aria-label={note.title || "Note"} className={`w-full text-left ${WIDTH[w.size]}`}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="min-w-0 truncate font-semibold">
          <a href={href} className="leading-[44px] hover:underline">
            {note.title || "Note"}
          </a>
        </h2>
        <Button variant="ghost" size="icon" className={quiet} aria-label="Edit note" title="Edit note" onClick={onEdit}>
          <PencilIcon />
        </Button>
      </div>
      <div className="max-h-[max(24vh,13.75rem)] cursor-text overflow-y-auto" onClick={clickText}>
        {note.body.trim() ? (
          <Markdown source={withoutPhotos(note.body, href)} onToggle={(line) => save(note, { body: toggleTask(note.body, line) })} />
        ) : (
          <p className="py-2 text-[15px]">Empty note. Click to write.</p>
        )}
      </div>
    </section>
  )
}

/**
 * The text lives in the queue, not here: an edit made elsewhere shows up as soon as nothing waits to be sent,
 * so typing never continues from an old version.
 */
function Editor({ w, note, onClose }: { w: WidgetOf<"note">; note: ShownNote; onClose: () => void }) {
  return (
    <section aria-label="Edit note" className={`w-full text-left ${WIDTH[w.size]}`} onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <div className="flex items-center gap-3">
        <input
          value={note.title ?? ""}
          onChange={(e) => save(note, { title: e.target.value })}
          maxLength={500}
          aria-label="Note title"
          placeholder="Title"
          className="h-11 min-w-0 flex-1 border-b border-ink bg-transparent font-semibold text-ink placeholder:text-ink placeholder:opacity-80"
        />
        <Button size="sm" className={`border-ink ${quiet}`} onClick={onClose}>
          Done
        </Button>
      </div>
      <textarea
        autoFocus
        value={note.body}
        onChange={(e) => save(note, { body: e.target.value })}
        maxLength={MAX_BODY}
        aria-label="Note text"
        placeholder="Write…"
        className="mt-2 h-[max(23vh,13rem)] w-full resize-none bg-transparent text-[15px] leading-6 text-ink placeholder:text-ink placeholder:opacity-80"
      />
    </section>
  )
}

function Choose({ w, onNew }: { w: WidgetOf<"note">; onNew: () => void }) {
  const [notes, setNotes] = useState<{ id: string; title: string }[]>()
  const pick = (noteId: string) => {
    if (!w.noteId && noteIdsOf(get().settings, true).length >= MAX_NOTES) {
      toast.error(`At most ${MAX_NOTES} notes fit on the page`)
      return false
    }
    void editWidget(w.id, { noteId })
    return true
  }
  const open = async () => {
    const list = await listNotes()
    if (list) setNotes(list)
    else toast.error("Lifo can't be reached")
  }
  const create = () => {
    const id = crypto.randomUUID()
    if (!pick(id)) return
    saveNote({ id, base: null, title: "", body: "" }) // shown from the queue; it reaches Lifo with its first text
    onNew()
  }
  return (
    <section aria-label="Note" className={`w-full text-left ${WIDTH[w.size]}`}>
      {w.noteId && <p className="pb-2 text-sm">This note is no longer in Lifo.</p>}
      {notes ? (
        <select
          autoFocus
          aria-label="Choose a note"
          defaultValue=""
          onChange={(e) => {
            if (pick(e.target.value)) void sync(true)
          }}
          className="h-11 w-full rounded-sm border border-ink bg-transparent px-3 text-[15px] text-ink [&>option]:bg-action [&>option]:text-on-action"
        >
          <option value="" disabled>
            {notes.length ? "Choose a note" : "No notes yet"}
          </option>
          {notes.map((n) => (
            <option key={n.id} value={n.id}>
              {n.title}
            </option>
          ))}
        </select>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button className={`border-ink ${quiet}`} onClick={() => void open()}>
            Choose a note
          </Button>
          <Button className={`border-ink ${quiet}`} onClick={create}>
            New note
          </Button>
        </div>
      )}
    </section>
  )
}
