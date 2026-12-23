"use client"

import { CalendarDaysIcon, ListChecksIcon, RepeatIcon } from "lucide-react"
import { useRouter } from "next/navigation"
import { useActionTransition } from "@/components/use-action-transition"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { markAllRead, markNotificationRead } from "./actions"

const ICONS = { task: ListChecksIcon, event: CalendarDaysIcon, subscription: RepeatIcon } as Record<string, typeof ListChecksIcon>

export function NotificationRow(n: { id: string; type: string; title: string; body: string; when: string; href: string; unread: boolean }) {
  const router = useRouter()
  const [, start] = useActionTransition()
  const Icon = ICONS[n.type] ?? ListChecksIcon
  return (
    <li className="[&+&]:border-t [&+&]:border-line">
      <button
        type="button"
        onClick={() =>
          start(async () => {
            if (n.unread) await markNotificationRead(n.id)
            router.push(n.href)
          })
        }
        className="flex w-full items-start gap-3 py-3 text-left"
      >
        <span
          aria-hidden="true"
          className={cn(
            "grid size-10 flex-none place-items-center rounded-md",
            n.type === "subscription" ? "bg-peach-soft text-peach-ink" : "bg-brand-soft text-brand-ink",
          )}
        >
          <Icon className="size-5" strokeWidth={1.75} />
        </span>
        <span className="min-w-0 flex-1">
          <span className={cn("block truncate text-[15px] leading-[22px]", n.unread ? "font-bold" : "font-semibold text-ink-muted")}>
            {n.title}
          </span>
          <span className="block text-[13px] leading-[18px] font-medium text-ink-muted">{n.body}</span>
          <span className="block text-xs leading-4 text-ink-muted">{n.when}</span>
        </span>
        {n.unread && (
          <span className="mt-2 size-2 flex-none rounded-full bg-orange">
            <span className="sr-only">Unread</span>
          </span>
        )}
      </button>
    </li>
  )
}

export function MarkAllRead() {
  const [pending, start] = useActionTransition()
  return (
    <Button size="sm" variant="ghost" disabled={pending} onClick={() => start(async () => void (await markAllRead()))}>
      Mark all as read
    </Button>
  )
}
