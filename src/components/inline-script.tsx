"use client"

/** Runs while the HTML is parsed, before the first paint. The type switch keeps React from warning about a script it would not run. */
export function InlineScript({ html }: { html: string }) {
  return <script type={typeof window === "undefined" ? "text/javascript" : "text/plain"} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: html }} />
}
