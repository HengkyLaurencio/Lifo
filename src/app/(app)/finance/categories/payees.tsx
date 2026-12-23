"use client"

import { MoreHorizontalIcon } from "lucide-react"
import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { deletePayee, renamePayee } from "../actions"
import { useAction } from "../finance-client"

type Payee = { id: string; name: string; uses: number }

/** FN-17: fix or remove the payees saved from transactions. */
export function PayeeManager({ payees }: { payees: Payee[] }) {
  const [open, setOpen] = useState<{ payee: Payee; mode: "rename" | "delete" } | null>(null)
  const [name, setName] = useState("")
  const [pending, run] = useAction()
  const show = (payee: Payee, mode: "rename" | "delete") => (setName(payee.name), setOpen({ payee, mode }))
  const close = () => setOpen(null)
  if (!payees.length) return null
  const taken = open && payees.some((p) => p.id !== open.payee.id && p.name.toLowerCase() === name.trim().toLowerCase())
  return (
    <section aria-label="Payees" className="flex flex-col rounded-lg bg-surface px-5 py-3 shadow-card">
      <h2 className="py-2 text-base leading-6 font-bold">Payees</h2>
      <ul>
        {payees.map((p) => (
          <li key={p.id} className="flex items-center gap-3 py-2.5 [&+&]:border-t [&+&]:border-line">
            <span className="min-w-0 flex-1 truncate text-[15px] font-semibold">{p.name}</span>
            <span className="text-[13px] text-ink-muted tabular-nums">{p.uses ? `${p.uses} used` : ""}</span>
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button variant="ghost" size="icon" aria-label={`${p.name} options`} disabled={pending} />}>
                <MoreHorizontalIcon />
              </DropdownMenuTrigger>
              <DropdownMenuContent className="w-44">
                <DropdownMenuItem onClick={() => show(p, "rename")}>Rename</DropdownMenuItem>
                <DropdownMenuItem onClick={() => show(p, "delete")}>Delete</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </li>
        ))}
      </ul>
      <Dialog open={!!open} onOpenChange={(o) => !o && close()}>
        <DialogContent>
          <DialogTitle className="text-xl leading-7 font-bold">{open?.mode === "delete" ? "Delete this payee?" : "Rename payee"}</DialogTitle>
          {open?.mode === "delete" ? (
            <>
              <DialogDescription>
                {open.payee.uses ? `${open.payee.name} is removed from ${open.payee.uses} ${open.payee.uses === 1 ? "transaction" : "transactions"}. The transactions stay. ` : ""}
                This can&apos;t be undone.
              </DialogDescription>
              <Button variant="destructive" className="self-end" disabled={pending} onClick={() => run(() => deletePayee(open.payee.id), "Payee deleted", close)}>
                Delete
              </Button>
            </>
          ) : (
            open && (
              <form
                className="flex flex-col gap-3"
                onSubmit={(e) => {
                  e.preventDefault()
                  run(() => renamePayee(open.payee.id, name), taken ? "Payees merged" : "Payee renamed", close)
                }}
              >
                <Input aria-label="Payee name" value={name} maxLength={80} autoFocus onChange={(e) => setName(e.target.value)} />
                <DialogDescription>{taken ? "You already have this payee. Their transactions will be merged. This can't be undone." : "Changes the name on all of its transactions."}</DialogDescription>
                <Button type="submit" variant="primary" className="self-end" disabled={pending || !name.trim() || name.trim() === open.payee.name}>
                  {taken ? "Merge" : "Save"}
                </Button>
              </form>
            )
          )}
        </DialogContent>
      </Dialog>
    </section>
  )
}
