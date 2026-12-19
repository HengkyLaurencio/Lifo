import { ArrowLeftIcon, BellIcon, SearchIcon } from "lucide-react"
import Link from "next/link"
import { Avatar } from "@/components/avatar"
import { PaletteButton } from "@/components/shell/command-palette"
import { unreadCount } from "@/lib/notify-db"
import { requireUnlocked } from "@/lib/session"

/**
 * PageHeader: eyebrow + Bricolage title, then the palette pill, notifications, avatar.
 * `back`: a phone-only back arrow before the title (the Finance space, whose menu hides the main nav).
 */
export async function PageHeader({ eyebrow, back, children }: { eyebrow: string; back?: string; children: React.ReactNode }) {
  const { user, userId } = await requireUnlocked()
  const unread = await unreadCount(userId)
  return (
    // sticky: search, notifications and the avatar stay in reach while the page scrolls
    <header style={{ viewTransitionName: "page-header" }} className="sticky top-(--vv-top) z-30 -mx-4 -mt-4 flex items-center gap-2 bg-canvas px-4 pt-3 pb-2 md:-mx-6 md:gap-3 md:-mt-6 md:px-6 md:pt-6">
      {back && (
        <Link href={back} aria-label="Back to Lifo" className="press grid size-9 flex-none place-items-center rounded-full md:hidden">
          <ArrowLeftIcon className="size-[18px]" strokeWidth={1.75} />
        </Link>
      )}
      <div className="min-w-0 flex-1">
        <p className="text-xs leading-4 font-medium text-ink-muted md:text-[13px] md:leading-[18px]">{eyebrow}</p>
        {children}
      </div>
      <PaletteButton className="press hidden h-11 w-64 items-center gap-2 rounded-full border border-line bg-surface pr-3 pl-3.5 text-[15px] text-ink-muted shadow-card md:flex">
        <SearchIcon className="size-5 flex-none" strokeWidth={1.75} aria-hidden="true" />
        <span className="flex-1 truncate text-left">Search or jump…</span>
        <kbd className="rounded-sm border border-line bg-sunken px-1.5 py-0.5 font-mono text-xs">⌘K</kbd>
      </PaletteButton>
      <PaletteButton aria-label="Search" className="press grid size-9 place-items-center rounded-full border border-line bg-surface md:hidden">
        <SearchIcon className="size-[18px]" strokeWidth={1.75} />
      </PaletteButton>
      <Link
        href="/notifications"
        aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
        className="press relative grid size-9 place-items-center rounded-full border border-line bg-surface md:size-10"
      >
        <BellIcon className="size-[18px] md:size-5" strokeWidth={1.75} />
        {unread > 0 && <span aria-hidden="true" className="absolute top-1.5 right-2 size-2 md:top-2 md:right-2.5 rounded-full bg-orange ring-2 ring-surface" />}
      </Link>
      <Link href="/settings" aria-label="Account settings" className="press rounded-full md:hidden">
        <Avatar name={user.name} image={user.image} size={36} />
      </Link>
    </header>
  )
}

export function PageTitle({ children }: { children: React.ReactNode }) {
  return <h1 className="mt-0.5 font-display text-[24px] leading-[28px] font-light md:text-[30px] md:leading-[34px] tracking-[-0.03em]">{children}</h1>
}
