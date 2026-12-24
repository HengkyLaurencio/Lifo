"use client"

import { EllipsisIcon } from "lucide-react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { Suspense } from "react"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { HABITS, isActive, NAV, type NavItem } from "./nav-items"
import { SlidingPill } from "@/components/sliding-pill"
import { QuickAdd } from "./quick-add"

/** Floating BottomNav (<768px): Today, Todo, +, Finance, More (Agenda, Notes, Habits), the same on every page. Suspense: see TopNav. */
export function BottomNav() {
  return (
    <Suspense fallback={<BottomNavBar pathname="" />}>
      <ActiveBottomNav />
    </Suspense>
  )
}

function ActiveBottomNav() {
  return <BottomNavBar pathname={usePathname()} />
}

const tab = "press flex h-14 min-w-12 flex-col items-center justify-center gap-1 text-xs font-medium text-ink-muted duration-300 aria-[current=page]:text-ink max-[359px]:text-[11px]"
const icon = "size-5"
const [today, todo, agenda, notes, finance] = NAV
const MORE = [agenda, notes, HABITS]

function BottomNavBar({ pathname }: { pathname: string }) {
  return (
    <nav
      aria-label="Main navigation"
      style={{ viewTransitionName: "bottom-nav" }}
      className="hide-when-typing isolate fixed inset-x-3 bottom-[calc(14px+env(safe-area-inset-bottom))] z-40 flex h-[68px] items-center justify-around rounded-full border border-raised-line bg-raised px-2 shadow-pop md:hidden"
    >
      {/* nothing to see (the active tab is just darker); kept for its instant tap feedback */}
      <SlidingPill className="hidden" />
      <Tab item={today} pathname={pathname} />
      <Tab item={todo} pathname={pathname} />
      <QuickAdd variant="nav" />
      <Tab item={finance} pathname={pathname} />
      <DropdownMenu>
        <DropdownMenuTrigger aria-current={MORE.some((n) => isActive(pathname, n.href)) ? "page" : undefined} className={tab}>
          <EllipsisIcon className={icon} strokeWidth={1.75} aria-hidden="true" />
          More
        </DropdownMenuTrigger>
        <DropdownMenuContent side="top" align="end" className="w-52">
          {MORE.map(({ href, label, icon: Icon }) => (
            <DropdownMenuItem
              key={href}
              render={<Link href={href} aria-current={isActive(pathname, href) ? "page" : undefined} />}
              className="aria-[current=page]:font-semibold aria-[current=page]:text-brand-ink"
            >
              <Icon strokeWidth={1.75} aria-hidden="true" />
              {label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </nav>
  )
}

function Tab({ item: { href, label, icon: Icon }, pathname }: { item: NavItem; pathname: string }) {
  return (
    <Link href={href} data-tab aria-current={isActive(pathname, href) ? "page" : undefined} className={tab}>
      <Icon className={icon} strokeWidth={1.75} aria-hidden="true" />
      {label}
    </Link>
  )
}
