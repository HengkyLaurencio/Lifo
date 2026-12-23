"use client"

import { ErrorView } from "@/components/error-view"

/** Sign-in, PIN and the app shell itself: outside the app's layout, so it fills the screen. */
export default function RootError(props: { error: unknown; retry: () => void }) {
  return (
    <main className="flex min-h-dvh p-4">
      <ErrorView {...props} />
    </main>
  )
}
