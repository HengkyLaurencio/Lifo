"use client"

import { ArrowRightIcon, CalendarPlusIcon, CheckSquareIcon, NotebookPenIcon, PlusIcon, ReceiptIcon, SparklesIcon } from "lucide-react"
import { useRouter } from "next/navigation"
import { useEffect, useRef, useState } from "react"
import { toast } from "sonner"
import { createEvent, deleteEvent } from "@/app/(app)/agenda/actions"
import { createTransaction, setTransactionDeleted } from "@/app/(app)/finance/actions"
import { createTask, quickAddTask, setTaskDeleted } from "@/app/(app)/todo/actions"
import { type ComposerOptions, TaskComposer } from "@/app/(app)/todo/task-composer"
import { undoAction, useActionTransition } from "@/components/use-action-transition"
import { grabber, sheetTitle } from "@/components/form"
import { Segmented } from "@/components/segmented"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { lastUsed } from "@/components/use-form-draft"
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "@/components/ui/sheet"
import type { AiParse } from "@/lib/ai/parse"
import { addDays, formatDue, formatTime } from "@/lib/dates"
import { formatIDR } from "@/lib/finance"
import { NOTE_DRAFT, OFFLINE_SAVED, orQueue } from "@/lib/offline"
import { type Detected, detectKind, type Kind, pickAccount, pickCategory, withAi } from "@/lib/universal-input"
import { cn } from "@/lib/utils"
import { AssistantChat, EventSheet, TransactionSheet } from "./lazy-forms"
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
/** A new event lasts an hour */
const endOf = (date: string, time: string) => ({
  endDate: time >= "23:00" ? addDays(date, 1) : date,
  endTime: `${String((Number(time.slice(0, 2)) + 1) % 24).padStart(2, "0")}${time.slice(2)}`,
})
/** "Fri 2:00 PM" */
const eventWhen = (date: string, time: string) =>
  `${new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "UTC" }).format(new Date(date + "T00:00:00Z"))} ${formatTime(time)}`
const dayWord = (date: string, today: string) => {
  const d = formatDue(date, null, today)
  return d === "Today" || d === "Tomorrow" ? d.toLowerCase() : d
}

/** The account and category a typed transaction goes to (CX-06). */
function txTarget(d: Detected, data: Data) {
  const wallets = data.options.wallets.map((w) => ({ ...w, type: data.walletTypes[w.id] ?? "other" }))
  return {
    wallet: pickAccount(wallets, d.income, lastUsed("wallet")),
    category: pickCategory(data.options.categories, d.category ?? "other", d.income),
  }
}

/** The preview card's two lines. */
function describe(d: Detected, data: Data | null, today: string): [string, string] {
  const line = (...parts: (string | null | undefined | false)[]) => parts.filter(Boolean).join(" · ")
  if (d.kind === "transaction") {
    const type = d.income ? "Income" : "Expense"
    if (!d.amount) return [type, line(d.rest, "No amount yet: opens the full form")]
    const t = data && txTarget(d, data)
    const category = t?.category?.name ?? (d.category && d.category[0].toUpperCase() + d.category.slice(1))
    return [line(type, formatIDR(d.amount)), line(d.rest, category, t?.wallet?.name, d.date ? formatDue(d.date, null, today) : "Today")]
  }
  if (d.kind === "event") return ["Event", line(d.title, d.date && d.time ? eventWhen(d.date, d.time) : "Pick a time in the form")]
  if (d.kind === "note") return ["Note", line(d.rest.slice(0, 80), "Opens the editor")]
  return ["Task", line(d.title, d.date && formatDue(d.date, d.time, today))]
}

/**
 * "Add": the orange + in the bottom nav (phones) and "+ Add" in the top nav (desktop).
 * The sheet starts with one "Type anything…" field (CX-06) that opens the right form already filled in;
 * every form opens over the current page; on desktop the sheets show as centered modals.
 */
