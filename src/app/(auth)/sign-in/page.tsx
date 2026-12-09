import type { Metadata } from "next"
import { Suspense } from "react"
import { GoogleSignIn } from "./google-sign-in"

// Every page reads the signed-in user's data on each request, so navigations wait on the server by design.
export const instant = false

export const metadata: Metadata = { title: "Sign in · Lifo" }

/** After AC-15: the deletion just happened in the sign-in hook. */
async function DeletedNotice({ searchParams }: { searchParams: PageProps<"/sign-in">["searchParams"] }) {
  if ((await searchParams).deleted !== "1") return null
  return (
    <p role="status" className="rounded-md bg-sunken px-4 py-3 text-left text-sm">
      Your account is deleted and every device is signed out. It will be erased in 30 days; sign in before then to restore it.
    </p>
  )
}

export default function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 className="font-display text-[30px] leading-[34px] font-bold tracking-[-0.03em]">Sign in to Lifo</h1>
        <p className="text-sm text-ink-muted">Tasks, agenda, money, subscriptions and notes on one screen.</p>
      </div>
      <Suspense>
        <DeletedNotice searchParams={searchParams} />
      </Suspense>
      <GoogleSignIn />
    </>
  )
}
