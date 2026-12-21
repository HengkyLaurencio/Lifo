import { useEffect } from "react"
import type { WidgetOf } from "../settings"
import { get, useStore } from "../store"

const linkWidgets = () => get().settings.widgets.filter((w) => w.type === "links")

/** Keys 1–9 open the first nine links of the page, unless something is being typed. */
function openByKey(e: KeyboardEvent) {
  const t = e.target as HTMLElement
  if (e.ctrlKey || e.metaKey || e.altKey || !/^[1-9]$/.test(e.key) || t.closest("input, textarea, select, [role=dialog]")) return
  const link = linkWidgets().flatMap((w) => w.links)[Number(e.key) - 1]
  if (link) location.assign(link.url)
}

const icon = (url: string) => chrome.runtime.getURL(`/_favicon/?pageUrl=${encodeURIComponent(url)}&size=32`)
const SIZE = { s: "gap-x-4 text-sm", m: "gap-x-6", l: "gap-x-8 text-lg" }

export function Links({ w }: { w: WidgetOf<"links"> }) {
  useStore() // the key numbers depend on the link widgets before this one
  const before = linkWidgets().slice(0, linkWidgets().findIndex((x) => x.id === w.id))
  const first = before.flatMap((x) => x.links).length
  const main = !before.length
  useEffect(() => {
    if (!main) return
    document.addEventListener("keydown", openByKey)
    return () => document.removeEventListener("keydown", openByKey)
  }, [main])

  if (!w.links.length) return <p className="text-sm">Add your quick links in settings.</p>
  return (
    <nav aria-label="Quick links">
      <ul className={`flex flex-wrap items-center justify-center ${SIZE[w.size]}`}>
        {w.links.map((l, i) => (
          <li key={i}>
            <a href={l.url} title={first + i < 9 ? `Key ${first + i + 1}` : undefined} className="flex h-11 items-center gap-2 hover:underline">
              {/* eslint-disable-next-line @next/next/no-img-element -- not a Next.js page */}
              <img src={icon(l.url)} alt="" className="size-5" />
              {l.name || new URL(l.url).hostname.replace(/^www\./, "")}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  )
}
