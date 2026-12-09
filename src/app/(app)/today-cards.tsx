"use client"

import { ChevronDownIcon, ChevronUpIcon, LayoutGridIcon } from "lucide-react"
import { type ReactNode, useState } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Switch } from "@/components/ui/switch"
import { moveItem } from "@/lib/todo"
import { cn } from "@/lib/utils"
import { saveTodayLayout } from "./today-actions"

export type TodayCard = { id: string; label: string; node: ReactNode; wide?: boolean }
type Layout = { main: string[]; side: string[]; hidden: string[] }


/** Saved order first, then any card the saved layout doesn't know yet (new cards show up). */
function ordered(cards: TodayCard[], saved: string[] | undefined) {
  const ids = cards.map((c) => c.id)
  return [...(saved ?? []).filter((id) => ids.includes(id)), ...ids.filter((id) => !saved?.includes(id))]
}

/** TY-10: the user hides or reorders the Today cards (per column, so the layout keeps its shape); saved to the account. */
export function TodayCards({ main, side, saved: initial }: { main: TodayCard[]; side: TodayCard[]; saved: Layout | null }) {
  const [saved, setSaved] = useState<Partial<Layout>>(initial ?? {})
  const [open, setOpen] = useState(false)
  const layout: Layout = { main: ordered(main, saved.main), side: ordered(side, saved.side), hidden: saved.hidden ?? [] }
  const save = (next: Layout | null) => {
    setSaved(next ?? {})
    void saveTodayLayout(next).then(
      (r) => r.ok || toast.error(r.error),
      () => toast.error("Couldn't save the layout"),
    )
  }
  const byId = new Map([...main, ...side].map((c) => [c.id, c]))
  const shown = (ids: string[]) => ids.filter((id) => !layout.hidden.includes(id)).map((id) => byId.get(id)!)

  return (
    <>
      <div className="grid grid-cols-1 gap-4 md:gap-6 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start">
        <div className="grid grid-cols-1 min-w-0 gap-4 md:gap-6 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
          {shown(layout.main).map((c) => (
            <div key={c.id} className={cn("min-w-0", c.wide && "xl:col-span-2")}>
              {c.node}
            </div>
          ))}
        </div>
        <aside aria-label="Money, agenda and bills" className="flex min-w-0 flex-col gap-4 md:gap-6">
          {shown(layout.side).map((c) => (
            <div key={c.id} className="min-w-0">
              {c.node}
            </div>
          ))}
        </aside>
      </div>
      <Button variant="ghost" size="sm" className="self-center" onClick={() => setOpen(true)}>
        <LayoutGridIcon /> Arrange cards
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto">
          <DialogTitle className="text-xl leading-7 font-bold">Arrange cards</DialogTitle>
          <DialogDescription className="text-sm text-ink-muted">Show, hide and reorder the cards on Today. Saved to your account.</DialogDescription>
          {(["main", "side"] as const).map((col) => (
            <ul key={col} aria-label={col === "main" ? "Main column" : "Side column"} className="flex flex-col">
              {layout[col].map((id, i) => {
                const c = byId.get(id)!
                const move = (by: number) => save({ ...layout, [col]: moveItem(layout[col], i, i + by) })
                return (
                  <li key={id} className="flex min-h-12 items-center gap-2 border-b border-line last:border-0">
                    <span id={`card-${id}`} className="flex-1 text-sm font-semibold">
                      {c.label}
                    </span>
                    <Button variant="ghost" size="icon" aria-label={`Move ${c.label} up`} disabled={i === 0} onClick={() => move(-1)}>
                      <ChevronUpIcon />
                    </Button>
                    <Button variant="ghost" size="icon" aria-label={`Move ${c.label} down`} disabled={i === layout[col].length - 1} onClick={() => move(1)}>
                      <ChevronDownIcon />
                    </Button>
                    <Switch
                      aria-labelledby={`card-${id}`}
                      checked={!layout.hidden.includes(id)}
                      onCheckedChange={(on) =>
                        save({ ...layout, hidden: on ? layout.hidden.filter((h) => h !== id) : [...layout.hidden, id] })
                      }
                    />
                  </li>
                )
              })}
            </ul>
          ))}
          <Button variant="ghost" className="self-start" onClick={() => save(null)}>
            Reset to default
          </Button>
        </DialogContent>
      </Dialog>
    </>
  )
}
