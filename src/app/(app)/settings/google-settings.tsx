"use client"

import { useEffect, useState } from "react"
import { toast } from "sonner"
import { hint } from "@/components/form"
import { Button, buttonVariants } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { useActionTransition } from "@/components/use-action-transition"
import { disconnectGoogleCalendar, listGoogleCalendars, setGoogleCalendar } from "./google-actions"

type Calendars = Awaited<ReturnType<typeof listGoogleCalendars>>

const RESULT: Record<string, string> = {
  denied: "You didn't give permission, so nothing was connected.",
  partial: "Lifo needs both calendar permissions. Connect again and leave them ticked.",
  failed: "Connecting didn't work. Try again.",
}

/** AG-11: the Google account and which of its calendars Agenda shows. */
export function GoogleSettings({ connection, result }: { connection: { email: string; status: "active" | "reconnect" } | null; result?: string }) {
  const [list, setList] = useState<Calendars>()
  const [pending, start] = useActionTransition()
  const active = connection?.status === "active"
  useEffect(() => {
    if (active) listGoogleCalendars().then(setList, () => setList({ ok: false, error: "Couldn't load your calendars" }))
  }, [active])

  // a full page load: it goes to Google
  const connect = (
    <a href="/api/google/connect" className={buttonVariants({ variant: active ? "default" : "primary" })}>
      {connection ? "Connect again" : "Connect Google Calendar"}
    </a>
  )
  return (
    <>
      {result && RESULT[result] && (
        <p role="alert" className="text-sm text-negative">
          {RESULT[result]}
        </p>
      )}
      {!connection ? (
        <>
          <p className={hint}>See your Google calendars in Agenda, and add, change and delete events in both places. Google may warn that it hasn&apos;t verified Lifo.</p>
          <div>{connect}</div>
        </>
      ) : (
        <>
          <p className="text-sm">
            Connected to <b className="font-semibold break-all">{connection.email}</b>
          </p>
          {!active && <p className="text-sm text-negative">Google no longer accepts this connection. Connect again to sync; your events are still here.</p>}
          {active && !list && <p className={hint}>Loading your calendars…</p>}
          {active && list && !list.ok && <p className="text-sm text-negative">{list.error}</p>}
          {active && list?.ok && (
            <ul className="flex flex-col">
              {list.calendars.map((c) => (
                <li key={c.id}>
                  <label className="flex min-h-11 items-center gap-3 border-b border-line py-2">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">{c.name}</span>
                      {!c.writable && <span className={hint}>View only</span>}
                    </span>
                    <Switch
                      checked={c.picked}
                      disabled={pending}
                      onCheckedChange={(on) =>
                        start(async () => {
                          const r = await setGoogleCalendar(c.id, on)
                          if (!r.ok) return void toast.error(r.error)
                          setList({ ok: true, calendars: list.calendars.map((x) => (x.id === c.id ? { ...x, picked: on } : x)) })
                          toast.success(on ? `${c.name} is in Agenda` : `${c.name} stopped syncing; its events stay`)
                        })
                      }
                    />
                  </label>
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap gap-2">
            {!active && connect}
            <Button
              variant="ghost"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const r = await disconnectGoogleCalendar()
                  if (r.ok) toast.success("Google Calendar disconnected; the events stay in Lifo")
                  else toast.error(r.error)
                })
              }
            >
              Disconnect
            </Button>
          </div>
        </>
      )}
    </>
  )
}
