"use client"

import { DownloadIcon, Trash2Icon, UploadIcon } from "lucide-react"
import { useRouter } from "next/navigation"
import { useState } from "react"
import { toast } from "sonner"
import { useActionTransition } from "@/components/use-action-transition"
import { PinInput } from "@/components/pin-input"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { authClient } from "@/lib/auth-client"
import type { Photo, RestoreResult } from "@/lib/restore"
import { collect, MAX_BACKUP_GZIP, MAX_BACKUP_JSON, openZip, TooLargeError, type Zip } from "@/lib/unzip"
import { requestAccountDeletion } from "./actions"
import { fieldError, fieldLabel, hint } from "@/components/form"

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

const TOO_LARGE = "This backup is too large to restore: its data is over 4.4 MB compressed. Nothing was added."

/** data.json from the ZIP, gzipped for the server. Settings and history aren't restored, so they stay here. */
async function readBackup(file: File): Promise<{ zip: Zip; data: Blob }> {
  const zip = await openZip(file)
  const bytes = await zip.read("data.json", MAX_BACKUP_JSON)
  if (!bytes) throw new Error("No data.json")
  const json = JSON.parse(new TextDecoder().decode(bytes))
  delete json.settings
  const gzip = new Blob([JSON.stringify(json)]).stream().pipeThrough(new CompressionStream("gzip") as ReadableWritablePair<Uint8Array, Uint8Array>)
  return { zip, data: new Blob([(await collect(gzip, MAX_BACKUP_GZIP)) as BlobPart]) }
}

/** One photo from the ZIP to its row. False: it isn't in the ZIP, or Lifo doesn't take it. */
async function sendPhoto(zip: Zip, photo: Photo) {
  const path = `photos/${photo.kind === "note" ? "note_images" : "transactions"}/${photo.id}`
  const ext = ["jpg", "png", "webp"].find((e) => zip.has(`${path}.${e}`))
  const bytes = ext && (await zip.read(`${path}.${ext}`, 700_000).catch(() => null))
  if (!bytes) return false
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(new Blob([bytes as BlobPart], { type: `image/${ext === "jpg" ? "jpeg" : ext}` }))
  })
  const res = await fetch("/api/restore/photo", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ photo, dataUrl }) })
  return res.ok
}

