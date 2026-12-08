"use client"

import { FingerprintIcon } from "lucide-react"
import { useRouter } from "next/navigation"
import { useState, useTransition } from "react"
import { PinInput } from "@/components/pin-input"
import { Button } from "@/components/ui/button"
import { biometricSupported, enableBiometric } from "@/lib/biometric"
import { pinSchema } from "@/lib/pin"
import { createPin } from "../actions"

/** AK-05 langkah 1: PIN dua kali → tawarkan biometrik bila perangkat mendukung → Hari ini. */
export function CreatePinFlow() {
  const router = useRouter()
  const [step, setStep] = useState<"first" | "confirm" | "biometric">("first")
  const [first, setFirst] = useState("")
  const [value, setValue] = useState("")
  const [error, setError] = useState<string>()
  const [pending, start] = useTransition()

  const done = () => router.replace("/")

  if (step === "biometric")
    return (
      <>
        <span className="grid size-14 place-items-center rounded-full bg-brand-soft text-brand-ink">
          <FingerprintIcon className="size-[26px]" />
        </span>
        <Heading title="Aktifkan buka dengan sidik jari?" text="Buka Lifo dengan sidik jari, wajah, atau Windows Hello. PIN tetap jadi cadangan." />
        <p role="alert" className="min-h-5 text-sm text-negative">{error}</p>
        <div className="flex w-full flex-col gap-2">
          <Button
            variant="primary"
            disabled={pending}
            onClick={() =>
              start(async () => {
                if (await enableBiometric()) done()
                else setError("Belum berhasil. Coba lagi, atau lewati dulu.")
              })
            }
          >
            Aktifkan
          </Button>
          <Button variant="ghost" onClick={done}>
            Nanti saja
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
      setError("PIN tidak sama. Ulangi dari awal.")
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
        title={step === "first" ? "Buat PIN" : "Ketik ulang PIN"}
        text={step === "first" ? "6 angka untuk membuka Lifo setiap kali." : "Pastikan sama dengan sebelumnya."}
      />
      <PinInput
        key={step}
        label={step === "first" ? "PIN baru" : "Ulangi PIN"}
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
      <h1 className="font-display text-[30px] leading-[34px] font-bold tracking-[-0.03em]">{title}</h1>
      <p className="text-sm text-ink-muted">{text}</p>
    </div>
  )
}
