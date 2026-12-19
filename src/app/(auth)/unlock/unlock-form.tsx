"use client"

import { FingerprintIcon } from "lucide-react"
import { useRouter } from "next/navigation"
import { useEffect, useRef, useState, useTransition } from "react"
import { PinInput } from "@/components/pin-input"
import { Button } from "@/components/ui/button"
import { authClient } from "@/lib/auth-client"
import { unlockWithBiometric } from "@/lib/biometric"
import { tellServiceWorker } from "@/lib/offline"
import { forgotPin, unlockWithPin } from "../actions"

export function UnlockForm({ name, biometric }: { name: string; biometric: boolean }) {
  const router = useRouter()
  const [pin, setPin] = useState("")
  const [error, setError] = useState<string>()
  const [pending, start] = useTransition()
  // avoid a double biometric prompt (StrictMode runs effects twice)
  const autoTried = useRef(false)

  const open = () => router.replace("/")

  // not a transition: the PIN keypad stays usable while the biometric prompt is open
  const tryBiometric = async () => {
    if (await unlockWithBiometric()) open()
  }

  // Biometrics on → prompt right away; cancel/fail → the PIN keypad stays.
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
      if (r.signedOut) router.replace("/sign-in")
    })

  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 className="font-display text-[30px] leading-[34px] font-light tracking-[-0.04em]">
          Hi, <span className="rounded-full bg-peach px-[.2em] text-on-peach">{name}</span>
        </h1>
        <p className="text-sm text-ink-muted">Enter your PIN to open Lifo.</p>
      </div>
      <PinInput label="PIN" value={pin} onChange={setPin} onComplete={submit} error={error} disabled={pending} />
      <div className="flex w-full flex-col gap-2">
        {biometric && (
          <Button variant="soft" onClick={tryBiometric} disabled={pending}>
            <FingerprintIcon /> Use fingerprint or face
          </Button>
        )}
        <Button
          variant="ghost"
          disabled={pending}
          onClick={() =>
            start(async () => {
              await forgotPin()
              tellServiceWorker("signed-out")
              await authClient.signIn.social({ provider: "google", callbackURL: "/create-pin" })
            })
          }
        >
          Forgot PIN
        </Button>
      </div>
    </>
  )
}
