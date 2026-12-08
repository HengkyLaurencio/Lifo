"use client"

import { FingerprintIcon } from "lucide-react"
import { useRouter } from "next/navigation"
import { useEffect, useRef, useState, useTransition } from "react"
import { PinInput } from "@/components/pin-input"
import { Button } from "@/components/ui/button"
import { authClient } from "@/lib/auth-client"
import { unlockWithBiometric } from "@/lib/biometric"
import { forgotPin, unlockWithPin } from "../actions"

export function UnlockForm({ name, biometric }: { name: string; biometric: boolean }) {
  const router = useRouter()
  const [pin, setPin] = useState("")
  const [error, setError] = useState<string>()
  const [pending, start] = useTransition()
  // cegah prompt biometrik ganda (StrictMode menjalankan effect dua kali)
  const autoTried = useRef(false)

  const open = () => router.replace("/")

  const tryBiometric = () =>
    start(async () => {
      if (await unlockWithBiometric()) open()
    })

  // Biometrik aktif → prompt langsung muncul; batal/gagal → keypad PIN tetap ada.
  useEffect(() => {
    if (biometric && !autoTried.current) {
      autoTried.current = true
      tryBiometric()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [biometric])

  const submit = (value: string) =>
    start(async () => {
      const r = await unlockWithPin(value)
      if (r.ok) return open()
      setPin("")
      setError(r.error)
      if (r.signedOut) router.replace("/masuk")
    })

  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 className="font-display text-[30px] leading-[34px] font-bold tracking-[-0.03em]">
          Halo, <span className="rounded-full bg-peach px-[.2em] text-on-peach">{name}</span>
        </h1>
        <p className="text-sm text-ink-muted">Masukkan PIN untuk membuka Lifo.</p>
      </div>
      <PinInput label="PIN" value={pin} onChange={setPin} onComplete={submit} error={error} disabled={pending} />
      <div className="flex w-full flex-col gap-2">
        {biometric && (
          <Button variant="soft" onClick={tryBiometric} disabled={pending}>
            <FingerprintIcon /> Pakai sidik jari atau wajah
          </Button>
        )}
        <Button
          variant="ghost"
          disabled={pending}
          onClick={() =>
            start(async () => {
              await forgotPin()
              await authClient.signIn.social({ provider: "google", callbackURL: "/buat-pin" })
            })
          }
        >
          Lupa PIN
        </Button>
      </div>
    </>
  )
}
