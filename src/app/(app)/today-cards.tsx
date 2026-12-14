"use client"

import { ChevronDownIcon, ChevronUpIcon, LayoutGridIcon, XIcon } from "lucide-react"
import { type ReactNode, useState } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Switch } from "@/components/ui/switch"
import { moveItem } from "@/lib/todo"
import { cn } from "@/lib/utils"
import { saveTodayLayout } from "./today-actions"

/** `order`: the card's place on phones, where both columns become one list (TY-10: fixed order there). */
/** `dismissible`: an X on the card hides it (same as switching it off in Arrange cards). */
export type TodayCard = { id: string; label: string; node: ReactNode; wide?: boolean; order?: number; dismissible?: boolean }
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
  const hide = (c: TodayCard) => {
    save({ ...layout, hidden: [...layout.hidden, c.id] })
    toast(`${c.label} hidden`, { duration: 5000, action: { label: "Undo", onClick: () => save({ ...layout }) } })
  }
  const card = (c: TodayCard) =>
    c.dismissible ? (
      <div className="relative">
        {c.node}
        <Button variant="ghost" size="icon" aria-label={`Hide ${c.label}`} className="absolute top-3 right-3" onClick={() => hide(c)}>
          <XIcon />
        </Button>
      </div>
    ) : (
      c.node
    )

  return (
    <>
      <div className="flex flex-col gap-4 md:gap-6 lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
        <div className="contents lg:grid lg:min-w-0 lg:grid-cols-1 lg:gap-6 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] xl:items-start">
          {shown(layout.main).map((c) => (
            <div key={c.id} style={{ "--o": c.order ?? 9 } as React.CSSProperties} className={cn("min-w-0 max-lg:order-(--o)", c.wide && "xl:col-span-2")}>
              {card(c)}
            </div>
          ))}
        </div>
        <aside aria-label="Money, goal and coming up" className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-6">
          {shown(layout.side).map((c) => (
            <div key={c.id} style={{ "--o": c.order ?? 9 } as React.CSSProperties} className="min-w-0 max-lg:order-(--o)">
              {card(c)}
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
