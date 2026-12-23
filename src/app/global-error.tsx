"use client"

import { useEffect } from "react"
import "./globals.css"

/** The root layout itself failed: no theme, fonts or toasts here, so it stays plain. */
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => console.error(error), [error])
  return (
    <html lang="en">
      <body className="grid min-h-dvh place-items-center bg-canvas p-4 text-ink">
        <title>Something went wrong · Lifo</title>
        <main role="alert" className="flex max-w-sm flex-col items-center gap-4 rounded-lg bg-surface p-6 text-center shadow-card">
          <h1 className="text-base leading-6 font-bold">Lifo couldn&apos;t load</h1>
          <p className="text-sm text-ink-muted">Your data is safe. Check your connection and try again.</p>
          <button type="button" onClick={() => retry()} className="min-h-11 rounded-full bg-action px-5 text-sm font-semibold text-on-action">
            Try again
          </button>
        </main>
      </body>
    </html>
  )
}
