"use client"

import { useRouter } from "next/navigation"
import { useCallback, useState } from "react"
import { toast } from "sonner"
import { fieldLabel } from "@/components/form"
import { Button } from "@/components/ui/button"
import { useActionTransition } from "@/components/use-action-transition"
import { useFormDraft } from "@/components/use-form-draft"
import { finishReview } from "./actions"

/** TY-19: the optional few words, kept on this device until the review is finished. */
export function FinishReview({ week }: { week: string }) {
  const [text, setText] = useState("")
  const [error, setError] = useState<string>()
  const [pending, start] = useActionTransition()
  const router = useRouter()
  const restore = useCallback((v: string) => setText(v), [])
  const draft = useFormDraft("review", true, text, !!text, restore)
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault()
        start(async () => {
          const r = await finishReview(week, text)
          if (!r.ok) return setError(r.error)
          draft.clear()
          const { noteId } = r
          toast.success("Week reviewed", noteId ? { duration: 5000, action: { label: "Open note", onClick: () => router.push(`/notes/${noteId}`) } } : undefined)
        })
      }}
    >
      <label className="flex flex-col gap-1.5">
        <span className={fieldLabel}>What went well? What should change?</span>
        <textarea
          value={text}
          maxLength={10_000}
          rows={5}
          placeholder="Optional. Saved as a note."
          onChange={(e) => {
            setText(e.target.value)
            setError(undefined)
            if (!e.target.value) draft.clear()
          }}
          className="w-full rounded-sm border border-line-strong bg-surface px-4 py-2.5 text-[15px] text-ink placeholder:text-ink-muted focus:border-ring focus:outline-2 focus:outline-offset-1 focus:outline-ring"
        />
      </label>
      {error && (
        <p role="alert" className="text-xs text-negative">
          {error}
        </p>
      )}
      <Button type="submit" variant="primary" className="self-end" disabled={pending}>
        Finish review
      </Button>
    </form>
  )
}
