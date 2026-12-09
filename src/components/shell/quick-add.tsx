"use client"

import { CalendarPlusIcon, CheckSquareIcon, NotebookPenIcon, PlusIcon, ReceiptIcon } from "lucide-react"
import { useRouter } from "next/navigation"
import { useState, useTransition } from "react"
import { toast } from "sonner"
import { EventSheet } from "@/app/(app)/agenda/agenda-client"
import { TransactionSheet } from "@/app/(app)/finance/finance-client"
import { saveNote } from "@/app/(app)/notes/actions"
import { QuickAddTask } from "@/app/(app)/todo/todo-client"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "@/components/ui/sheet"
import { isNetworkError, NOTE_DRAFT } from "@/lib/offline"
import { cn } from "@/lib/utils"
import { quickAddData } from "./quick-add-actions"

// TY-09: Add task, Log transaction, Add event, Write note.
const ACTIONS = [
  { id: "task", label: "Add task", icon: CheckSquareIcon, tone: "brand" },
  { id: "transaction", label: "Log transaction", icon: ReceiptIcon, tone: "peach" },
  { id: "event", label: "Add event", icon: CalendarPlusIcon, tone: "brand" },
  { id: "note", label: "Write note", icon: NotebookPenIcon, tone: "peach" },
] as const
const PAGES = { event: "/agenda?new=1", transaction: "/finance?new=1" }

type Data = Awaited<ReturnType<typeof quickAddData>>

/**
 * "Add" FAB: orange in the bottom nav (mobile), teal in the bottom-right corner (desktop).
 * Every form opens over the current page; on desktop the sheets show as centered modals.
 */
export function QuickAdd({ variant }: { variant: "nav" | "corner" }) {
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState<"task" | "note" | null>(null)
  const [data, setData] = useState<Data | null>(null)
  const [sheet, setSheet] = useState<"event" | "transaction" | null>(null)
  const [pending, start] = useTransition()
  const router = useRouter()

  const close = () => (setOpen(false), setForm(null))
  // the event and transaction forms need the user's calendars and accounts, loaded when picked
  const openSheet = (id: "event" | "transaction") =>
    start(async () => {
      try {
        const d = await quickAddData()
        close()
        if (id === "transaction" && !d.options.wallets.length) {
          toast("Add an account first")
          return router.push("/finance")
        }
        setData(d)
        setSheet(id)
      } catch {
        // offline: the module page is cached with its form
        close()
        router.push(PAGES[id])
      }
    })

  return (
    <>
      <Sheet open={open} onOpenChange={(o) => (o ? setOpen(true) : close())}>
        <SheetTrigger
          aria-label="Add"
          className={cn(
            "grid place-items-center rounded-full transition-colors duration-150",
            variant === "nav"
              ? "size-[52px] bg-orange text-on-orange"
              : "fixed right-6 bottom-6 z-40 hidden size-14 bg-action text-on-action shadow-fab hover:bg-action-hover md:grid",
          )}
        >
          <PlusIcon className="size-6" strokeWidth={2} />
        </SheetTrigger>
        <SheetContent side="bottom" className="mx-auto max-w-lg gap-4 px-5 pt-3">
          <span aria-hidden="true" className="mx-auto h-1 w-10 rounded-full bg-line-strong" />
          <SheetTitle className="text-xl leading-7 font-bold text-ink">
            {form === "task" ? "Add task" : form === "note" ? "Write note" : "Add"}
          </SheetTitle>
          <SheetDescription className="sr-only">Choose what to add</SheetDescription>
          {form === "task" ? (
            <QuickAddTask
              listId={null}
              defaultDay="today"
              autoFocus
              onAdded={(queued) => {
                close()
                if (!queued) toast.success("Task added")
              }}
            />
          ) : form === "note" ? (
            <QuickNote onSaved={close} />
          ) : (
            <div className="grid grid-cols-2 gap-2">
              {ACTIONS.map(({ id, label, icon: Icon, tone }) => (
                <button
                  key={id}
                  type="button"
                  disabled={pending}
                  onClick={() => (id === "task" || id === "note" ? setForm(id) : openSheet(id))}
                  className={cn(
                    "flex h-[52px] items-center gap-2 rounded-md px-2 text-sm font-semibold disabled:opacity-45",
                    tone === "brand" ? "bg-brand-soft text-brand-ink" : "bg-peach-soft text-peach-ink",
                  )}
                >
                  <span className="grid size-[34px] flex-none place-items-center rounded-full bg-surface">
                    <Icon className="size-[18px]" strokeWidth={1.75} aria-hidden="true" />
                  </span>
                  {label}
                </button>
              ))}
            </div>
          )}
        </SheetContent>
      </Sheet>
      {data && (
        <>
          <EventSheet
            key={`event-${sheet === "event"}`}
            open={sheet === "event"}
            onOpenChange={(o) => !o && setSheet(null)}
            initial={data.event}
            calendars={data.calendars}
          />
          <TransactionSheet
            key={`tx-${sheet === "transaction"}`}
            open={sheet === "transaction"}
            onOpenChange={(o) => !o && setSheet(null)}
            options={data.options}
            today={data.today}
          />
        </>
      )}
    </>
  )
}

/** NT-01 from the FAB: title and text, saved without leaving the page; "Open" goes to the full editor. */
function QuickNote({ onSaved }: { onSaved: () => void }) {
  const [title, setTitle] = useState("")
  const [body, setBody] = useState("")
  const [pending, start] = useTransition()
  const router = useRouter()
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault()
        if (!title.trim() && !body.trim()) return
        start(async () => {
          try {
            const r = await saveNote(null, { title, body })
            if (!r.ok) return void toast.error(r.error)
            onSaved()
            router.refresh()
            toast.success("Note saved", { action: { label: "Open", onClick: () => router.push(`/notes/${r.id}`) } })
          } catch (err) {
            // offline: keep it as the new-note draft; OfflineSync saves it once back online
            const key = `${NOTE_DRAFT}new`
            if (!isNetworkError(err) || localStorage.getItem(key)) return void toast.error("Couldn't save the note")
            localStorage.setItem(key, JSON.stringify({ title, body, at: Date.now() }))
            onSaved()
            toast("Saved on this device. It syncs when you're back online.")
          }
        })
      }}
    >
      <Input aria-label="Title" placeholder="Title" value={title} onChange={(e) => setTitle(e.target.value)} autoFocus />
      <textarea
        aria-label="Note"
        placeholder="Start writing…"
        value={body}
        onChange={(e) => setBody(e.target.value)}
        rows={6}
        className="w-full rounded-sm border border-line-strong bg-surface px-4 py-2.5 text-[15px] text-ink placeholder:text-ink-muted focus:border-ring focus:outline-2 focus:outline-offset-1 focus:outline-ring"
      />
      <Button type="submit" variant="primary" className="self-end" disabled={pending || (!title.trim() && !body.trim())}>
        Save note
      </Button>
    </form>
  )
}
