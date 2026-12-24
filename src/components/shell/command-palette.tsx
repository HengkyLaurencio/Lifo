"use client"

import { SearchIcon } from "lucide-react"
import { useRouter } from "next/navigation"
import { useEffect, useRef, useState } from "react"
import { toast } from "sonner"
import { moveToTomorrow } from "@/app/(app)/todo/actions"
import { undoAction, useActionTransition } from "@/components/use-action-transition"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { cn } from "@/lib/utils"
import { FINANCE_NAV, NAV } from "./nav-items"
import { paletteSearch } from "./palette-actions"
import { OPEN_ASSISTANT } from "./assistant-panel"
import { ADD_EVENT } from "./quick-add"

type Item = { key: string; group: string; title: string; meta?: string; run: () => void | Promise<void> }

const SHORTCUTS = [
  ["N", "New task"],
  ["T", "Log transaction"],
  ["E", "New event"],
  ["W", "Write note"],
  ["/", "Search"],
  ["Ctrl/⌘ K", "Command palette"],
  ["?", "This list"],
] as const

/** The search buttons open the palette with this window event. */
export const OPEN_PALETTE = "lifo:palette"
export function PaletteButton(props: Omit<React.ComponentProps<"button">, "type" | "onClick">) {
  return <button type="button" onClick={() => window.dispatchEvent(new Event(OPEN_PALETTE))} {...props} />
}

/** Typing in a field (or with a modifier other than Ctrl/⌘+K) never triggers a shortcut. */
const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))

