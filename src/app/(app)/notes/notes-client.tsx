"use client"

import { useTransition } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { setNoteDeleted } from "./actions"

/** NT-06: back from Trash with its labels and event link (they were never removed). */
export function RestoreNoteButton({ id }: { id: string }) {
  const [pending, start] = useTransition()
  return (
    <Button
      size="sm"
      variant="soft"
      className="self-start"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const r = await setNoteDeleted(id, false)
          if (r.ok) toast.success("Note restored")
          else toast.error(r.error)
        })
      }
    >
      Restore
    </Button>
  )
}
