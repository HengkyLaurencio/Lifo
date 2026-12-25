"use client"

import { ChevronDownIcon, ChevronUpIcon, LayoutGridIcon, XIcon } from "lucide-react"
import { type ReactNode, useState } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Switch } from "@/components/ui/switch"
import { useActionTransition } from "@/components/use-action-transition"
import { cardOrder } from "@/lib/today"
import { moveItem } from "@/lib/todo"
import { cn } from "@/lib/utils"
import { cardGrid, onGround } from "./today-styles"
import { saveTodayLayout } from "./today-actions"

/**
 * `order`: the card's place on phones (TY-10: fixed order there). `span`: how many of the three desktop columns it takes.
 * `dismissible`: an X on the card hides it (same as switching it off in Arrange cards).
 */
export type TodayCard = { id: string; label: string; node: ReactNode; span?: 2 | 3; order: number; dismissible?: boolean }
type Layout = { main: string[]; side: string[]; hidden: string[] }

/** TY-10: the user hides or reorders the Today cards; saved to the account. */
export function TodayCards({ cards, saved: initial, children }: { cards: TodayCard[]; saved: Layout | null; children?: ReactNode }) {
  const [saved, setSaved] = useState(initial)
  const [open, setOpen] = useState(false)
  const [, start] = useActionTransition()
  const layout: Layout = { main: cardOrder(cards.map((c) => c.id), saved), side: [], hidden: saved?.hidden ?? [] }
  const save = (next: Layout | null) => {
    setSaved(next)
    start(async () => {
      const r = await saveTodayLayout(next)
      if (!r.ok) toast.error(r.error)
    })
  }
  const byId = new Map(cards.map((c) => [c.id, c]))
  const hide = (c: TodayCard) => {
    save({ ...layout, hidden: [...layout.hidden, c.id] })
    toast(`${c.label} hidden`, { duration: 5000, action: { label: "Undo", onClick: () => save({ ...layout }) } })
  }
  const card = (c: TodayCard) =>
    c.dismissible ? (
      <div className="relative h-full">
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
      <div className={cardGrid}>
        {layout.main
          .filter((id) => !layout.hidden.includes(id))
          .map((id) => byId.get(id)!)
          .map((c) => (
            <div
              key={c.id}
              style={{ "--o": c.order } as React.CSSProperties}
              className={cn("min-w-0 max-md:order-(--o)", c.span && "md:col-span-2", c.span === 3 && "lg:col-span-3", c.id === "goal" && "md:max-lg:self-start")}
            >
              {card(c)}
            </div>
          ))}
      </div>
      <div className="flex justify-center gap-2">
        {children}
        <Button variant="ghost" size="sm" className={onGround} onClick={() => setOpen(true)}>
          <LayoutGridIcon /> Arrange cards
        </Button>
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto">
          <DialogTitle className="text-xl leading-7 font-bold">Arrange cards</DialogTitle>
          <DialogDescription className="text-sm text-ink-muted">Show, hide and reorder the cards on Today. Phones keep their own order. Saved to your account.</DialogDescription>
          <ul aria-label="Cards" className="flex flex-col">
            {layout.main.map((id, i) => {
              const c = byId.get(id)!
              const move = (by: number) => save({ ...layout, main: moveItem(layout.main, i, i + by) })
              return (
                <li key={id} className="flex min-h-12 items-center gap-2 border-b border-line last:border-0">
                  <span id={`card-${id}`} className="flex-1 text-sm font-semibold">
                    {c.label}
                  </span>
                  <Button variant="ghost" size="icon" aria-label={`Move ${c.label} up`} disabled={i === 0} onClick={() => move(-1)}>
                    <ChevronUpIcon />
                  </Button>
                  <Button variant="ghost" size="icon" aria-label={`Move ${c.label} down`} disabled={i === layout.main.length - 1} onClick={() => move(1)}>
                    <ChevronDownIcon />
                  </Button>
                  <Switch
                    aria-labelledby={`card-${id}`}
                    checked={!layout.hidden.includes(id)}
                    onCheckedChange={(on) => save({ ...layout, hidden: on ? layout.hidden.filter((h) => h !== id) : [...layout.hidden, id] })}
                  />
                </li>
              )
            })}
          </ul>
          <Button variant="ghost" className="self-start" onClick={() => save(null)}>
            Reset to default
          </Button>
        </DialogContent>
      </Dialog>
    </>
  )
}
