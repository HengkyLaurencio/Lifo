"use client"

import { CameraIcon, CheckIcon, MicIcon, SendIcon, SparklesIcon, Undo2Icon, XIcon } from "lucide-react"
import Link from "next/link"
import { useEffect, useRef, useState } from "react"
import { toast } from "sonner"
import { askAssistant, confirmAiAction, type ProposalCard, undoAiAction } from "@/app/(app)/assistant/actions"
import { useActionTransition } from "@/components/use-action-transition"
import { Button, buttonVariants } from "@/components/ui/button"
import { shrinkPhoto } from "@/lib/photo"
import { CHAT_KEY } from "@/lib/offline"
import { cn } from "@/lib/utils"


/** `note`: what Confirm couldn't finish. */
type Card = ProposalCard & { state: "open" | "done" | "dismissed" | "undone"; note?: string }
type Msg = { role: "user" | "model"; text: string; photo?: boolean; cards?: Card[]; error?: string; settings?: boolean }

const SUGGESTIONS = ["What's due today?", "Lunch 25k with GoPay", "How much is left in my Food budget?", "Summarize my spending last week"]

type Recognition = { lang: string; interimResults: boolean; start(): void; stop(): void; onresult: ((e: { results: { 0: { transcript: string } }[] }) => void) | null; onend: (() => void) | null }
const speech = () =>
  typeof window === "undefined"
    ? null
    : ((window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition }).SpeechRecognition ??
      (window as unknown as { webkitSpeechRecognition?: new () => Recognition }).webkitSpeechRecognition ??
      null)

