"use client"

import { FingerprintIcon, LogOutIcon, MonitorSmartphoneIcon, Trash2Icon } from "lucide-react"
import { useRouter } from "next/navigation"
import { useEffect, useState } from "react"
import { toast } from "sonner"
import { useActionTransition } from "@/components/use-action-transition"
import { PinInput } from "@/components/pin-input"
import { ThemeToggle } from "@/components/theme-toggle"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { authClient } from "@/lib/auth-client"
import { biometricSupported, enableBiometric } from "@/lib/biometric"
import { clearDeviceData, unsyncedCount } from "@/lib/device-data"
import { formatDateTime } from "@/lib/format"
import { tellServiceWorker } from "@/lib/offline"
import { pinSchema } from "@/lib/pin"
import { releasePush } from "@/lib/push-client"
import { cn } from "@/lib/utils"
import { changePin } from "../../(auth)/actions"
import { deleteLabel, disableBiometric, renameLabel, revokeSession, saveRegional, saveTheme, saveTodayPrefs, setUsageEvents, updateNickname } from "./actions"
import { fieldLabel, hint, select } from "@/components/form"


export function NicknameForm({ nickname }: { nickname: string }) {
  const [value, setValue] = useState(nickname)
  const [error, setError] = useState<string>()
  const [pending, start] = useActionTransition()
  return (
    <form
      className="flex flex-col gap-1.5"
      onSubmit={(e) => {
        e.preventDefault()
        start(async () => {
          const r = await updateNickname(value)
          setError(r.ok ? undefined : r.error)
          if (r.ok) toast.success("Nickname saved")
        })
      }}
    >
      <label htmlFor="nickname" className={fieldLabel}>
        Nickname
      </label>
      <div className="flex gap-2">
        <Input id="nickname" value={value} maxLength={40} onChange={(e) => setValue(e.target.value)} aria-invalid={!!error} />
        <Button type="submit" disabled={pending || value === nickname}>
          Save
        </Button>
      </div>
      <p className={error ? "text-xs text-negative" : hint}>{error ?? "Used in the greeting: \"Good morning, …\""}</p>
    </form>
  )
}

export function ThemeForm({ theme, timezone }: { theme: string; timezone: string }) {
  const [, start] = useActionTransition()
  return (
    <div className="flex flex-col gap-1.5">
      <span className={fieldLabel}>Theme</span>
      <ThemeToggle
        saved={theme}
        timezone={timezone}
        onChange={(t) =>
          start(async () => {
            const r = await saveTheme(t)
            if (!r.ok) toast.error(r.error)
          })
        }
      />
      <p className={hint}>Auto is light by day and dark from 5:00 PM to 6:00 AM in your time zone. The sky on Today always follows the time.</p>
    </div>
  )
}

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]

export function RegionalForm({ timezone, weekStart, zones }: { timezone: string; weekStart: number; zones: string[] }) {
  const [tz, setTz] = useState(timezone)
  const [ws, setWs] = useState(weekStart)
  const [pending, start] = useActionTransition()
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault()
        start(async () => {
          const r = await saveRegional(tz, ws)
          if (r.ok) toast.success("Regional settings saved")
          else toast.error(r.error)
        })
      }}
    >
      <div className="flex flex-col gap-1.5">
        <label htmlFor="tz" className={fieldLabel}>
          Time zone
        </label>
        {/* selected on focus: typing a city replaces it and filters the list */}
        <Input id="tz" list="zones" value={tz} autoComplete="off" placeholder="Type a city, e.g. Jakarta" onFocus={(e) => e.target.select()} onChange={(e) => setTz(e.target.value)} />
        <datalist id="zones">
          {zones.map((z) => (
            <option key={z} value={z} />
          ))}
        </datalist>
        {!zones.includes(tz) && <p className={hint}>Pick a time zone from the list.</p>}
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="self-start"
          onClick={() => {
            const here = Intl.DateTimeFormat().resolvedOptions().timeZone
            if (zones.includes(here)) setTz(here)
            else toast.error("This device's time zone isn't in the list. Type a city near you.")
          }}
        >
          Use this device&apos;s time zone
        </Button>
      </div>
      <label className="flex flex-col gap-1.5">
        <span className={fieldLabel}>Week starts on</span>
        <select className={select} value={ws} onChange={(e) => setWs(Number(e.target.value))}>
          {DAYS.map((d, i) => (
            <option key={d} value={i + 1}>
              {d}
            </option>
          ))}
        </select>
      </label>
      <p className={hint}>Currency: Indonesian Rupiah (IDR).</p>
      <Button type="submit" className="self-start" disabled={pending || !zones.includes(tz) || (tz === timezone && ws === weekStart)}>
        Save
      </Button>
    </form>
  )
}

