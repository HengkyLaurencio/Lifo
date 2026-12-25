"use client"

import { AppWindowIcon, CopyIcon, PlusIcon } from "lucide-react"
import { useRouter } from "next/navigation"
import { useState } from "react"
import { toast } from "sonner"
import { useActionTransition } from "@/components/use-action-transition"
import { fieldLabel, hint } from "@/components/form"
import { PinInput } from "@/components/pin-input"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { connectNewTab, disconnectNewTab } from "./actions"

type Connection = { id: string; name: string; lastUsed: string | null; showsAgenda?: boolean }

/** XT-01: browsers whose new tab shows Todo and Notes. */
export function NewTabSettings({ connections }: { connections: Connection[] }) {
  const [pending, start] = useActionTransition()
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <p className={`${hint} min-w-0 flex-1`}>Shows Todo and Notes on your browser&apos;s new tab without a PIN, and today&apos;s events and habits if you allow it. It can&apos;t open anything else in Lifo.</p>
        <Connect />
      </div>
      {connections.length > 0 && (
        <ul className="flex flex-col">
          {connections.map((c) => (
            <li key={c.id} className="flex min-h-14 items-center gap-3 border-b border-line py-2 last:border-0">
              <span className="grid size-10 flex-none place-items-center rounded-md bg-brand-soft text-brand-ink">
                <AppWindowIcon className="size-5" strokeWidth={1.75} aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{c.name}</p>
                <p className={hint}>{c.lastUsed ? `Last used around ${c.lastUsed}` : "Not used yet"}</p>
                {c.showsAgenda && <p className={hint}>Also shows today&apos;s events and habits</p>}
              </div>
              <Button
                size="sm"
                disabled={pending}
                aria-label={`Revoke ${c.name}`}
                onClick={() =>
                  start(async () => {
                    const r = await disconnectNewTab(c.id)
                    if (r.ok) toast.success(`${c.name} disconnected`)
                    else toast.error(r.error)
                  })
                }
              >
                Revoke
              </Button>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

function Connect() {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState("")
  const [agenda, setAgenda] = useState(false)
  const [pin, setPin] = useState("")
  const [code, setCode] = useState<string>()
  const [error, setError] = useState<string>()
  const [pending, start] = useActionTransition()
  const router = useRouter()

  const submit = (value: string) =>
    start(async () => {
      setPin("")
      const r = await connectNewTab(name, value, agenda)
      if (r.ok) return (setError(undefined), setCode(r.code))
      if (r.signedOut) return router.replace("/sign-in")
      setError(r.error)
    })

  return (
    <Dialog open={open} onOpenChange={(o) => (setOpen(o), setError(undefined), setPin(""), setCode(undefined), setName(""), setAgenda(false))}>
      <DialogTrigger render={<Button />}>
        <PlusIcon /> Connect new tab
      </DialogTrigger>
      <DialogContent className="flex flex-col gap-5">
        <DialogTitle className="font-display text-2xl font-light tracking-[-0.02em]">{code ? "Your connection code" : "Connect new tab"}</DialogTitle>
        <DialogDescription className="text-sm text-ink-muted">
          {code
            ? "Paste it in the extension's settings. It is shown only once; treat it like a password."
            : `Anyone using that browser can then read and change your tasks and notes${agenda ? ", see today's events and tick today's habits" : ""}.`}
        </DialogDescription>
        {code ? (
          <>
            <Input readOnly value={code} aria-label="Connection code" onFocus={(e) => e.target.select()} />
            <Button
              variant="primary"
              onClick={() =>
                navigator.clipboard.writeText(code).then(
                  () => toast.success("Code copied"),
                  () => toast.error("Select the code and copy it"),
                )
              }
            >
              <CopyIcon /> Copy code
            </Button>
          </>
        ) : (
          <>
            <label className="flex flex-col gap-1.5">
              <span className={fieldLabel}>Browser name</span>
              <Input value={name} maxLength={40} placeholder="Helium on my laptop" onChange={(e) => setName(e.target.value)} />
            </label>
            <label className="flex min-h-11 items-center justify-between gap-3 text-sm font-semibold">
              Also show today&apos;s events and habits, without a PIN
              <Switch checked={agenda} disabled={pending} onCheckedChange={setAgenda} />
            </label>
            <PinInput label="PIN" value={pin} onChange={setPin} onComplete={submit} error={error} disabled={pending} autoFocus={false} />
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
