"use client"

import { NotebookPenIcon, ReceiptIcon, Share2Icon } from "lucide-react"
import { useRouter } from "next/navigation"
import { useEffect, useState } from "react"
import { EmptyState } from "@/components/empty-state"
import { Button } from "@/components/ui/button"
import { type Options, TransactionSheet } from "../finance/finance-client"
import { NOTE_DRAFT } from "@/lib/offline"
import { shrinkPhoto } from "@/lib/photo"
import { detectKind } from "@/lib/universal-input"

type Shared = { title: string; text: string; url: string; photo: string | null }

async function readShare(): Promise<Shared | null> {
  if (!("caches" in window)) return null
  const c = await caches.open("lifo-share")
  const meta = await c.match("/__lifo/share")
  if (!meta) return null
  const m = (await meta.json()) as Omit<Shared, "photo">
  const blob = await (await c.match("/__lifo/share-photo"))?.blob()
  const photo = blob ? await shrinkPhoto(new File([blob], "shared.jpg", { type: blob.type })) : null
  return { ...m, photo }
}
const clearShare = () => caches.delete("lifo-share")

/** AC-21 */
export function ShareClient({ options, today }: { options: Options; today: string }) {
  const [shared, setShared] = useState<Shared | null | undefined>(undefined)
  const [sheet, setSheet] = useState(false)
  const router = useRouter()
  useEffect(() => {
    readShare().then(setShared, () => setShared(null))
  }, [])

  if (shared === undefined) return <p className="text-sm text-ink-muted">Opening what you shared…</p>
  if (!shared)
    return (
      <div className="rounded-lg bg-surface shadow-card">
        <EmptyState icon={Share2Icon} title="Nothing shared yet" text="Share text, a link or a photo from another app and pick Lifo." />
      </div>
    )
  const body = [shared.title, shared.text, shared.url].filter((s, i, a) => s && a.indexOf(s) === i).join("\n\n")
  // "Log as transaction" reads the text the way the + sheet does (amount, "+" for income)
  const guess = detectKind(body, today, "transaction")
  const toNote = async () => {
    localStorage.setItem(`${NOTE_DRAFT}new`, JSON.stringify({ title: shared.title.slice(0, 200), body: [shared.text, shared.url].filter(Boolean).join("\n\n"), at: Date.now() }))
    await clearShare()
    router.push("/notes/new")
  }
  return (
    <section className="flex flex-col gap-4 rounded-lg bg-surface p-5 shadow-card">
      {shared.photo && (
        // eslint-disable-next-line @next/next/no-img-element -- a local data URL preview
        <img src={shared.photo} alt="Shared photo" className="max-h-64 self-start rounded-md object-contain" />
      )}
      {body && <p className="text-[15px] leading-[22px] break-words whitespace-pre-wrap">{body}</p>}
      <div className="flex flex-wrap gap-2">
        <Button variant={shared.photo ? "default" : "primary"} onClick={toNote}>
          <NotebookPenIcon /> Save as note
        </Button>
        <Button variant={shared.photo ? "primary" : "default"} disabled={!options.wallets.length} onClick={() => setSheet(true)}>
          <ReceiptIcon /> Log as transaction
        </Button>
      </div>
      {!options.wallets.length && <p className="text-[13px] text-ink-muted">Add an account in Finance to log transactions.</p>}
      <TransactionSheet
        open={sheet}
        onOpenChange={setSheet}
        options={options}
        today={today}
        prefill={{
          amount: guess.amount,
          note: (guess.rest || shared.title).slice(0, 200),
          type: guess.income ? "income" : "expense",
          receipt: shared.photo ?? undefined,
        }}
        onSaved={() => void clearShare().then(() => router.push("/finance/transactions"))}
      />
    </section>
  )
}
