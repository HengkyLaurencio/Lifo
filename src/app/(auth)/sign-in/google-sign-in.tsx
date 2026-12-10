"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { authClient } from "@/lib/auth-client"

export function GoogleSignIn({ label = "Sign in with Google", callbackURL = "/" }: { label?: string; callbackURL?: string }) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string>()
  return (
    <div className="flex w-full flex-col gap-2">
      <Button
        variant="primary"
        className="w-full"
        disabled={pending}
        onClick={async () => {
          setPending(true)
          setError(undefined)
          const { error } = await authClient.signIn.social({ provider: "google", callbackURL, errorCallbackURL: "/sign-in" })
          if (error) {
            setPending(false)
            setError("Couldn't open Google. Try again in a moment.")
            console.error("Google sign-in failed:", error)
          }
        }}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true" className="size-5">
          <path
            fill="currentColor"
            d="M21.35 11.1H12v2.98h5.35c-.23 1.4-1.66 4.1-5.35 4.1a5.95 5.95 0 0 1 0-11.9c1.85 0 3.08.79 3.79 1.47l2.58-2.49A9.37 9.37 0 0 0 12 2.6a9.4 9.4 0 1 0 0 18.8c5.42 0 9.02-3.81 9.02-9.18 0-.62-.07-1.09-.15-1.56Z"
          />
        </svg>
        {pending ? "Opening Google…" : label}
      </Button>
      <p role="alert" className="min-h-5 text-sm text-negative">
        {error}
      </p>
    </div>
  )
}