const NAMES: Record<string, [one: string, many: string]> = {
  tasks: ["task", "tasks"],
  task_lists: ["list", "lists"],
  events: ["event", "events"],
  calendars: ["calendar", "calendars"],
  notes: ["note", "notes"],
  labels: ["label", "labels"],
  habits: ["habit", "habits"],
  habit_checks: ["habit check", "habit checks"],
  transactions: ["transaction", "transactions"],
  wallets: ["account", "accounts"],
  categories: ["category", "categories"],
  payees: ["payee", "payees"],
  budgets: ["budget", "budgets"],
  goals: ["goal", "goals"],
  debts: ["debt", "debts"],
  subscriptions: ["bill or recurring item", "bills and recurring items"],
  transaction_templates: ["template", "templates"],
  links: ["link", "links"],
}
const counted = (n: number, [one, many]: [string, string]) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`

/** What a restore will add, in words. Parts of an item (split parts, reminders) are counted as "details". */
function Preview({ result }: { result: RestoreResult }) {
  const all = Object.entries(result.tables)
  const sum = (k: "added" | "here" | "skipped", of = all) => of.reduce((n, [, c]) => n + c[k], 0)
  const details = sum("added", all.filter(([name]) => !NAMES[name]))
  const lines = [
    ...Object.entries(NAMES).flatMap(([name, words]) => (result.tables[name]?.added ? counted(result.tables[name].added, words) : [])),
    ...(details ? [counted(details, ["detail of these items", "details of these items"])] : []),
    ...(result.photos.length ? [counted(result.photos.length, ["photo", "photos"])] : []),
  ]
  return (
    <div className="flex w-full flex-col gap-3 text-left text-sm">
      {lines.length ? (
        <div>
          <p className="font-semibold">Will be added</p>
          <ul className="list-disc pl-5">
            {lines.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="font-semibold">Everything in this backup is already here.</p>
      )}
      {lines.length > 0 && sum("here") > 0 && <p>{sum("here").toLocaleString("en-US")} already here</p>}
      {sum("skipped") > 0 && <p>{sum("skipped").toLocaleString("en-US")} can&apos;t be restored, because something they belong to is missing or they are in another account.</p>}
      {result.google > 0 && <p className={hint}>{result.google.toLocaleString("en-US")} from Google Calendar are left out. Connect Google to see them again.</p>}
    </div>
  )
}

/** AC-29: pick the ZIP of an export → PIN → what would be added → Restore. Photos go one request each, after the data. */
export function RestoreData() {
  const [open, setOpen] = useState(false)
  const [backup, setBackup] = useState<{ zip: Zip; data: Blob }>()
  const [value, setValue] = useState("")
  // typed once: the preview and the restore both need it
  const [pin, setPin] = useState("")
  const [preview, setPreview] = useState<RestoreResult>()
  const [progress, setProgress] = useState<string>()
  const [error, setError] = useState<string>()
  const [pending, start] = useActionTransition()
  const router = useRouter()

  const reset = () => {
    setBackup(undefined)
    setValue("")
    setPin("")
    setPreview(undefined)
    setProgress(undefined)
    setError(undefined)
  }

  const pick = (file: File | undefined) =>
    file &&
    start(async () => {
      setError(undefined)
      try {
        setBackup(await readBackup(file))
      } catch (e) {
        setError(e instanceof TooLargeError ? TOO_LARGE : "This file can't be read. Pick the ZIP that Export downloaded.")
      }
    })

  const send = async (pin: string, dryRun: boolean) => {
    const body = new FormData()
    body.set("pin", pin)
    body.set("dryRun", String(dryRun))
    body.set("data", backup!.data)
    const res = await fetch("/api/restore", { method: "POST", body })
    const r = (await res.json().catch(() => ({}))) as RestoreResult & { error?: string; signedOut?: boolean }
    if (res.ok) return r
    if (r.signedOut) router.replace("/sign-in")
    else setError(r.error ?? "Restore failed. Try again.")
  }

  const check = (typed: string) =>
    start(async () => {
      setValue("")
      setError(undefined)
      const r = await send(typed, true)
      if (!r) return
      setPin(typed)
      setPreview(r)
    })

  const restore = () =>
    start(async () => {
      setError(undefined)
      const r = await send(pin, false)
      if (!r) return
      const left: Photo[] = []
      try {
        for (const [i, photo] of r.photos.entries()) {
          setProgress(`Adding photo ${i + 1} of ${r.photos.length}`)
          // without a connection the rest would fail too
          const sent = await sendPhoto(backup!.zip, photo).catch(() => null)
          if (sent === null) {
            left.push(...r.photos.slice(i))
            break
          }
          if (!sent) left.push(photo)
        }
      } finally {
        setProgress(undefined)
        router.refresh()
      }
      if (left.length) {
        setPreview({ tables: {}, google: 0, photos: left })
        return setError(`Your data is back, but ${counted(left.length, ["photo", "photos"])} couldn't be added. Restore again to try once more.`)
      }
      setOpen(false)
      reset()
      toast.success("Backup restored")
    })

  const empty = preview && !preview.photos.length && !Object.values(preview.tables).some((c) => c.added)

  return (
    <div className="flex flex-wrap items-center gap-3">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">Restore from a backup</p>
        <p className={hint}>Adds what is missing from an exported ZIP. Nothing you have now is changed or deleted.</p>
      </div>
      <Dialog
        open={open}
        onOpenChange={(o) => {
          if (pending && !o) return // a restore goes on until it is done
          setOpen(o)
          reset()
        }}
      >
        <DialogTrigger render={<Button />}>
          <UploadIcon /> Restore
        </DialogTrigger>
        <DialogContent className="flex flex-col items-center gap-5 text-center">
          <DialogTitle className="font-display text-2xl font-light tracking-[-0.02em]">{!backup ? "Restore a backup" : preview ? "Ready to restore" : "Enter your PIN"}</DialogTitle>
          <DialogDescription className="text-sm text-ink-muted">
            {!backup ? "Pick the ZIP that Export downloaded." : preview ? "Nothing you have now is changed or deleted." : "Next you see what would be added. Nothing is saved yet."}
          </DialogDescription>
          {!backup ? (
            <label className="flex w-full flex-col gap-1.5 text-left">
              <span className={fieldLabel}>Backup file</span>
              <input
                type="file"
                accept=".zip,application/zip"
                disabled={pending}
                aria-invalid={!!error}
                aria-describedby={error ? "restore-error" : undefined}
                onChange={(e) => pick(e.target.files?.[0])}
                className="w-full text-sm file:mr-3 file:h-11 file:rounded-full file:border-0 file:bg-brand-soft file:px-4 file:font-semibold file:text-brand-ink"
              />
            </label>
          ) : preview ? (
            <>
              <Preview result={preview} />
              {!empty && (
                <Button variant="primary" className="w-full" disabled={pending} onClick={restore}>
                  {pending ? "Restoring…" : "Restore"}
                </Button>
              )}
            </>
          ) : (
            <PinInput label="PIN" value={value} onChange={setValue} onComplete={check} error={error} disabled={pending} />
          )}
          <p role="status" className={progress ? hint : "sr-only"}>
            {progress ?? (pending ? "Working…" : "")}
          </p>
          {error && (!backup || preview) && (
            <p id="restore-error" role="alert" className={fieldError}>
              {error}
            </p>
          )}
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
