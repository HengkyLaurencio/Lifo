"use client"

import { ExternalLinkIcon } from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"
import { useActionTransition } from "@/components/use-action-transition"
import { fieldError, fieldLabel, hint } from "@/components/form"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { removeAiKey, saveAiKey, setAiEnabled, undoAiAction } from "../assistant/actions"

type Status = { last4: string | null; failing: boolean; requestsToday: number; log: { id: string; summary: string; status: string; at: string | null }[] }

/** AI-06/11/12: consent, the user's own Gemini key (tested on save, only last 4 shown), on/off, usage and the action log. */
export function AssistantSettings({ enabled, status, timezone }: { enabled: boolean; status: Status; timezone: string }) {
  const [key, setKey] = useState("")
  const [replacing, setReplacing] = useState(!status.last4)
  const [error, setError] = useState<string>()
  const [pending, start] = useActionTransition()
  const fmt = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: timezone })
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, done: string, after?: () => void) =>
    start(async () => {
      const r = await fn()
      if (!r.ok) return setError(r.error)
      setError(undefined)
      after?.()
      toast.success(done)
    })

  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-sm bg-sunken p-3 text-[13px] leading-[18px] text-ink-muted">
        <p className="font-semibold text-ink">What is sent to Google</p>
        <p className="mt-1">
          Your messages, what you type in the + sheet&apos;s &ldquo;Type anything&rdquo;, the chat so far and the data the Assistant looks up to answer (for example task titles or transaction amounts) go to the Gemini API with your own key. Never your PIN, passkeys, email or push keys. With a free-tier key Google may use them to improve
          its products and people may review them; with a paid (billing-enabled) project it does not. Every change needs your Confirm tap.
        </p>
      </div>
      {status.last4 && !replacing ? (
        <div className="flex flex-wrap items-center gap-3">
          <p className="flex-1 text-sm">
            Key ending in <b className="font-mono">{status.last4}</b>
            {status.failing && <span className="ml-2 font-semibold text-negative">· Google rejected it last time</span>}
          </p>
          <Button variant="ghost" size="sm" onClick={() => setReplacing(true)}>
            Replace
          </Button>
          <Button variant="ghost" size="sm" disabled={pending} onClick={() => run(removeAiKey, "Key removed; the Assistant is off")}>
            Remove
          </Button>
        </div>
      ) : (
        <form
          className="flex flex-col gap-1.5"
          onSubmit={(e) => {
            e.preventDefault()
            run(() => saveAiKey(key), "Key saved; the Assistant is on", () => (setKey(""), setReplacing(false)))
          }}
        >
          <label className={fieldLabel} htmlFor="ai-key">
            Gemini API key
          </label>
          <div className="flex gap-2">
            <Input id="ai-key" type="password" autoComplete="off" value={key} placeholder="AQ.…" onChange={(e) => setKey(e.target.value)} aria-invalid={!!error} />
            <Button type="submit" variant="primary" disabled={pending || !key.trim()}>
              {pending ? "Testing…" : "Agree & save"}
            </Button>
          </div>
          {error && <p className={fieldError}>{error}</p>}
          <p className={hint}>
            Create one for free in{" "}
            <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 font-semibold underline">
              Google AI Studio <ExternalLinkIcon className="size-3" aria-hidden="true" />
            </a>
            . Saving tests the key first and means you agree to the text above.
          </p>
        </form>
      )}
      {status.last4 && (
        <div className="flex items-center justify-between gap-3">
          <span id="ai-on" className="text-sm font-semibold">
            Assistant on
          </span>
          <Switch aria-labelledby="ai-on" checked={enabled} disabled={pending} onCheckedChange={(on) => run(() => setAiEnabled(on), on ? "Assistant on" : "Assistant off")} />
        </div>
      )}
      <p className={hint}>{status.requestsToday} requests today, counted against your own Gemini quota.</p>
      {status.log.length > 0 && (
        <div className="flex flex-col gap-1">
          <span className={fieldLabel}>Recent actions</span>
          <ul className="flex flex-col">
            {status.log.map((a) => (
              <li key={a.id} className="flex min-h-11 items-center gap-3 border-b border-line text-sm last:border-0">
                <span className="min-w-0 flex-1 truncate">{a.summary}</span>
                <span className="text-xs whitespace-nowrap text-ink-muted">
                  {a.at ? fmt.format(new Date(a.at)) : ""} {a.status === "undone" ? "· undone" : ""}
                </span>
                {a.status === "confirmed" && (
                  <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => undoAiAction(a.id), "Undone")}>
                    Undo
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