/** AC-04: old PIN → new PIN → confirm new PIN. */
export function ChangePin() {
  const [open, setOpen] = useState(false)
  const [step, setStep] = useState<"old" | "new" | "confirm">("old")
  const [pins, setPins] = useState({ old: "", new: "" })
  const [value, setValue] = useState("")
  const [error, setError] = useState<string>()
  const [pending, start] = useActionTransition()
  const router = useRouter()

  const reset = () => (setStep("old"), setPins({ old: "", new: "" }), setValue(""), setError(undefined))

  const submit = (pin: string) => {
    setValue("")
    if (step === "old") return (setPins({ ...pins, old: pin }), setError(undefined), setStep("new"))
    if (step === "new") {
      const r = pinSchema.safeParse(pin)
      if (!r.success) return setError(r.error.issues[0].message)
      return (setPins({ ...pins, new: pin }), setError(undefined), setStep("confirm"))
    }
    if (pin !== pins.new) return (setError("New PINs don't match. Try again."), setStep("new"))
    start(async () => {
      const r = await changePin(pins.old, pin)
      if (r.ok) {
        setOpen(false)
        reset()
        toast.success("PIN changed")
      } else if (r.signedOut) router.replace("/sign-in")
      else {
        setError(r.error)
        setStep("old")
      }
    })
  }

  const title = { old: "Enter your current PIN", new: "New PIN", confirm: "Confirm new PIN" }[step]
  return (
    <Dialog open={open} onOpenChange={(o) => (setOpen(o), o || reset())}>
      <DialogTrigger render={<Button className="self-start" />}>Change PIN</DialogTrigger>
      <DialogContent className="flex flex-col items-center gap-5 text-center">
        <DialogTitle className="font-display text-2xl font-light tracking-[-0.02em]">{title}</DialogTitle>
        <DialogDescription className="text-sm text-ink-muted">The PIN must be typed; biometrics are not accepted here.</DialogDescription>
        <PinInput key={step} label={title} value={value} onChange={setValue} onComplete={submit} error={error} disabled={pending} />
      </DialogContent>
    </Dialog>
  )
}

export function BiometricSwitch({ enabled }: { enabled: boolean }) {
  const [supported, setSupported] = useState<boolean | null>(null)
  const [pending, start] = useActionTransition()
  const router = useRouter()
  useEffect(() => void biometricSupported().then(setSupported), [])
  if (supported === false && !enabled) return null // unsupported device: hide the option
  return (
    <div className="flex items-center gap-3">
      <span className="grid size-10 flex-none place-items-center rounded-md bg-brand-soft text-brand-ink">
        <FingerprintIcon className="size-5" strokeWidth={1.75} aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p id="bio-label" className="text-sm font-semibold">
          Unlock with fingerprint or face
        </p>
        <p className={hint}>This device only. Your PIN stays as a backup.</p>
      </div>
      <Switch
        aria-labelledby="bio-label"
        checked={enabled}
        disabled={pending || supported === null}
        onCheckedChange={(on) =>
          start(async () => {
            if (on) {
              if (await enableBiometric()) toast.success("Biometrics on for this device")
              else toast.error("Couldn't turn on biometrics")
              router.refresh()
            } else {
              await disableBiometric()
              toast.success("Biometrics off for this device")
            }
          })
        }
      />
    </div>
  )
}

type Device = { id: string; label: string; current: boolean; biometric: boolean; lastSeen: string }

