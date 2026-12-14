import { ViewTransition } from "react"

/**
 * Remounts on every navigation. The old page fades out, the new one fades up; the loading skeleton
 * handing over to the page (and server-action refreshes) crossfade and morph height instead of jumping.
 */
export default function Template({ children }: { children: React.ReactNode }) {
  return (
    <ViewTransition enter="vt-page-in" exit="vt-page-out" update="vt-fade" default="none">
      <div className="flex flex-1 flex-col gap-4 md:gap-6">{children}</div>
    </ViewTransition>
  )
}
