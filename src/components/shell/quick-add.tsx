"use client"

import { ArrowRightIcon, CalendarPlusIcon, CheckSquareIcon, NotebookPenIcon, PlusIcon, ReceiptIcon, SparklesIcon } from "lucide-react"
import { useRouter } from "next/navigation"
import { useEffect, useRef, useState, useTransition } from "react"
import { toast } from "sonner"
import { EventSheet } from "@/app/(app)/agenda/agenda-client"
import { TransactionSheet } from "@/app/(app)/finance/finance-client"
import { type ComposerOptions, TaskComposer } from "@/app/(app)/todo/task-composer"
import { aiParse } from "@/app/(app)/assistant/actions"
import { AssistantChat } from "@/components/assistant-chat"
import { grabber, sheetTitle } from "@/components/form"
import { Segmented } from "@/components/segmented"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "@/components/ui/sheet"
import { addDays } from "@/lib/dates"
import { NOTE_DRAFT } from "@/lib/offline"
import { detectKind, type Kind } from "@/lib/universal-input"
import { cn } from "@/lib/utils"
import { quickAddData, trackCapture } from "./quick-add-actions"

// TY-09: Add task, Log transaction, Add event, Write note.
const ACTIONS = [
  { id: "task", label: "Add task", icon: CheckSquareIcon, tone: "brand" },
  { id: "transaction", label: "Log transaction", icon: ReceiptIcon, tone: "peach" },
  { id: "event", label: "Add event", icon: CalendarPlusIcon, tone: "brand" },
  { id: "note", label: "Write note", icon: NotebookPenIcon, tone: "peach" },
] as const
const KINDS: [Kind, string][] = [
  ["task", "Task"],
  ["transaction", "Money"],
  ["event", "Event"],
  ["note", "Note"],
]
const PAGES = { event: "/agenda?new=1", transaction: "/finance?new=1" }
/** Other parts of the app (shortcuts, PWA shortcuts) open a form with `window.dispatchEvent(new CustomEvent(ADD_EVENT, { detail: "task" }))`; detail "ai" opens Ask AI. */
export const ADD_EVENT = "lifo:add"

type Data = Awaited<ReturnType<typeof quickAddData>>
const localDate = () => new Date().toLocaleDateString("en-CA")

/**
 * "Add" FAB: orange in the bottom nav (mobile), teal in the bottom-right corner (desktop).
 * The sheet starts with one "Type anything…" field (CX-06) that opens the right form already filled in;
 * every form opens over the current page; on desktop the sheets show as centered modals.
 */