export function DeviceList({ devices, timezone }: { devices: Device[]; timezone: string }) {
  const [pending, start] = useActionTransition()
  return (
    <ul className="flex flex-col">
      {devices.map((d) => (
        <li key={d.id} className="flex min-h-14 items-center gap-3 border-b border-line py-2 last:border-0">
          <span className="grid size-10 flex-none place-items-center rounded-md bg-brand-soft text-brand-ink">
            <MonitorSmartphoneIcon className="size-5" strokeWidth={1.75} aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-center gap-2 text-sm font-semibold">
              {d.label}
              {d.current && <Chip>This device</Chip>}
              {d.biometric && <Chip>Biometrics</Chip>}
            </p>
            <p className={hint}>Active {formatDateTime(new Date(d.lastSeen), timezone)}</p>
          </div>
          {!d.current && (
            <Button
              size="sm"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const r = await revokeSession(d.id)
                  if (r.ok) toast.success(`${d.label} signed out`)
                  else toast.error(r.error)
                })
              }
            >
              Sign out
            </Button>
          )}
        </li>
      ))}
    </ul>
  )
}

function Chip({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex h-6 items-center rounded-full bg-brand-soft px-2.5 text-xs font-semibold text-brand-ink">{children}</span>
  )
}

export function SignOutButton() {
  const router = useRouter()
  const [pending, start] = useActionTransition()
  const [unsynced, setUnsynced] = useState(0)
  const signOut = () =>
    start(async () => {
      const { error } = await authClient.signOut()
      if (error) return void toast.error("Couldn't sign out. Check your connection and try again.")
      await releasePush().catch(() => {})
      clearDeviceData()
      tellServiceWorker("signed-out") // drop the pages kept for offline reading
      router.replace("/sign-in")
    })
  return (
    <>
      <Button
        className="self-start"
        disabled={pending}
        onClick={() => {
          const n = unsyncedCount()
          if (n) setUnsynced(n)
          else signOut()
        }}
      >
        <LogOutIcon /> Sign out
      </Button>
      <Dialog open={unsynced > 0} onOpenChange={(o) => !o && setUnsynced(0)}>
        <DialogContent className="flex flex-col gap-4">
          <DialogTitle className="text-xl leading-7 font-bold">Sign out and lose {unsynced === 1 ? "1 change" : `${unsynced} changes`}?</DialogTitle>
          <DialogDescription className="text-sm text-ink-muted">
            {unsynced === 1 ? "It was" : "They were"} saved only on this device. Go online and reload Lifo to sync first.
          </DialogDescription>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setUnsynced(0)}>
              Cancel
            </Button>
            <Button variant="destructive" disabled={pending} onClick={signOut}>
              Sign out anyway
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}

/** AC-16 / AC-17 */
type GoalKind = "tasks" | "budget" | "savings"
type TodayPrefs = { weeklyTaskTarget: number; hideBalance: boolean; weeklyGoalKind: GoalKind; weeklyGoalRefId: string | null }

export function TodayForm({ prefs, goals }: { prefs: TodayPrefs; goals: { id: string; name: string }[] }) {
  const [f, setF] = useState(prefs)
  const [pending, start] = useActionTransition()
  const save = (next: TodayPrefs) =>
    start(async () => {
      const r = await saveTodayPrefs(next)
      if (r.ok) toast.success("Today settings saved")
      else toast.error(r.error)
    })
  const dirty = (["weeklyTaskTarget", "weeklyGoalKind", "weeklyGoalRefId"] as const).some((k) => f[k] !== prefs[k])
  return (
    <>
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault()
          save(f)
        }}
      >
        <label className="flex flex-col gap-1.5">
          <span className={fieldLabel}>Weekly goal</span>
          <select className={select} value={f.weeklyGoalKind} onChange={(e) => setF({ ...f, weeklyGoalKind: e.target.value as GoalKind })}>
            <option value="tasks">Finish this week&apos;s tasks</option>
            <option value="budget">Stay within this month&apos;s budget</option>
            <option value="savings" disabled={!goals.length}>
              Save toward a goal{goals.length ? "" : " (add one in Finance → Goals)"}
            </option>
          </select>
        </label>
        {f.weeklyGoalKind === "tasks" && (
          <label className="flex items-center gap-2">
            <Input
              type="number"
              inputMode="numeric"
              min={10}
              max={100}
              step={5}
              aria-label="Target percent"
              value={f.weeklyTaskTarget}
              onChange={(e) => setF({ ...f, weeklyTaskTarget: Number(e.target.value) })}
              className="w-24"
            />
            <span className="text-sm text-ink-muted">% of this week&apos;s tasks done</span>
          </label>
        )}
        {f.weeklyGoalKind === "savings" && (
          <select aria-label="Savings goal" className={select} value={f.weeklyGoalRefId ?? ""} onChange={(e) => setF({ ...f, weeklyGoalRefId: e.target.value || null })}>
            <option value="">Choose a goal…</option>
            {goals.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        )}
        <Button type="submit" className="self-start" disabled={pending || !dirty}>
          Save
        </Button>
      </form>
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p id="hide-balance-label" className="text-sm font-semibold">
            Hide balance
          </p>
          <p className={hint}>Amounts on Today stay masked. Tap the eye on the Money card to show that card.</p>
        </div>
        <Switch
          aria-labelledby="hide-balance-label"
          checked={f.hideBalance}
          disabled={pending}
          onCheckedChange={(on) => {
            setF({ ...f, hideBalance: on })
            save({ ...prefs, hideBalance: on })
          }}
        />
      </div>
    </>
  )
}

