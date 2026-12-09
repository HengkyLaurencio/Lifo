import { BellIcon, SearchIcon } from "lucide-react"
import Link from "next/link"
import { Avatar } from "@/components/avatar"
import { unreadCount } from "@/lib/notify-db"
import { requireUnlocked } from "@/lib/session"

/**
 * PageHeader: eyebrow + Bricolage title, then search, notifications, avatar.
 */
export async function PageHeader({ eyebrow, children }: { eyebrow: string; children: React.ReactNode }) {
  const { user, userId } = await requireUnlocked()
  const unread = await unreadCount(userId)
  return (
    // sticky: search, notifications and the avatar stay in reach while the page scrolls
    <header className="sticky top-0 z-30 -mx-4 -mt-4 flex items-center gap-3 bg-canvas px-4 pt-4 pb-2 md:-mx-6 md:-mt-6 md:px-6 md:pt-6">
      <div className="min-w-0 flex-1">
        <p className="text-[13px] leading-[18px] font-medium text-ink-muted">{eyebrow}</p>
        {children}
      </div>
      <form action="/search" role="search" className="relative hidden items-center lg:flex">
        <SearchIcon className="pointer-events-none absolute left-3.5 size-5 text-ink-muted" strokeWidth={1.75} aria-hidden="true" />
        <input
          type="search"
          name="q"
          aria-label="Search everything"
          placeholder="Search tasks, transactions, notes…"
          className="h-11 w-64 rounded-full border border-line bg-surface pr-4 pl-[42px] text-[15px] shadow-card placeholder:text-ink-muted"
        />
      </form>
      <Link
        href="/search"
        aria-label="Search"
        className="grid size-10 place-items-center rounded-full border border-line bg-surface lg:hidden"
      >
        <SearchIcon className="size-5" strokeWidth={1.75} />
      </Link>
      <Link
        href="/notifications"
        aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
        className="relative grid size-10 place-items-center rounded-full border border-line bg-surface"
      >
        <BellIcon className="size-5" strokeWidth={1.75} />
        {unread > 0 && <span aria-hidden="true" className="absolute top-2 right-2.5 size-2 rounded-full bg-orange ring-2 ring-surface" />}
      </Link>
      <Link href="/settings" aria-label="Account settings" className="rounded-full md:hidden">
        <Avatar name={user.name} image={user.image} />
      </Link>
    </header>
  )
}

export function PageTitle({ children }: { children: React.ReactNode }) {
  return <h1 className="mt-0.5 font-display text-[30px] leading-[34px] font-bold tracking-[-0.03em]">{children}</h1>
}