export function QuickAdd({ variant }: { variant: "nav" | "bar" }) {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState("")
  const [picked, setPicked] = useState<Kind | null>(null)
  const [task, setTask] = useState<{ options: ComposerOptions; text: string } | null>(null)
  const [data, setData] = useState<Data | null>(null)
  const [sheet, setSheet] = useState<"event" | "transaction" | null>(null)
  const [prefill, setPrefill] = useState<ReturnType<typeof detectKind> | null>(null)
  const [asking, setAsking] = useState<string | null>(null)
  // AI-08: the Assistant's reading of one exact line; the rules' own reading shows until it arrives
  const [ai, setAi] = useState<{ text: string; parse: AiParse } | null>(null)
  const aiOff = useRef(false)
  const [pending, start] = useActionTransition()
  const router = useRouter()
  // AC-24: time from the + tap to the save
  const opened = useRef(0)
  const saved = (kind: Kind) => {
    if (opened.current) void trackCapture(kind, Date.now() - opened.current).catch(() => {})
    opened.current = Date.now() // "Save & add another" starts the next one
  }

  // the clock is read only once there is text: reading it while rendering an empty sheet blocks prerendering
  const typed = text.trim()
  const today = typed ? (data?.today ?? localDate()) : ""
  const detected = !typed ? null : ai?.text === typed ? withAi(typed, today, { ...ai.parse, kind: picked ?? ai.parse.kind }) : detectKind(text, today, picked ?? undefined)
  const kind = detected?.kind ?? "task"

  // the preview names the account and category, and a save needs them: load as the sheet opens
  useEffect(() => {
    if (open && !data) quickAddData().then(setData, () => {}) // offline: the preview stays generic, saving falls back to the forms
  }, [open, data])

  // AI-08: ask once typing pauses; an answer that is late, or for older text, is dropped
  useEffect(() => {
    if (!open || typed.length < 4 || typed.length > 500 || /^note:/i.test(typed) || aiOff.current || !navigator.onLine) return
    const ctl = new AbortController()
    const ask = setTimeout(async () => {
      try {
        const r = await fetch("/assistant/parse", { method: "POST", body: JSON.stringify({ text: typed }), signal: ctl.signal })
        if (r.status !== 200) return void (aiOff.current = true)
        const parse = (await r.json()) as AiParse | null
        if (parse) setAi({ text: typed, parse })
      } catch {
        // slow, offline or cancelled: the rules' reading stays
      }
    }, 700)
    const giveUp = setTimeout(() => ctl.abort(), 700 + 5000)
    return () => {
      clearTimeout(ask)
      clearTimeout(giveUp)
      ctl.abort()
    }
  }, [open, typed])

  const close = () => {
    setOpen(false)
    setTask(null)
    setAsking(null)
    setText("")
    setPicked(null)
    setAi(null)
    aiOff.current = false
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
      // two exist (bottom nav on phones, top nav on desktop): only the visible one answers
      if (window.matchMedia("(min-width: 768px)").matches !== (variant === "bar")) return
      const id = (e as CustomEvent<Kind | "ai">).detail
      setOpen(true)
      opened.current = Date.now()
      if (id === "ai") setAsking("")
      else openForm(id, null)
    }
    window.addEventListener(ADD_EVENT, onAdd)
    return () => window.removeEventListener(ADD_EVENT, onAdd)
  })

  /** CX-06: Enter saves the previewed item at once, with Undo; what still needs input opens its form. */
  const save = (d: Detected) => {
    // the forms start from the typed words: the transaction form takes no date, so one the Assistant found would be lost
    const line = detectKind(text, today, d.kind)
    if (d.kind === "note" || (d.kind === "transaction" && !d.amount) || (d.kind === "event" && !(d.date && d.time))) return openForm(d.kind, line)
    start(async () => {
      try {
        const dd = data ?? (await quickAddData())
        let done: { ok: boolean; error?: string; queued?: true; message: string; undo: () => Promise<unknown> }
        if (d.kind === "task") {
          let id = ""
          const input = { title: d.title.slice(0, 500), notes: null, dueDate: d.date, dueTime: d.time, priority: 0, listId: null, reminderMinutes: null, recurrenceRule: null, labels: [], subtasks: [] }
          const r = d.parsed
            ? await orQueue({ kind: "task-full", input }, (i) => createTask(input, (id = i)))
            : await orQueue({ kind: "task", text: d.rest, listId: null, day: "today" }, (i, at) => quickAddTask(d.rest, null, "today", { id: (id = i), at }))
          done = { ...r, message: `Task added for ${dayWord(d.date ?? dd.today, dd.today)}`, undo: () => setTaskDeleted(id, true) }
        } else if (d.kind === "transaction") {
          const { wallet, category } = txTarget(d, dd)
          if (!wallet || !category) return openForm("transaction", line)
          let id = ""
          const type = d.income ? ("income" as const) : ("expense" as const)
          const input = { type, amount: d.amount!, walletId: wallet.id, toWalletId: null, categoryId: category.id, occurredOn: d.date ?? dd.today, note: d.rest.slice(0, 500) }
          const r = await orQueue({ kind: "transaction", input }, (i) => createTransaction(input, (id = i)))
          done = { ...r, message: `${d.income ? "Income" : "Expense"} logged · ${formatIDR(d.amount!)}`, undo: () => setTransactionDeleted(id, true) }
        } else {
          const last = lastUsed("calendar")
          const calendarId = dd.calendars.find((c) => c.id === last)?.id ?? dd.event.calendarId
          const id = crypto.randomUUID()
          const send = () => createEvent({ ...dd.event, calendarId, title: d.title.slice(0, 500), startDate: d.date!, startTime: d.time!, ...endOf(d.date!, d.time!) }, id)
          const r = await send().catch(send) // events aren't queued; once more with the same id finds one whose answer got lost
          done = { ...r, message: `Event added · ${eventWhen(d.date!, d.time!)}`, undo: () => deleteEvent(id, "all", null) }
        }
        if (!done.ok) return void toast.error(done.error ?? "Something went wrong")
        if (done.queued) toast(OFFLINE_SAVED)
        else toast.success(done.message, { duration: 5000, action: { label: "Undo", onClick: () => undoAction(done.undo) } })
        saved(d.kind)
        close()
      } catch {
        openForm(d.kind, line) // offline: the forms queue the item or open their cached pages
      }
    })
  }

  const event = data && {
    ...data.event,
    ...(sheet === "event" && prefill?.kind === "event"
      ? { title: prefill.rest, ...(prefill.date && prefill.time ? { startDate: prefill.date, startTime: prefill.time, ...endOf(prefill.date, prefill.time) } : {}) }
      : {}),
  }
  const [head, sub] = detected ? describe(detected, data, today) : ["", ""]
  const Icon = ACTIONS.find((a) => a.id === kind)!.icon

  return (
    <>
      <Sheet open={open} onOpenChange={(o) => (o ? (setOpen(true), (opened.current = Date.now())) : close())}>
        <SheetTrigger
          aria-label="Add"
          className={cn(
            "flex items-center justify-center rounded-full press",
            variant === "nav"
              ? "size-[50px] bg-orange text-on-orange"
              : "h-11 gap-2 bg-action px-3 text-[15px] font-bold text-on-action hover:bg-action-hover lg:pr-5 lg:pl-4",
          )}
        >
          <PlusIcon className={variant === "nav" ? "size-6" : "size-[18px]"} strokeWidth={2} />
          {variant === "bar" && <span className="max-lg:hidden">Add</span>}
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
                  if (detected && !pending) save(detected)
                }}
              >
                <div className="flex gap-2">
                  <Input
                    aria-label="Type anything"
                    enterKeyHint="done"
                    placeholder="Type anything… e.g. 25k lunch, meeting friday 2pm"
                    value={text}
                    maxLength={600}
                    autoFocus
                    onChange={(e) => {
                      setText(e.target.value)
                      setPicked(null)
                    }}
                  />
                  <Button type="submit" variant="primary" size="icon" aria-label="Save" disabled={pending || !text.trim()}>
                    <ArrowRightIcon />
                  </Button>
                </div>
                {detected && (
                  <>
                    <div className="flex items-center gap-3 rounded-md bg-sunken p-3" aria-live="polite">
                      <span
                        className={cn(
                          "grid size-[34px] flex-none place-items-center rounded-full",
                          kind === "task" || kind === "event" ? "bg-brand-soft text-brand-ink" : "bg-peach-soft text-peach-ink",
                        )}
                      >
                        <Icon className="size-[18px]" strokeWidth={1.75} aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold">{head}</p>
                        <p className="truncate text-[13px] text-ink-muted">{sub}</p>
                      </div>
                    </div>
                    <Segmented label="Add as" value={kind} onChange={setPicked} options={KINDS} full />
                  </>
                )}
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
                      "press flex h-[52px] items-center gap-2 rounded-md px-2 text-sm font-semibold disabled:opacity-45",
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
            prefill={prefill?.kind === "transaction" ? { amount: prefill.amount, note: prefill.rest, type: prefill.income ? "income" : "expense" } : undefined}
          />
        </>
      )}
    </>
  )
}
