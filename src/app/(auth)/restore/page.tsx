import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { Suspense } from "react"
import { Button } from "@/components/ui/button"
import { getAuthState } from "@/lib/session"
import { restoreAccount, signOutDeleted } from "../actions"

// Every page reads the signed-in user's data on each request, so navigations wait on the server by design.
export const instant = false

export const metadata: Metadata = { title: "Restore account · Lifo" }

async function Gate() {
  const a = await getAuthState()
  if (!a) redirect("/sign-in")
  if (!a.deletedAt) redirect("/")
  const purge = new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric" }).format(
    new Date(a.deletedAt.getTime() + 30 * 86_400_000),
  )
  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 className="font-display text-[30px] leading-[34px] font-light tracking-[-0.04em]">Your account is deleted</h1>
        <p className="text-sm text-ink-muted">
          Everything in it will be permanently erased on {purge}. Restore it now to keep using Lifo.
        </p>
      </div>
      <div className="flex w-full flex-col gap-2">
        <form action={restoreAccount}>
          <Button type="submit" variant="primary" className="w-full">
            Restore account
          </Button>
        </form>
        <form action={signOutDeleted}>
          <Button type="submit" variant="ghost" className="w-full">
            Sign out
          </Button>
        </form>
      </div>
    </>
  )
}

/** AC-15: a deleted account that signs in again within 30 days lands here. */
export default function RestorePage() {
  return (
    <Suspense fallback={<p className="text-sm text-ink-muted">Loading…</p>}>
      <Gate />
    </Suspense>
  )
}