/** AC-24 */
export function UsageSwitch({ enabled }: { enabled: boolean }) {
  const [pending, start] = useActionTransition()
  return (
    <div className="flex items-center gap-3">
      <div className="min-w-0 flex-1">
        <p id="usage-label" className="text-sm font-semibold">
          Usage statistics
        </p>
        <p className={hint}>Counts like &ldquo;app opened&rdquo; or &ldquo;task saved in 6 s&rdquo;, kept in Lifo only to make it better. Never content, never third parties.</p>
      </div>
      <Switch
        aria-labelledby="usage-label"
        defaultChecked={enabled}
        disabled={pending}
        onCheckedChange={(on) =>
          start(async () => {
            const r = await setUsageEvents(on)
            if (!r.ok) toast.error(r.error)
          })
        }
      />
    </div>
  )
}

/** Labels shared by Todo and Notes: rename or delete. */
export function LabelManager({ labels }: { labels: { id: string; name: string; uses: number }[] }) {
  const [pending, start] = useActionTransition()
  const [asking, setAsking] = useState<(typeof labels)[number] | null>(null)
  if (!labels.length) return <p className={hint}>No labels yet. Type #name when adding a task, or add one to a note.</p>
  return (
    <ul className="flex flex-col">
      {labels.map((l) => (
        <li key={l.id} className="flex min-h-14 items-center gap-2 border-b border-line py-2 last:border-0">
          <form
            className="flex flex-1 items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              const name = String(new FormData(e.currentTarget).get("name") ?? "")
              if (name.trim() === l.name) return
              start(async () => {
                const r = await renameLabel(l.id, name)
                if (r.ok) toast.success("Label renamed")
                else toast.error(r.error)
              })
            }}
          >
            <Input name="name" aria-label={`Rename ${l.name}`} defaultValue={l.name} maxLength={30} className="flex-1" />
            <span className={cn(hint, "w-20 flex-none text-right")}>{l.uses === 1 ? "1 item" : `${l.uses} items`}</span>
            <Button type="submit" variant="ghost" size="sm" disabled={pending}>
              Rename
            </Button>
          </form>
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Delete label ${l.name}`}
            disabled={pending}
            onClick={() => setAsking(l)}
          >
            <Trash2Icon />
          </Button>
        </li>
      ))}
      {/* deleting takes the label off everything at once, and there is no Undo */}
      <Dialog open={!!asking} onOpenChange={(o) => !o && setAsking(null)}>
        <DialogContent className="flex flex-col gap-4">
          <DialogTitle className="text-xl leading-7 font-bold">Delete the label &ldquo;{asking?.name}&rdquo;?</DialogTitle>
          <DialogDescription className="text-sm text-ink-muted">
            {asking?.uses ? `It comes off ${asking.uses === 1 ? "1 item" : `${asking.uses} items`}. The items themselves stay. ` : ""}This can&apos;t be undone.
          </DialogDescription>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setAsking(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const r = await deleteLabel(asking!.id)
                  setAsking(null)
                  if (r.ok) toast.success(`Label "${asking!.name}" deleted`)
                  else toast.error(r.error)
                })
              }
            >
              Delete
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </ul>
  )
}