/** AI-01/04/05/07/10: chat with proposal cards (Confirm / Undo), voice input and a receipt photo. */
export function AssistantChat({ initial = "", compact = false }: { initial?: string; compact?: boolean }) {
  const [msgs, setMsgs] = useState<Msg[]>([])
  const [text, setText] = useState(initial)
  const [photo, setPhoto] = useState<string | null>(null)
  const [listening, setListening] = useState(false)
  const [mic, setMic] = useState(false)
  const [pending, start] = useActionTransition()
  const end = useRef<HTMLDivElement>(null)
  const rec = useRef<Recognition | null>(null)

  useEffect(() => {
    const saved = sessionStorage.getItem(CHAT_KEY)
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once from storage after mount
    if (saved) setMsgs(JSON.parse(saved) as Msg[])
    // text handed over from the command palette (kept out of the URL); also when the chat is already open
    const takeDraft = () => {
      const draft = sessionStorage.getItem("lifo:assistant-draft")
      if (draft) {
        setText(draft)
        sessionStorage.removeItem("lifo:assistant-draft")
      }
    }
    takeDraft()
    setMic(!!speech())
    window.addEventListener("lifo:assistant-open", takeDraft)
    return () => window.removeEventListener("lifo:assistant-open", takeDraft)
  }, [])
  useEffect(() => {
    if (msgs.length) sessionStorage.setItem(CHAT_KEY, JSON.stringify(msgs))
    end.current?.scrollIntoView({ block: "end" })
  }, [msgs])

  const send = (raw = text) => {
    const t = raw.trim()
    if ((!t && !photo) || pending) return
    const next: Msg[] = [...msgs, { role: "user", text: t || "Log this receipt", photo: !!photo }]
    setMsgs(next)
    setText("")
    const image = photo ?? undefined
    setPhoto(null)
    start(async () => {
      const history = next.filter((m) => !m.error).slice(-20).map((m) => ({ role: m.role, text: m.text }))
      const r = await askAssistant({ messages: history, image }).catch(() => null)
      if (!r) return setMsgs((m) => [...m, { role: "model", text: "", error: "You seem to be offline. The Assistant needs a connection." }])
      if (!r.ok) return setMsgs((m) => [...m, { role: "model", text: "", error: r.message, settings: r.error !== "limit" && r.error !== "other" }])
      setMsgs((m) => [...m, { role: "model", text: r.text, cards: r.proposals.map((p) => ({ ...p, state: "open" as const })) }])
    })
  }

  const setCard = (id: string, state: Card["state"], note?: string) =>
    setMsgs((all) => all.map((m) => (m.cards?.some((c) => c.id === id) ? { ...m, cards: m.cards.map((c) => (c.id === id ? { ...c, state, note } : c)) } : m)))
  const undo = (c: Card) =>
    start(async () => {
      const r = await undoAiAction(c.id)
      if (!r.ok) return void toast.error(r.error)
      setCard(c.id, "undone")
      toast("Undone")
    })
  const confirm = (c: Card) =>
    start(async () => {
      const r = await confirmAiAction(c.id)
      if (!r.ok) return void toast.error(r.error)
      setCard(c.id, "done", r.partial)
      if (r.partial) return void toast.error(r.partial, { duration: 10_000, action: { label: "Undo", onClick: () => undo(c) } })
      toast.success(c.summary, { duration: 5000, action: { label: "Undo", onClick: () => undo(c) } })
    })

  const listen = () => {
    const S = speech()
    if (!S) return
    if (listening) return rec.current?.stop()
    const r = new S()
    r.lang = navigator.language || "id-ID"
    r.interimResults = false
    r.onresult = (e) => setText((t) => (t ? `${t} ` : "") + e.results[0][0].transcript)
    r.onend = () => setListening(false)
    rec.current = r
    setListening(true)
    r.start()
  }

  return (
    <div className={cn("flex min-h-0 flex-1 flex-col gap-3", compact ? "max-h-[70dvh]" : "")}>
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto" aria-live="polite">
        {msgs.length === 0 && (
          <div className="flex flex-col items-center gap-3 px-4 py-6 text-center">
            <span className="grid size-14 place-items-center rounded-full bg-brand-soft text-brand-ink">
              <SparklesIcon className="size-[26px]" strokeWidth={1.75} aria-hidden="true" />
            </span>
            <p className="max-w-xs text-sm leading-5 text-ink-muted">Ask about your tasks, calendar and money, or tell me what to add. Nothing changes until you tap Confirm.</p>
            <div className="flex flex-wrap justify-center gap-2">
              {SUGGESTIONS.map((s) => (
                <button key={s} type="button" onClick={() => send(s)} className="press rounded-full bg-sunken px-3.5 py-2 text-sm font-semibold text-ink">
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
        {msgs.map((m, i) =>
          m.role === "user" ? (
            <p key={i} className="item-new max-w-[85%] self-end rounded-lg rounded-br-sm bg-action px-3.5 py-2 text-[15px] leading-[22px] whitespace-pre-wrap text-on-action">
              {m.photo && <CameraIcon className="mr-1.5 inline size-4" aria-label="With a photo" />}
              {m.text}
            </p>
          ) : (
            <div key={i} className="item-new flex max-w-[92%] flex-col gap-2 self-start">
              {m.error ? (
                <p role="alert" className="rounded-lg rounded-bl-sm bg-sunken px-3.5 py-2 text-[15px] leading-[22px] text-negative">
                  {m.error}{" "}
                  {m.settings && (
                    <Link href="/settings#assistant" className="font-semibold underline">
                      Open Settings
                    </Link>
                  )}
                </p>
              ) : (
                m.text && <p className="rounded-lg rounded-bl-sm bg-sunken px-3.5 py-2 text-[15px] leading-[22px] whitespace-pre-wrap">{m.text}</p>
              )}
              {m.cards?.map((c) => (
                <section key={c.id} aria-label={c.summary} className={cn("flex flex-col gap-2 rounded-lg border border-line bg-surface p-3.5 shadow-card", c.state !== "open" && c.state !== "done" && "opacity-60")}>
                  <h3 className="text-[15px] leading-[22px] font-bold">{c.summary}</h3>
                  {c.lines.length > 0 && (
                    <ul className="flex flex-col gap-0.5 text-[13px] leading-[18px] text-ink-muted">
                      {c.lines.map((l, j) => (
                        <li key={j}>{l}</li>
                      ))}
                    </ul>
                  )}
                  {c.note && <p className="text-[13px] leading-[18px] text-negative">{c.note}</p>}
                  <div className="flex items-center justify-end gap-2">
                    {c.state === "open" && (
                      <>
                        <Button size="sm" variant="ghost" disabled={pending} onClick={() => setCard(c.id, "dismissed")}>
                          <XIcon /> Dismiss
                        </Button>
                        <Button size="sm" variant="primary" disabled={pending} onClick={() => confirm(c)}>
                          <CheckIcon /> Confirm
                        </Button>
                      </>
                    )}
                    {c.state === "done" && (
                      <>
                        <span className="mr-auto text-[13px] font-semibold text-positive">{c.note ? "" : "Done"}</span>
                        <Button size="sm" variant="ghost" disabled={pending} onClick={() => undo(c)}>
                          <Undo2Icon /> Undo
                        </Button>
                      </>
                    )}
                    {c.state === "dismissed" && <span className="text-[13px] text-ink-muted">Dismissed</span>}
                    {c.state === "undone" && <span className="text-[13px] text-ink-muted">Undone</span>}
                  </div>
                </section>
              ))}
            </div>
          ),
        )}
        {pending && <p className="self-start text-sm text-ink-muted">Thinking…</p>}
        <div ref={end} />
      </div>
      {photo && (
        <div className="flex items-center gap-2 text-[13px] text-ink-muted">
          {/* eslint-disable-next-line @next/next/no-img-element -- a local data URL preview */}
          <img src={photo} alt="Attached photo" className="size-10 rounded-sm object-cover" />
          Photo attached
          <Button size="sm" variant="ghost" onClick={() => setPhoto(null)}>
            Remove
          </Button>
        </div>
      )}
      <form
        className="flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          send()
        }}
      >
        <label className={cn(buttonVariants({ variant: "ghost", size: "icon" }), "cursor-pointer")}>
          <CameraIcon aria-hidden="true" />
          <span className="sr-only">Attach a receipt photo</span>
          <input
            type="file"
            accept="image/*"
            capture="environment"
            className="sr-only"
            onChange={async (e) => {
              const f = e.target.files?.[0]
              e.target.value = ""
              if (!f) return
              try {
                setPhoto(await shrinkPhoto(f))
              } catch {
                toast.error("This photo can't be read. Try another one.")
              }
            }}
          />
        </label>
        {mic && (
          <Button type="button" variant={listening ? "soft" : "ghost"} size="icon" aria-label={listening ? "Stop listening" : "Speak"} aria-pressed={listening} onClick={listen}>
            <MicIcon />
          </Button>
        )}
        <textarea
          aria-label="Message the Assistant"
          enterKeyHint="send"
          rows={1}
          value={text}
          maxLength={4000}
          placeholder="Ask or tell me anything…"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault()
              send()
            }
          }}
          className="field-sizing-content max-h-40 min-h-11 flex-1 resize-none rounded-sm border border-line-strong bg-surface px-3 py-2.5 text-[15px] leading-[22px] text-ink outline-none focus:border-ring focus:outline-2 focus:outline-offset-1 focus:outline-ring"
        />
        <Button type="submit" variant="primary" size="icon" aria-label="Send" disabled={pending || (!text.trim() && !photo)}>
          <SendIcon />
        </Button>
      </form>
    </div>
  )
}
