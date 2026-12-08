import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { Suspense } from "react"
import { biometricAvailable, requireSignedIn } from "@/lib/session"
import { UnlockForm } from "./unlock-form"

export const metadata: Metadata = { title: "Buka Lifo" }

async function Gate() {
  const a = await requireSignedIn()
  if (a.state === "no-pin") redirect("/buat-pin")
  if (a.state === "unlocked") redirect("/")
  return <UnlockForm name={a.user.nickname ?? a.user.name.split(" ")[0]} biometric={await biometricAvailable(a.session.id)} />
}

export default function KunciPage() {
  return (
    <Suspense fallback={<p className="text-sm text-ink-muted">Memuat…</p>}>
      <Gate />
    </Suspense>
  )
}
