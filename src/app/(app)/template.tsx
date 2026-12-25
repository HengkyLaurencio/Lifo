import { ViewTransition } from "react"

/**
 * Remounts on every navigation. The old page fades out, the new one fades up; the loading skeleton
 * handing over to the page crossfades and morphs height instead of jumping. A save's refresh does not
 * animate (type "save", use-action-transition.ts): the page takes no presses during a transition.
 */
export default function Template({ children }: { children: React.ReactNode }) {
  return (
    <ViewTransition enter="vt-page-in" exit="vt-page-out" update={{ save: "none", default: "vt-fade" }} default="none">
      <div className="flex flex-1 flex-col gap-4">{children}</div>
    </ViewTransition>
  )
}
