import { ArrowLeftIcon, SearchIcon } from "lucide-react"
import Link from "next/link"
import { Avatar } from "@/components/avatar"
import { PaletteButton } from "@/components/shell/command-palette"
import { UnreadBell, UnreadSync } from "@/components/shell/unread-bell"
import { unreadCount } from "@/lib/notify-db"
import { requireUnlocked } from "@/lib/session"

/**
 * PageHeader: eyebrow + title. On phones it also carries search, notifications and the avatar (desktop: TopNav).
 * `back`: a phone-only back arrow before the title (the Finance space, whose tabs hide the main nav).
 */
export function PageHeader({ eyebrow, back, children }: { eyebrow: string; back?: string; children: React.ReactNode }) {
  return (
    // sticky on phones: search, notifications and the avatar stay in reach while the page scrolls
    <header
      style={{ viewTransitionName: "page-header" }}
      className="sticky top-(--vv-top) z-30 -mx-4 -mt-4 flex items-center gap-2 bg-canvas px-4 pt-3 pb-2 md:static md:mx-0 md:mt-0 md:px-0 md:pt-4"
    >
      {back && (
        <Link href={back} aria-label="Back to Lifo" className="press -ml-3 grid size-11 flex-none place-items-center rounded-full md:hidden">
          <ArrowLeftIcon className="size-5" strokeWidth={1.75} />
        </Link>
      )}
      <div className="min-w-0 flex-1">
        <p className="text-xs leading-4 font-medium text-ink-muted md:text-[13px] md:leading-[18px]">{eyebrow}</p>
        {children}
      </div>
      <PhoneActions />
    </header>
  )
}

/** Search, notifications, avatar (phones); also reports the fresh unread count to the top nav's bell. */
export async function PhoneActions() {
  const { user, userId } = await requireUnlocked()
  const unread = await unreadCount(userId)
  return (
    <div className="-mr-1 flex flex-none items-center md:hidden">
      <UnreadSync n={unread} />
      <PaletteButton aria-label="Search" className="press grid size-11 place-items-center rounded-full">
        <SearchIcon className="size-5" strokeWidth={1.75} aria-hidden="true" />
      </PaletteButton>
      <UnreadBell />
      <Link href="/settings" aria-label="Account settings" className="press grid size-11 place-items-center rounded-full">
        <Avatar name={user.name} image={user.image} size={36} />
      </Link>
    </div>
  )
}

export function PageTitle({ children }: { children: React.ReactNode }) {
  return <h1 className="mt-0.5 font-display text-[26px] leading-[30px] font-light tracking-[-0.03em] md:text-[38px] md:leading-[44px]">{children}</h1>
}