export function QuickAdd({ variant }: { variant: "nav" | "corner" }) {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState("")
  const [picked, setPicked] = useState<Kind | null>(null)
  const [task, setTask] = useState<{ options: ComposerOptions; text: string } | null>(null)
  const [data, setData] = useState<Data | null>(null)
  const [sheet, setSheet] = useState<"event" | "transaction" | null>(null)
  const [prefill, setPrefill] = useState<ReturnType<typeof detectKind> | null>(null)
  const [asking, setAsking] = useState<string | null>(null)
  const [pending, start] = useTransition()
  const router = useRouter()
  // AC-24: time from the + tap to the save
  const opened = useRef(0)
  const saved = (kind: Kind) => {
    if (opened.current) void trackCapture(kind, Date.now() - opened.current).catch(() => {})
    opened.current = Date.now() // "Save & add another" starts the next one
  }

  const detected = text.trim() ? detectKind(text, data?.today ?? localDate()) : null
  const kind = picked ?? detected?.kind ?? "task"

  const close = () => {
    setOpen(false)
    setTask(null)
    setAsking(null)
    setText("")
    setPicked(null)
  }

  /** Open one form; `from` = the universal input's text, already split up. */
  const openForm = (id: Kind, from: ReturnType<typeof detectKind> | null) => {
    if (id === "note") {
      // NT-13: the full editor, starting from the typed text (the editor restores the new-note draft)
      if (from?.rest) localStorage.setItem(`${NOTE_DRAFT}new`, JSON.stringify({ title: "", body: from.rest, at: Date.now() }))
      // shortcut: a note counts when its editor opens, not when it is saved; track in the editor if the metric needs it
      saved("note")
      close()
      return router.push("/notes/new")
    }
    start(async () => {
      let d: Data
      try {
        d = await quickAddData()
      } catch {
        // offline: tasks still work (Inbox); the event and transaction forms live on their cached pages
        if (id === "task") return setTask({ options: { lists: [], labels: [], today: localDate() }, text: from ? text : "" })
        close()
        return router.push(PAGES[id])
      }
      setData(d)
      if (id === "task") return setTask({ options: d.task, text: from ? text : "" })
      if (id === "transaction" && !d.options.wallets.length) {
        close()
        toast("Add an account first")
        return router.push("/finance")
      }
      close()
      setPrefill(from)
      setSheet(id)
    })
  }

  useEffect(() => {
    const onAdd = (e: Event) => {
      // two FABs exist (bottom nav on mobile, corner on desktop): only the visible one answers
      if (window.matchMedia("(min-width: 768px)").matches !== (variant === "corner")) return
      const id = (e as CustomEvent<Kind | "ai">).detail
      setOpen(true)
      opened.current = Date.now()
      if (id === "ai") setAsking("")
      else openForm(id, null)
    }
    window.addEventListener(ADD_EVENT, onAdd)
    return () => window.removeEventListener(ADD_EVENT, onAdd)
  })

  const event = data && {
    ...data.event,
    ...(sheet === "event" && prefill?.kind === "event"
      ? {
          title: prefill.rest,
          ...(prefill.date && prefill.time
            ? {
                startDate: prefill.date,
                startTime: prefill.time,
                endDate: prefill.time >= "23:00" ? addDays(prefill.date, 1) : prefill.date,
                endTime: `${String((Number(prefill.time.slice(0, 2)) + 1) % 24).padStart(2, "0")}${prefill.time.slice(2)}`,
              }
            : {}),
        }
      : {}),
  }

  return (
    <>
      <Sheet open={open} onOpenChange={(o) => (o ? (setOpen(true), (opened.current = Date.now())) : close())}>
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
          {grabber}
          <SheetTitle className={sheetTitle}>{task ? "Add task" : asking !== null ? "Ask AI" : "Add"}</SheetTitle>
          <SheetDescription className="sr-only">Type anything, or choose what to add</SheetDescription>
          {asking !== null ? (
            <AssistantChat initial={asking} compact />
          ) : task ? (
            <TaskComposer
              options={task.options}
              initialText={task.text}
              listId={null}
              defaultDay="today"
              autoFocus
              onAdded={(queued) => {
                if (!queued) toast.success("Task added")
                saved("task")
              }}
            />
          ) : (
            <>
              <form
                className="flex flex-col gap-2"
                onSubmit={(e) => {
                  e.preventDefault()
                  if (!text.trim()) return
                  if (picked) return openForm(kind, detected && { ...detected, kind })
                  // AI-08: with the Assistant on, Gemini reads the line; otherwise (or on any failure) the rules do
                  start(async () => {
                    const ai = await aiParse(text).catch(() => null)
                    if (!ai) return openForm(kind, detected && { ...detected, kind })
                    openForm(ai.kind, { kind: ai.kind, rest: ai.title || text, amount: ai.amount, date: ai.date, time: ai.time })
                  })
                }}
              >
                <div className="flex gap-2">
                  <Input
                    aria-label="Type anything"
                    placeholder="Type anything… e.g. 25k lunch, meeting friday 2pm"
                    value={text}
                    maxLength={600}
                    autoFocus
                    onChange={(e) => {
                      setText(e.target.value)
                      setPicked(null)
                    }}
                  />
                  <Button type="submit" variant="primary" size="icon" aria-label="Continue" disabled={pending || !text.trim()}>
                    <ArrowRightIcon />
                  </Button>
                </div>
                {detected && <Segmented label="Add as" value={kind} onChange={setPicked} options={KINDS} full />}
              </form>
              <Button type="button" variant="soft" disabled={pending} onClick={() => setAsking(text)}>
                <SparklesIcon /> Ask AI
              </Button>
              <div className="grid grid-cols-2 gap-2">
                {ACTIONS.map(({ id, label, icon: Icon, tone }) => (
                  <button
                    key={id}
                    type="button"
                    disabled={pending}
                    onClick={() => openForm(id, null)}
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
            </>
          )}
        </SheetContent>
      </Sheet>
      {data && event && (
        <>
          <EventSheet
            key={`event-${sheet === "event"}`}
            open={sheet === "event"}
            onOpenChange={(o) => !o && setSheet(null)}
            initial={event}
            calendars={data.calendars}
            onSaved={() => saved("event")}
          />
          <TransactionSheet
            key={`tx-${sheet === "transaction"}`}
            open={sheet === "transaction"}
            onOpenChange={(o) => !o && setSheet(null)}
            options={data.options}
            today={data.today}
            onSaved={() => saved("transaction")}
            prefill={prefill?.kind === "transaction" ? { amount: prefill.amount, note: prefill.rest } : undefined}
          />
        </>
      )}
    </>
  )
}
