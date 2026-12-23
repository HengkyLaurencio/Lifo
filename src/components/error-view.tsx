"use client"

import { CloudAlertIcon } from "lucide-react"
import Link from "next/link"
import { useEffect } from "react"
import { EmptyState } from "@/components/empty-state"
import { Button, buttonVariants } from "@/components/ui/button"

/** Shown by the error.tsx files when a page can't render; drafts and queued items stay on the device. */
export function ErrorView({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => console.error(error), [error])
  return (
    <div role="alert" className="m-auto w-full max-w-sm rounded-lg bg-surface shadow-card">
      <EmptyState
        icon={CloudAlertIcon}
        tone="peach"
        title="This page couldn't load"
        text="Your data is safe. Check your connection and try again."
        action={
          <div className="flex gap-2">
            <Button variant="primary" onClick={() => retry()}>
              Try again
            </Button>
            <Link href="/" className={buttonVariants({ variant: "ghost" })}>
              Go to Today
            </Link>
          </div>
        }
      />
    </div>
  )
}
