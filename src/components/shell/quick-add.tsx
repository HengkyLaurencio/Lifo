"use client"

import { CalendarPlusIcon, CheckSquareIcon, NotebookPenIcon, PlusIcon, ReceiptIcon } from "lucide-react"
import { useRouter } from "next/navigation"
import { useState } from "react"
import { toast } from "sonner"
import { QuickAddTask } from "@/app/(app)/todo/todo-client"
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "@/components/ui/sheet"
import { cn } from "@/lib/utils"

// TY-09: Add task, Log transaction, Add event, Write note.
// Each module's form is built in its phase; until then the button is disabled.
const ACTIONS = [
  { id: "task", label: "Add task", icon: CheckSquareIcon, tone: "brand" },
  { id: "transaction", label: "Log transaction", icon: ReceiptIcon, tone: "peach" },
  { id: "event", label: "Add event", icon: CalendarPlusIcon, tone: "brand" },
  { id: null, label: "Write note", icon: NotebookPenIcon, tone: "peach" },
] as const

/** "Add" FAB: orange in the bottom nav (mobile), teal in the bottom-right corner (desktop). */
export function QuickAdd({ variant }: { variant: "nav" | "corner" }) {
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState<"task" | null>(null)
  const router = useRouter()
  return (
    <Sheet
      open={open}
      onOpenChange={(o) => {
        setOpen(o)
        if (!o) setForm(null)
      }}
    >
      <SheetTrigger
        aria-label="Add"
        className={cn(
          "grid place-items-center rounded-full transition-colors duration-150",
          variant === "nav"
            ? "size-[52px] bg-orange text-on-orange"
            : "fixed right-6 bottom-6 z-40 hidden size-14 bg-action text-on-action shadow-fab hover:bg-action-hover md:grid",
        )}
      >
        <PlusIcon className="size-6" strokeWidth={2} />
      </SheetTrigger>
      <SheetContent side="bottom" className="mx-auto max-w-lg gap-4 px-5 pt-3">
        <span aria-hidden="true" className="mx-auto h-1 w-10 rounded-full bg-line-strong" />
        <SheetTitle className="text-xl leading-7 font-bold text-ink">{form === "task" ? "Add task" : "Add"}</SheetTitle>
        <SheetDescription className="sr-only">Choose what to add</SheetDescription>
        {form === "task" ? (
          <QuickAddTask
            listId={null}
            defaultDay="today"
            autoFocus
            onAdded={() => {
              setOpen(false)
              setForm(null)
              toast.success("Task added")
            }}
          />
        ) : (
        <div className="grid grid-cols-2 gap-2">
          {ACTIONS.map(({ id, label, icon: Icon, tone }) => (
            <button
              key={label}
              type="button"
              disabled={!id}
              title={id ? undefined : "Coming soon"}
              onClick={() => {
                // event and transaction forms need the user's calendars/accounts; they open on their module page
                if (id === "event" || id === "transaction") {
                  setOpen(false)
                  router.push(id === "event" ? "/agenda?new=1" : "/finance?new=1")
                } else if (id) setForm(id)
              }}
              className={cn(
                "flex h-[52px] items-center gap-2 rounded-md px-2 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-45",
                tone === "brand" ? "bg-brand-soft text-brand-ink" : "bg-peach-soft text-peach-ink",
              )}
            >
              <span className="grid size-[34px] flex-none place-items-center rounded-full bg-surface">
                <Icon className="size-[18px]" strokeWidth={1.75} aria-hidden="true" />
              </span>
              {label}
            </button>
          ))}
        </div>
        )}
      </SheetContent>
    </Sheet>
  )
}
