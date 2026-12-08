import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { Suspense } from "react"
import { requireSignedIn } from "@/lib/session"
import { CreatePinFlow } from "./create-pin-flow"

export const metadata: Metadata = { title: "Buat PIN · Lifo" }

async function Gate() {
  const a = await requireSignedIn()
  if (a.state !== "no-pin") redirect("/")
  return <CreatePinFlow />
}

export default function BuatPinPage() {
  return (
    <Suspense fallback={<p className="text-sm text-ink-muted">Memuat…</p>}>
      <Gate />
    </Suspense>
  )
}
