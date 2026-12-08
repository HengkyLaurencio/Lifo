"use client"

import { FingerprintIcon, LogOutIcon, MonitorSmartphoneIcon } from "lucide-react"
import { useRouter } from "next/navigation"
import { useEffect, useState, useTransition } from "react"
import { toast } from "sonner"
import { PinInput } from "@/components/pin-input"
import { ThemeToggle } from "@/components/theme-toggle"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { authClient } from "@/lib/auth-client"
import { biometricSupported, enableBiometric } from "@/lib/biometric"
import { pinSchema } from "@/lib/pin"
import { changePin } from "../../(auth)/actions"
import { disableBiometric, revokeSession, saveRegional, saveTheme, updateNickname } from "./actions"

const fieldLabel = "text-[13px] leading-[18px] font-semibold"
const hint = "text-xs leading-4 text-ink-muted"
const select =
  "h-11 w-full rounded-sm border border-line-strong bg-surface px-4 text-[15px] text-ink focus:border-ring focus:outline-2 focus:outline-offset-1 focus:outline-ring"

export function NicknameForm({ nickname }: { nickname: string }) {
  const [value, setValue] = useState(nickname)
  const [error, setError] = useState<string>()
  const [pending, start] = useTransition()
  return (
    <form
      className="flex flex-col gap-1.5"
      onSubmit={(e) => {
        e.preventDefault()
        start(async () => {
          const r = await updateNickname(value)
          setError(r.ok ? undefined : r.error)
          if (r.ok) toast.success("Nama panggilan disimpan")
        })
      }}
    >
      <label htmlFor="nickname" className={fieldLabel}>
        Nama panggilan
      </label>
      <div className="flex gap-2">
        <Input id="nickname" value={value} maxLength={40} onChange={(e) => setValue(e.target.value)} aria-invalid={!!error} />
        <Button type="submit" disabled={pending || value === nickname}>
          Simpan
        </Button>
      </div>
      <p className={error ? "text-xs text-negative" : hint}>{error ?? "Dipakai di sapaan: \"Selamat pagi, …\""}</p>
    </form>
  )
}

export function ThemeForm() {
  return (
    <div className="flex flex-col gap-1.5">
      <span className={fieldLabel}>Tema</span>
      <ThemeToggle onChange={(t) => void saveTheme(t)} />
      <p className={hint}>Berlaku seketika di semua layar dan tersimpan di akunmu.</p>
    </div>
  )
}

const DAYS = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"]

export function RegionalForm({ timezone, weekStart, zones }: { timezone: string; weekStart: number; zones: string[] }) {
  const [tz, setTz] = useState(timezone)
  const [ws, setWs] = useState(weekStart)
  const [pending, start] = useTransition()
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault()
        start(async () => {
          const r = await saveRegional(tz, ws)
          if (r.ok) toast.success("Pengaturan regional disimpan")
          else toast.error(r.error)
        })
      }}
    >
      <label className="flex flex-col gap-1.5">
        <span className={fieldLabel}>Zona waktu</span>
        <select className={select} value={tz} onChange={(e) => setTz(e.target.value)}>
          {zones.map((z) => (
            <option key={z}>{z}</option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1.5">
        <span className={fieldLabel}>Awal minggu</span>
        <select className={select} value={ws} onChange={(e) => setWs(Number(e.target.value))}>
          {DAYS.map((d, i) => (
            <option key={d} value={i + 1}>
              {d}
            </option>
          ))}
        </select>
      </label>
      <p className={hint}>Mata uang: Rupiah (IDR).</p>
      <Button type="submit" className="self-start" disabled={pending || (tz === timezone && ws === weekStart)}>
        Simpan
      </Button>
    </form>
  )
}

/** AK-04: PIN lama → PIN baru → ulangi PIN baru. */
export function ChangePin() {
  const [open, setOpen] = useState(false)
  const [step, setStep] = useState<"old" | "new" | "confirm">("old")
  const [pins, setPins] = useState({ old: "", new: "" })
  const [value, setValue] = useState("")
  const [error, setError] = useState<string>()
  const [pending, start] = useTransition()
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
    if (pin !== pins.new) return (setError("PIN baru tidak sama. Ulangi."), setStep("new"))
    start(async () => {
      const r = await changePin(pins.old, pin)
      if (r.ok) {
        setOpen(false)
        reset()
        toast.success("PIN diganti")
      } else if (r.signedOut) router.replace("/masuk")
      else {
        setError(r.error)
        setStep("old")
      }
    })
  }

  const title = { old: "Masukkan PIN lama", new: "PIN baru", confirm: "Ulangi PIN baru" }[step]
  return (
    <Dialog open={open} onOpenChange={(o) => (setOpen(o), o || reset())}>
      <DialogTrigger render={<Button className="self-start" />}>Ganti PIN</DialogTrigger>
      <DialogContent className="flex flex-col items-center gap-5 text-center">
        <DialogTitle className="font-display text-2xl font-bold tracking-[-0.02em]">{title}</DialogTitle>
        <DialogDescription className="text-sm text-ink-muted">PIN harus diketik; biometrik tidak diterima di sini.</DialogDescription>
        <PinInput key={step} label={title} value={value} onChange={setValue} onComplete={submit} error={error} disabled={pending} />
      </DialogContent>
    </Dialog>
  )
}

export function BiometricSwitch({ enabled }: { enabled: boolean }) {
  const [supported, setSupported] = useState<boolean | null>(null)
  const [pending, start] = useTransition()
  const router = useRouter()
  useEffect(() => void biometricSupported().then(setSupported), [])
  if (supported === false && !enabled) return null // perangkat tanpa dukungan: pilihan tidak ditampilkan
  return (
    <div className="flex items-center gap-3">
      <span className="grid size-10 flex-none place-items-center rounded-md bg-brand-soft text-brand-ink">
        <FingerprintIcon className="size-5" strokeWidth={1.75} aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p id="bio-label" className="text-sm font-semibold">
          Buka dengan sidik jari atau wajah
        </p>
        <p className={hint}>Hanya di perangkat ini. PIN tetap jadi cadangan.</p>
      </div>
      <Switch
        aria-labelledby="bio-label"
        checked={enabled}
        disabled={pending || supported === null}
        onCheckedChange={(on) =>
          start(async () => {
            if (on) {
              if (await enableBiometric()) toast.success("Biometrik aktif di perangkat ini")
              else toast.error("Belum berhasil mengaktifkan biometrik")
              router.refresh()
            } else {
              await disableBiometric()
              toast.success("Biometrik dimatikan di perangkat ini")
            }
          })
        }
      />
    </div>
  )
}

type Device = { id: string; label: string; current: boolean; biometric: boolean; lastSeen: string }

export function DeviceList({ devices, timezone }: { devices: Device[]; timezone: string }) {
  const [pending, start] = useTransition()
  const fmt = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: timezone })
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
              {d.current && <Chip>Perangkat ini</Chip>}
              {d.biometric && <Chip>Biometrik</Chip>}
            </p>
            <p className={hint}>Aktif {fmt.format(new Date(d.lastSeen))}</p>
          </div>
          {!d.current && (
            <Button
              size="sm"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const r = await revokeSession(d.id)
                  if (r.ok) toast.success(`${d.label} dikeluarkan`)
                  else toast.error(r.error)
                })
              }
            >
              Keluarkan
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
  const [pending, start] = useTransition()
  return (
    <Button
      className="self-start"
      disabled={pending}
      onClick={() =>
        start(async () => {
          await authClient.signOut()
          router.replace("/masuk")
        })
      }
    >
      <LogOutIcon /> Keluar
    </Button>
  )
}
