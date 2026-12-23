"use client"

import { DownloadIcon, Trash2Icon } from "lucide-react"
import { useRouter } from "next/navigation"
import { useState } from "react"
import { toast } from "sonner"
import { useActionTransition } from "@/components/use-action-transition"
import { PinInput } from "@/components/pin-input"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { authClient } from "@/lib/auth-client"
import { requestAccountDeletion } from "./actions"
import { hint } from "@/components/form"


/** AC-14: the PIN unlocks a ZIP download (data.json + CSV per module). */
export function ExportData() {
  const [open, setOpen] = useState(false)
  const [value, setValue] = useState("")
  const [error, setError] = useState<string>()
  const [pending, start] = useActionTransition()
  const router = useRouter()

  const submit = (pin: string) =>
    start(async () => {
      setValue("")
      const res = await fetch("/api/export", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pin }) })
      if (!res.ok) {
        const r = (await res.json().catch(() => ({}))) as { error?: string; signedOut?: boolean }
        if (r.signedOut) return router.replace("/sign-in")
        return setError(r.error ?? "Export failed. Try again.")
      }
      const url = URL.createObjectURL(await res.blob())
      const a = document.createElement("a")
      a.href = url
      a.download = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? "lifo-export.zip"
      a.click()
      URL.revokeObjectURL(url)
      setOpen(false)
      toast.success("Export downloaded")
    })

  return (
    <div className="flex flex-wrap items-center gap-3">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">Export your data</p>
        <p className={hint}>A ZIP with everything as JSON, plus a CSV per module.</p>
      </div>
      <Dialog open={open} onOpenChange={(o) => (setOpen(o), setError(undefined), setValue(""))}>
        <DialogTrigger render={<Button />}>
          <DownloadIcon /> Export
        </DialogTrigger>
        <DialogContent className="flex flex-col items-center gap-5 text-center">
          <DialogTitle className="font-display text-2xl font-light tracking-[-0.02em]">Enter your PIN</DialogTitle>
          <DialogDescription className="text-sm text-ink-muted">Your export contains all your data. Keep the file safe.</DialogDescription>
          <PinInput label="PIN" value={value} onChange={setValue} onComplete={submit} error={error} disabled={pending} />
        </DialogContent>
      </Dialog>
    </div>
  )
}

/** AC-15: PIN, then a fresh Google sign-in deletes the account (restorable for 30 days). */
export function DeleteAccount() {
  const [open, setOpen] = useState(false)
  const [value, setValue] = useState("")
  const [error, setError] = useState<string>()
  const [pending, start] = useActionTransition()
  const router = useRouter()

  const submit = (pin: string) =>
    start(async () => {
      setValue("")
      const r = await requestAccountDeletion(pin)
      if (!r.ok) return r.signedOut ? router.replace("/sign-in") : setError(r.error)
      const { error } = await authClient.signIn.social({ provider: "google", callbackURL: "/sign-in?deleted=1" })
      if (error) setError("Google sign-in didn't start. Try again.")
    })

  return (
    <div className="flex flex-wrap items-center gap-3">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">Delete account</p>
        <p className={hint}>Signs out every device. Your data is erased 30 days later unless you sign in again.</p>
      </div>
      <Dialog open={open} onOpenChange={(o) => (setOpen(o), setError(undefined), setValue(""))}>
        <DialogTrigger render={<Button variant="destructive" />}>
          <Trash2Icon /> Delete
        </DialogTrigger>
        <DialogContent className="flex flex-col items-center gap-5 text-center">
          <DialogTitle className="font-display text-2xl font-light tracking-[-0.02em]">Delete your account?</DialogTitle>
          <DialogDescription className="text-sm text-ink-muted">
            Enter your PIN, then confirm with Google. Every device is signed out and your data is erased for good after 30 days.
          </DialogDescription>
          <PinInput label="PIN" value={value} onChange={setValue} onComplete={submit} error={error} disabled={pending} />
        </DialogContent>
      </Dialog>
    </div>
  )
}
