"use client"

import { SearchIcon, SparklesIcon } from "lucide-react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { Suspense } from "react"
import { SlidingPill } from "@/components/sliding-pill"
import { cn } from "@/lib/utils"
import { OPEN_ASSISTANT } from "./assistant-fab"
import { PaletteButton } from "./command-palette"
import { FINANCE_CATEGORIES, FINANCE_NAV, inFinance, isActive, NAV, type NavItem } from "./nav-items"
import { QuickAdd } from "./quick-add"
import { UnreadBell } from "./unread-bell"

const FINANCE = [...FINANCE_NAV.flatMap((g) => g.items), FINANCE_CATEGORIES]

/**
 * TopNav (≥768px): the four main pages, then search, Assistant, notifications, "+ Add" and the profile; in Finance a second row
 * with its sections. Over Today it takes the sky's colors. The pathname is request data on dynamic routes (/notes/[id]),
 * so it sits behind Suspense; the fallback is the same nav with nothing highlighted.
 */
export function TopNav({ profile }: { profile: React.ReactNode }) {
  return (
    <Suspense fallback={<TopNavBar profile={profile} pathname="" />}>
      <ActiveTopNav profile={profile} />
    </Suspense>
  )
}

function ActiveTopNav({ profile }: { profile: React.ReactNode }) {
  return <TopNavBar profile={profile} pathname={usePathname()} />
}

function TopNavBar({ profile, pathname }: { profile: React.ReactNode; pathname: string }) {
  const sky = pathname === "/"
  return (
    <header
      style={{ viewTransitionName: "top-nav" }}
      className={cn(
        "sticky top-(--vv-top) z-30 hidden md:block",
        sky ? "sky-bar text-sky-ink [--focus:var(--sky-ink)] [--nav-muted:var(--sky-ink-muted)]" : "bg-canvas [--nav-muted:var(--ink-muted)]",
      )}
    >
      <div className="mx-auto grid w-full max-w-[1440px] grid-cols-[1fr_auto_1fr] items-center px-8 pt-[22px] pb-3 lg:px-14">
        <Link href="/" aria-label="Lifo, Today" className="press flex h-11 items-center justify-self-start text-[23px] font-bold tracking-[-0.04em]">
          lifo
        </Link>
        <nav aria-label="Main navigation" className="relative isolate flex gap-5 lg:gap-[34px]">
          <SlidingPill className={cn("border-b-2", sky ? "border-(--sky-accent)" : "border-orange")} />
          {NAV.map((n) => (
            <Tab key={n.href} n={n} pathname={pathname} />
          ))}
        </nav>
        <div className="-mr-1 flex items-center justify-self-end">
          <PaletteButton aria-label="Search" title="Search or jump… (Ctrl/⌘ K)" className="press grid size-11 place-items-center rounded-full">
            <SearchIcon className="size-5" strokeWidth={1.75} aria-hidden="true" />
          </PaletteButton>
          {/* the full page already shows the chat */}
          {!pathname.startsWith("/assistant") && (
            <button
              type="button"
              aria-label="Open Assistant"
              title="Assistant"
              onClick={() => window.dispatchEvent(new Event(OPEN_ASSISTANT))}
              className="press grid size-11 place-items-center rounded-full"
            >
              <SparklesIcon className="size-5" strokeWidth={1.75} aria-hidden="true" />
            </button>
          )}
          <UnreadBell />
          <div className={cn("mx-1 lg:mx-2", sky && "[--action-hover:var(--sky-button)] [--action:var(--sky-button)] [--on-action:var(--on-sky-button)]")}>
            <QuickAdd variant="bar" />
          </div>
          {profile}
        </div>
      </div>
      {inFinance(pathname) && (
        <nav aria-label="Finance" className="mx-auto w-full max-w-[1440px] overflow-x-auto px-8 [scrollbar-width:none] lg:px-14">
          <div className="relative isolate flex w-max min-w-full gap-3.5 border-b border-line lg:gap-6">
            <SlidingPill className="border-b-2 border-orange" />
            {FINANCE.map((n) => (
              <Tab key={n.href} n={n} pathname={pathname} small />
            ))}
          </div>
        </nav>
      )}
    </header>
  )
}

function Tab({ n: { href, label }, pathname, small }: { n: NavItem; pathname: string; small?: boolean }) {
  return (
    <Link
      href={href}
      data-tab
      aria-current={isActive(pathname, href) ? "page" : undefined}
      className={cn(
        "flex h-11 items-center font-semibold whitespace-nowrap text-(--nav-muted) transition-colors duration-300 hover:text-inherit aria-[current=page]:text-inherit",
        small ? "text-sm" : "text-[15px]",
      )}
    >
      {label}
    </Link>
  )
}
