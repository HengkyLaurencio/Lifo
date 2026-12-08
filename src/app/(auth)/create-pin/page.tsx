import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { Suspense } from "react"
import { requireSignedIn } from "@/lib/session"
import { CreatePinFlow } from "./create-pin-flow"

export const metadata: Metadata = { title: "Create PIN · Lifo" }

async function Gate() {
  const a = await requireSignedIn()
  if (a.state !== "no-pin") redirect("/")
  return <CreatePinFlow />
}

export default function CreatePinPage() {
  return (
    <Suspense fallback={<p className="text-sm text-ink-muted">Loading…</p>}>
      <Gate />
    </Suspense>
  )
}
