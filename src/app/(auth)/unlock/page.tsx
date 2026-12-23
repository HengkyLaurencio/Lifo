import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { Suspense } from "react"
import { returnPath } from "@/lib/return-path"
import { biometricAvailable, requireSignedIn } from "@/lib/session"
import { UnlockForm } from "./unlock-form"

// Every page reads the signed-in user's data on each request, so navigations wait on the server by design.
export const instant = false

export const metadata: Metadata = { title: "Unlock Lifo" }

async function Gate({ searchParams }: Pick<PageProps<"/unlock">, "searchParams">) {
  const a = await requireSignedIn()
  const next = returnPath((await searchParams).next)
  if (a.state === "no-pin") redirect("/create-pin")
  if (a.state === "unlocked") redirect(next)
  return <UnlockForm next={next} name={a.user.nickname ?? a.user.name.split(" ")[0]} biometric={await biometricAvailable(a.session.id)} />
}

export default function UnlockPage({ searchParams }: PageProps<"/unlock">) {
  return (
    <Suspense fallback={<p className="text-sm text-ink-muted">Loading…</p>}>
      <Gate searchParams={searchParams} />
    </Suspense>
  )
}
