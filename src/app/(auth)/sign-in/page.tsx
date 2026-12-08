import type { Metadata } from "next"
import { GoogleSignIn } from "./google-sign-in"

export const metadata: Metadata = { title: "Sign in · Lifo" }

export default function SignInPage() {
  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 className="font-display text-[30px] leading-[34px] font-bold tracking-[-0.03em]">Sign in to Lifo</h1>
        <p className="text-sm text-ink-muted">Tasks, agenda, money, subscriptions and notes on one screen.</p>
      </div>
      <GoogleSignIn />
    </>
  )
}
