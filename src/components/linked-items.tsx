"use client"

import { LinkIcon, XIcon } from "lucide-react"
import Link from "next/link"
import { useEffect, useState } from "react"
import { toast } from "sonner"
import { undoAction, useActionTransition } from "@/components/use-action-transition"
import { fieldLabel } from "@/components/form"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import type { LinkKind } from "@/db/schema/links"
import { type Linked, linkItems, linkSearch, linksOf, type Ref, unlinkItems } from "@/app/(app)/links-actions"

/** CX-09: the "Linked" block of a detail view, with the "Link item" search dialog. */
export function LinkedItems({ kind, id }: { kind: LinkKind; id: string }) {
  const self: Ref = { kind, id }
  const [items, setItems] = useState<Linked[] | null>(null)
  const [picking, setPicking] = useState(false)
  const [pending, start] = useActionTransition()
  const load = () => linksOf(kind, id).then(setItems, () => setItems([]))
  useEffect(() => {
    let live = true
    linksOf(kind, id).then(
      (r) => live && setItems(r),
      () => live && setItems([]),
    )
    return () => void (live = false)
  }, [kind, id])

  const unlink = (o: Linked) =>
    start(async () => {
      const r = await unlinkItems(self, o)
      if (!r.ok) return void toast.error(r.error)
      await load()
      toast("Link removed", {
        duration: 5000,
        action: { label: "Undo", onClick: () => undoAction(() => linkItems(self, o).then(load)) },
      })
    })

  return (
    <div className="flex flex-col gap-1.5">
      <span className={fieldLabel}>Linked</span>
      {items === null ? (
        <p className="text-sm text-ink-muted">Loading…</p>
      ) : (
        items.length > 0 && (
          <ul className="flex flex-col" aria-label="Linked items">
            {items.map((o) => (
              <li key={`${o.kind}:${o.id}`} className="flex min-h-11 items-center gap-2">
                <Link href={o.href} className="min-w-0 flex-1 text-sm">
                  <span className="block truncate font-semibold text-brand-ink hover:underline">{o.title}</span>
                  <span className="block truncate text-xs text-ink-muted">{o.meta}</span>
                </Link>
                <Button type="button" variant="ghost" size="icon" aria-label={`Unlink ${o.title}`} disabled={pending} onClick={() => unlink(o)}>
                  <XIcon />
                </Button>
              </li>
            ))}
          </ul>
        )
      )}
      <Button type="button" variant="ghost" size="sm" className="self-start" onClick={() => setPicking(true)}>
        <LinkIcon /> Link item
      </Button>
      {picking && (
        <LinkDialog
          onClose={() => setPicking(false)}
          exclude={[self, ...(items ?? [])]}
          onPick={(o) =>
            start(async () => {
              const r = await linkItems(self, o)
              if (!r.ok) return void toast.error(r.error)
              setPicking(false)
              await load()
              toast.success(`Linked to ${o.title}`)
            })
          }
        />
      )}
    </div>
  )
}

function LinkDialog({ onClose, onPick, exclude }: { onClose: () => void; onPick: (o: Ref & { title: string }) => void; exclude: Ref[] }) {
  const [q, setQ] = useState("")
  const [hits, setHits] = useState<Awaited<ReturnType<typeof linkSearch>>>([])
  useEffect(() => {
    let live = true
    const t = setTimeout(() => linkSearch(q).then((r) => live && setHits(r), () => {}), 250)
    return () => {
      live = false
      clearTimeout(t)
    }
  }, [q])
  const shown = q.trim().length < 2 ? [] : hits.filter((h) => !exclude.some((e) => e.kind === h.kind && e.id === h.id))
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[80dvh] overflow-y-auto">
        <DialogTitle className="text-xl leading-7 font-bold">Link item</DialogTitle>
        <DialogDescription className="text-sm text-ink-muted">Find a task, event, note, transaction or bill.</DialogDescription>
        <Input autoFocus aria-label="Search items to link" placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} />
        <ul className="flex flex-col" aria-label="Results">
          {shown.map((h) => (
            <li key={`${h.kind}:${h.id}`}>
              <button type="button" onClick={() => onPick(h)} className="flex min-h-12 w-full flex-col justify-center rounded-sm px-2 text-left hover:bg-sunken">
                <span className="truncate text-sm font-semibold">{h.title}</span>
                <span className="truncate text-xs text-ink-muted capitalize">
                  {h.kind}
                  {h.meta && ` · ${h.meta}`}
                </span>
              </button>
            </li>
          ))}
          {q.trim().length >= 2 && !shown.length && <li className="py-3 text-sm text-ink-muted">No matches.</li>}
        </ul>
      </DialogContent>
    </Dialog>
  )
}
