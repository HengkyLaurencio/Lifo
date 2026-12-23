"use client"

import { RotateCcwIcon, Trash2Icon } from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"
import { useActionTransition } from "@/components/use-action-transition"
import { Button } from "@/components/ui/button"
import { setTransactionDeleted } from "../finance/actions"
import { setNoteDeleted } from "../notes/actions"
import { setTaskDeleted } from "../todo/actions"
import { deleteForever } from "./actions"

const RESTORE = { task: setTaskDeleted, transaction: setTransactionDeleted, note: setNoteDeleted }

/** AC-23: one item in Trash; "Delete forever" asks once more inline. */
export function TrashItem({ kind, id, title, meta }: { kind: keyof typeof RESTORE; id: string; title: string; meta: string }) {
  const [sure, setSure] = useState(false)
  const [pending, start] = useActionTransition()
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, done: string) =>
    start(async () => {
      const r = await fn()
      if (r.ok) toast.success(done)
      else toast.error(r.error)
    })
  return (
    <li className="flex min-h-14 items-center gap-2 py-2 [&+&]:border-t [&+&]:border-line">
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] leading-[22px] font-semibold">{title}</span>
        <span className="block truncate text-[13px] leading-[18px] text-ink-muted">{meta}</span>
      </span>
      <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => RESTORE[kind](id, false), "Restored")}>
        <RotateCcwIcon /> Restore
      </Button>
      {sure ? (
        <Button size="sm" variant="destructive" disabled={pending} onClick={() => run(() => deleteForever(kind, id), "Deleted forever")} onBlur={() => setSure(false)} autoFocus>
          Delete forever?
        </Button>
      ) : (
        <Button size="sm" variant="ghost" aria-label={`Delete ${title} forever`} disabled={pending} onClick={() => setSure(true)}>
          <Trash2Icon />
        </Button>
      )}
    </li>
  )
}
