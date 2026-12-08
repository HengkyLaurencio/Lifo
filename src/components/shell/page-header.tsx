import { BellIcon, SearchIcon } from "lucide-react"
import Link from "next/link"
import { Avatar } from "@/components/avatar"
import { requireUnlocked } from "@/lib/session"

/**
 * PageHeader: eyebrow + Bricolage title, then search, notifications, avatar.
 * The notification center (AC-09) comes in a later phase.
 */
export async function PageHeader({ eyebrow, children }: { eyebrow: string; children: React.ReactNode }) {
  const { user } = await requireUnlocked()
  return (
    <header className="flex items-center gap-3">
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
      <button
        type="button"
        disabled
        aria-label="Notifications"
        title="Notification center is coming in a later phase"
        className="grid size-10 place-items-center rounded-full border border-line bg-surface disabled:cursor-not-allowed"
      >
        <BellIcon className="size-5" strokeWidth={1.75} />
      </button>
      <Link href="/settings" aria-label="Account settings" className="rounded-full md:hidden">
        <Avatar name={user.name} image={user.image} />
      </Link>
    </header>
  )
}

export function PageTitle({ children }: { children: React.ReactNode }) {
  return <h1 className="mt-0.5 font-display text-[30px] leading-[34px] font-bold tracking-[-0.03em]">{children}</h1>
}
