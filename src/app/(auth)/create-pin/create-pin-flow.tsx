"use client"

import { BellRingIcon, FingerprintIcon } from "lucide-react"
import { useRouter } from "next/navigation"
import { useState } from "react"
import { useActionTransition } from "@/components/use-action-transition"
import { PinInput } from "@/components/pin-input"
import { Button } from "@/components/ui/button"
import { biometricSupported, enableBiometric } from "@/lib/biometric"
import { pinSchema } from "@/lib/pin"
import { enablePush, pushSupported } from "@/lib/push-client"
import { createPin } from "../actions"

/** AC-05: PIN twice → offer biometrics if the device supports it → notification permission → Today. */
export function CreatePinFlow() {
  const router = useRouter()
  const [step, setStep] = useState<"first" | "confirm" | "biometric" | "notify">("first")
  const [first, setFirst] = useState("")
  const [value, setValue] = useState("")
  const [error, setError] = useState<string>()
  const [pending, start] = useActionTransition()

  const home = () => router.replace("/")
  // AC-05 step 3; the first finance account (step 2) is asked on Today/Finance until one exists
  const done = () => (pushSupported() && Notification.permission === "default" ? (setError(undefined), setStep("notify")) : home())

  if (step === "notify")
    return (
      <>
        <span className="grid size-14 place-items-center rounded-full bg-brand-soft text-brand-ink">
          <BellRingIcon className="size-[26px]" />
        </span>
        <Heading title="Turn on reminders?" text="Get a nudge for task deadlines, events and bills, even when Lifo is closed." />
        <p role="alert" className="min-h-5 text-sm text-negative">{error}</p>
        <div className="flex w-full flex-col gap-2">
          <Button
            variant="primary"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const r = await enablePush()
                if (r === "ok" || r === "denied") home()
                else setError("That didn't work. You can turn it on later in Settings.")
              })
            }
          >
            Turn on
          </Button>
          <Button variant="ghost" onClick={home}>
            Not now
          </Button>
        </div>
      </>
    )

  if (step === "biometric")
    return (
      <>
        <span className="grid size-14 place-items-center rounded-full bg-brand-soft text-brand-ink">
          <FingerprintIcon className="size-[26px]" />
        </span>
        <Heading title="Unlock with your fingerprint?" text="Open Lifo with your fingerprint, face or Windows Hello. Your PIN stays as a backup." />
        <p role="alert" className="min-h-5 text-sm text-negative">{error}</p>
        <div className="flex w-full flex-col gap-2">
          <Button
            variant="primary"
            disabled={pending}
            onClick={() =>
              start(async () => {
                if (await enableBiometric()) done()
                else setError("That didn't work. Try again, or skip for now.")
              })
            }
          >
            Turn on
          </Button>
          <Button variant="ghost" onClick={done}>
            Not now
          </Button>
        </div>
      </>
    )

  const submit = (pin: string) => {
    if (step === "first") {
      const r = pinSchema.safeParse(pin)
      if (!r.success) return (setError(r.error.issues[0].message), setValue(""))
      setFirst(pin)
      setValue("")
      setError(undefined)
      return setStep("confirm")
    }
    if (pin !== first) {
      setError("PINs don't match. Start over.")
      setValue("")
      return setStep("first")
    }
    start(async () => {
      const r = await createPin(pin)
      if (!r.ok) return (setError(r.error), setValue(""), setStep("first"))
      if (await biometricSupported()) setStep("biometric")
      else done()
    })
  }

  return (
    <>
      <Heading
        title={step === "first" ? "Create a PIN" : "Re-enter your PIN"}
        text={step === "first" ? "6 digits to open Lifo every time." : "Make sure it matches."}
      />
      <PinInput
        key={step}
        label={step === "first" ? "New PIN" : "Confirm PIN"}
        value={value}
        onChange={setValue}
        onComplete={submit}
        error={error}
        disabled={pending}
      />
    </>
  )
}

function Heading({ title, text }: { title: string; text: string }) {
  return (
    <div className="flex flex-col gap-2">
      <h1 className="font-display text-[30px] leading-[34px] font-light tracking-[-0.04em]">{title}</h1>
      <p className="text-sm text-ink-muted">{text}</p>
    </div>
  )
}