/** AC-19 command palette (Ctrl/⌘+K) and AC-20 keyboard shortcuts; desktop keyboards only, but harmless elsewhere. */
export function CommandPalette() {
  const [open, setOpen] = useState(false)
  const [help, setHelp] = useState(false)
  const [q, setQ] = useState("")
  const [hits, setHits] = useState<Item[]>([])
  const [active, setActive] = useState(0)
  const [, start] = useActionTransition()
  const router = useRouter()
  const seq = useRef(0)
  const add = (detail: string) => void window.dispatchEvent(new CustomEvent(ADD_EVENT, { detail }))
  const go = (href: string) => router.push(href)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault()
        setOpen((o) => !o)
        return
      }
      if (e.ctrlKey || e.metaKey || e.altKey || typing(e.target) || document.querySelector("[role=dialog]")) return
      const k = e.key
      const map: Record<string, () => void> = {
        n: () => add("task"),
        t: () => add("transaction"),
        e: () => add("event"),
        w: () => add("note"),
        "/": () => go("/search"),
        "?": () => setHelp(true),
      }
      const fn = map[k.length === 1 ? k.toLowerCase() : ""] ?? (k === "?" ? map["?"] : undefined)
      if (fn) {
        e.preventDefault()
        fn()
      }
    }
    const onOpen = () => setOpen(true)
    window.addEventListener("keydown", onKey)
    window.addEventListener(OPEN_PALETTE, onOpen)
    return () => {
      window.removeEventListener("keydown", onKey)
      window.removeEventListener(OPEN_PALETTE, onOpen)
    }
  })

  // AC-21: app-icon shortcuts open /?add=task|transaction|event; drop the param so a reload doesn't reopen it
  useEffect(() => {
    const u = new URL(location.href)
    const kind = u.searchParams.get("add")
    if (!kind || !["task", "transaction", "event", "note"].includes(kind)) return
    u.searchParams.delete("add")
    history.replaceState(history.state, "", u.pathname + u.search)
    setTimeout(() => add(kind), 0) // after QuickAdd's listener is attached; not cleared: dev Strict Mode re-runs effects
  }, [])

  // search after a short pause; stale answers are dropped
  useEffect(() => {
    const id = ++seq.current
    if (q.trim().length < 2) return
    const t = setTimeout(async () => {
      const r = await paletteSearch(q).catch(() => [])
      if (id === seq.current) setHits(r.map((h) => ({ key: h.key, group: h.group, title: h.title, meta: h.meta, run: () => go(h.href) })))
    }, 200)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `go` is stable enough; only the text matters
  }, [q])

  const needle = q.trim().toLowerCase()
  const match = (s: string) => !needle || s.toLowerCase().includes(needle)
  const actions: Item[] = [
    { key: "a:task", group: "Create", title: "New task", meta: "N", run: () => add("task") },
    { key: "a:tx", group: "Create", title: "Log transaction", meta: "T", run: () => add("transaction") },
    { key: "a:event", group: "Create", title: "New event", meta: "E", run: () => add("event") },
    { key: "a:note", group: "Create", title: "Write note", meta: "W", run: () => add("note") },
    {
      key: "a:tomorrow",
      group: "Create",
      title: "Move today's tasks to tomorrow",
      run: () =>
        start(async () => {
          const r = await moveToTomorrow()
          if (!r.ok) return void toast.error(r.error)
          const ids = r.ids ?? []
          toast(ids.length ? `${ids.length} moved to tomorrow` : "Nothing left for today", {
            action: ids.length ? { label: "Undo", onClick: () => undoAction(() => moveToTomorrow(ids)) } : undefined,
          })
        }),
    },
  ].filter((a) => match(a.title))
  const pages: Item[] = [
    ...NAV.map((n) => ({ key: `p:${n.href}`, group: "Jump to", title: n.label, run: () => go(n.href) })),
    { key: "p:/habits", group: "Jump to", title: "Habits", run: () => go("/habits") },
    { key: "p:/review", group: "Jump to", title: "Review your week", run: () => go("/review") },
    // without Overview: that is "Finance" above
    ...FINANCE_NAV.slice(1).map(({ href, label }) => ({
      key: `p:${href}`,
      group: "Jump to",
      title: label,
      meta: "Finance",
      run: () => go(href),
    })),
    { key: "p:/settings", group: "Jump to", title: "Settings", run: () => go("/settings") },
    { key: "p:/notifications", group: "Jump to", title: "Notifications", run: () => go("/notifications") },
    { key: "p:/trash", group: "Jump to", title: "Trash", run: () => go("/trash") },
  ].filter((p) => match(p.title))
  const ask: Item[] = q.trim() ? [{ key: "ai", group: "Ask AI", title: `Ask AI: “${q.trim()}”`, run: () => void window.dispatchEvent(new Event(OPEN_ASSISTANT)) }] : []
  const all: Item[] = needle.length >= 2 ? [{ key: "search", group: "Search", title: `All results for “${q.trim()}”`, run: () => go(`/search?q=${encodeURIComponent(q.trim())}`) }] : []
  const items = [...actions, ...pages, ...(needle.length >= 2 ? hits : []), ...all, ...ask]
  const pick = (i: Item) => {
    setOpen(false)
    setQ("")
    if (i.key === "ai") sessionStorage.setItem("lifo:assistant-draft", q.trim())
    void i.run()
  }

  return (
    <>
      <Dialog open={open} onOpenChange={(o) => (setOpen(o), o || setQ(""))}>
        <DialogContent className="gap-2 p-3 sm:max-w-lg">
          <DialogTitle className="sr-only">Command palette</DialogTitle>
          <DialogDescription className="sr-only">Search, run an action or go to a page</DialogDescription>
          <div className="flex items-center gap-2 border-b border-line px-2 pb-2">
            <SearchIcon className="size-5 text-ink-muted" aria-hidden="true" />
            <input
              autoFocus
              enterKeyHint="go"
              role="combobox"
              aria-expanded
              aria-controls="palette-list"
              aria-activedescendant={items[active] ? `pi-${active}` : undefined}
              aria-label="Search or run a command"
              placeholder="Search, run a command, or ask AI…"
              value={q}
              onChange={(e) => (setQ(e.target.value), setActive(0))}
              onKeyDown={(e) => {
                const step = { ArrowDown: 1, ArrowUp: -1 }[e.key]
                if (step) {
                  e.preventDefault()
                  setActive((a) => Math.min(Math.max(a + step, 0), items.length - 1))
                } else if (e.key === "Enter" && items[active]) {
                  e.preventDefault()
                  pick(items[active])
                }
              }}
              className="h-11 flex-1 bg-transparent text-[15px] outline-none placeholder:text-ink-muted"
            />
          </div>
          <ul id="palette-list" role="listbox" aria-label="Results" className="max-h-[60dvh] overflow-y-auto">
            {items.map((i, n) => (
              <li key={i.key} id={`pi-${n}`} role="option" aria-selected={n === active}>
                {(n === 0 || items[n - 1].group !== i.group) && <p className="px-2 pt-2 pb-1 text-xs font-semibold tracking-[.04em] text-ink-muted uppercase">{i.group}</p>}
                <button
                  type="button"
                  tabIndex={-1}
                  onMouseEnter={() => setActive(n)}
                  onClick={() => pick(i)}
                  className={cn("flex min-h-11 w-full items-center gap-3 rounded-sm px-2 text-left text-sm", n === active && "bg-sunken")}
                >
                  <span className="min-w-0 flex-1 truncate font-semibold">{i.title}</span>
                  {i.meta && <span className="truncate text-xs text-ink-muted">{i.meta}</span>}
                </button>
              </li>
            ))}
            {!items.length && <li className="px-2 py-6 text-center text-sm text-ink-muted">Nothing found</li>}
          </ul>
        </DialogContent>
      </Dialog>
      <Dialog open={help} onOpenChange={setHelp}>
        <DialogContent className="sm:max-w-sm">
          <DialogTitle className="text-xl leading-7 font-bold">Keyboard shortcuts</DialogTitle>
          <DialogDescription className="text-sm text-ink-muted">Not active while you type in a field.</DialogDescription>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
            {SHORTCUTS.map(([k, label]) => (
              <div key={k} className="contents">
                <dt>
                  <kbd className="rounded-sm border border-line bg-sunken px-2 py-0.5 font-mono text-xs">{k}</kbd>
                </dt>
                <dd>{label}</dd>
              </div>
            ))}
          </dl>
        </DialogContent>
      </Dialog>
    </>
  )
}
