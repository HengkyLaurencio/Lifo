"use client"

import { BellRingIcon } from "lucide-react"
import { useEffect, useState } from "react"
import { toast } from "sonner"
import { useActionTransition } from "@/components/use-action-transition"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { PUSH_TYPES } from "@/lib/notify"
import { disablePush, enablePush, pushSubscription, pushSupported } from "@/lib/push-client"
import { saveNotificationPrefs } from "../notifications/actions"
import { hint } from "@/components/form"

type Prefs = {
  task: boolean
  event: boolean
  subscription: boolean
  budget: boolean
  summary: boolean
  credit_card: boolean
  debt: boolean
  habit: boolean
  backup: boolean
  quietStart: string
  quietEnd: string
  summaryTime: string
}


/** AC-11 push on this device + AC-10 types and quiet hours. */
export function NotificationSettings({ initial }: { initial: Prefs }) {
  const [prefs, setPrefs] = useState(initial)
  const [push, setPush] = useState<boolean | null>(null) // null = checking
  const [unsupported, setUnsupported] = useState(false)
  const [pending, start] = useActionTransition()

  // browser-only checks run after hydration so the server and client render the same text
  useEffect(() => {
    if (!pushSupported()) return void Promise.resolve().then(() => setUnsupported(true))
    pushSubscription().then((s) => setPush(!!s && Notification.permission === "granted"))
  }, [])

  const save = (next: Prefs) => {
    setPrefs(next)
    start(async () => {
      const r = await saveNotificationPrefs(next)
      if (!r.ok) toast.error(r.error)
    })
  }

  return (
    <>
      <div className="flex items-center gap-3">
        <span className="grid size-10 flex-none place-items-center rounded-md bg-brand-soft text-brand-ink">
          <BellRingIcon className="size-5" strokeWidth={1.75} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p id="push-label" className="text-sm font-semibold">
            Push on this device
          </p>
          <p className={hint}>
            {unsupported ? "This browser can't receive push. Install Lifo to your home screen." : "Reminders arrive even when Lifo is closed."}
          </p>
        </div>
        <Switch
          aria-labelledby="push-label"
          checked={!!push}
          disabled={pending || push === null}
          onCheckedChange={(on) =>
            start(async () => {
              if (!on) {
                await disablePush()
                setPush(false)
                return void toast.success("Push off for this device")
              }
              const r = await enablePush()
              setPush(r === "ok")
              if (r === "ok") toast.success("Push on for this device")
              else if (r === "denied") toast.error("Notifications are blocked. Allow them in the browser settings.")
              else toast.error("Couldn't turn on push")
            })
          }
        />
      </div>
      <ul className="flex flex-col">
        {PUSH_TYPES.map(([type, label, text]) => (
          <li key={type} className="flex min-h-14 items-center gap-3 border-b border-line py-2 last:border-0">
            <div className="min-w-0 flex-1">
              <p id={`n-${type}`} className="text-sm font-semibold">
                {label}
              </p>
              <p className={hint}>{text}</p>
            </div>
            <Switch aria-labelledby={`n-${type}`} checked={prefs[type]} onCheckedChange={(on) => save({ ...prefs, [type]: on })} />
          </li>
        ))}
      </ul>
      {prefs.summary && (
        <label className="flex flex-col gap-1.5">
          <span className="text-[13px] leading-[18px] font-semibold">Evening summary at</span>
          <Input
            type="time"
            value={prefs.summaryTime}
            onChange={(e) => e.target.value && save({ ...prefs, summaryTime: e.target.value })}
            className="min-w-0 flex-1 sm:w-36 sm:flex-none"
          />
        </label>
      )}
      <fieldset className="flex min-w-0 flex-col gap-1.5">
        <legend className="mb-1.5 text-[13px] leading-[18px] font-semibold">Quiet hours</legend>
        <div className="flex items-center gap-2">
          <Input
            type="time"
            aria-label="Quiet hours start"
            value={prefs.quietStart}
            onChange={(e) => e.target.value && save({ ...prefs, quietStart: e.target.value })}
            className="min-w-0 flex-1 sm:w-36 sm:flex-none"
          />
          <span className="text-ink-muted">to</span>
          <Input
            type="time"
            aria-label="Quiet hours end"
            value={prefs.quietEnd}
            onChange={(e) => e.target.value && save({ ...prefs, quietEnd: e.target.value })}
            className="min-w-0 flex-1 sm:w-36 sm:flex-none"
          />
        </div>
        <p className={hint}>Push waits until quiet hours end, except reminders for events that start during them.</p>
      </fieldset>
    </>
  )
}
