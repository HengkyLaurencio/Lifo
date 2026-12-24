import type { Metadata } from "next"
import Link from "next/link"
import { Suspense } from "react"
import { GoogleSignIn } from "./google-sign-in"

// Every page reads the signed-in user's data on each request, so navigations wait on the server by design.
export const instant = false

export const metadata: Metadata = { title: "Sign in · Lifo" }

/** After AC-15 deletion, or a sign-in the OAuth callback refused (e.g. not on the whitelist). */
async function SignInNotice({ searchParams }: { searchParams: PageProps<"/sign-in">["searchParams"] }) {
  const { deleted, error } = await searchParams
  const text =
    error === "NOT_ALLOWED"
      ? "This Google account isn't allowed to use Lifo."
      : error
        ? "Sign-in didn't finish. Try again."
        : deleted === "1"
          ? "Your account is deleted and every device is signed out. It will be erased in 30 days; sign in before then to restore it."
          : null
  if (!text) return null
  return (
    <p role="status" className="rounded-md bg-sunken px-4 py-3 text-left text-sm">
      {text}
    </p>
  )
}

export default function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 className="font-display text-[30px] leading-[34px] font-light tracking-[-0.04em]">Sign in to Lifo</h1>
        <p className="text-sm text-ink-muted">Tasks, agenda, money, subscriptions and notes on one screen.</p>
      </div>
      <Suspense>
        <SignInNotice searchParams={searchParams} />
      </Suspense>
      <GoogleSignIn />
      <Link href="/privacy" className="tap relative text-sm text-ink-muted hover:underline">
        Privacy policy
      </Link>
    </>
  )
}
