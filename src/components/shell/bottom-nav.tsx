"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { Suspense } from "react"
import { isActive, MOBILE_NAV } from "./nav-items"
import { QuickAdd } from "./quick-add"

/** Floating slate BottomNav (<768px): Today, Agenda, FAB, Finance, Notes. Suspense: see Sidebar. */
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

function BottomNavBar({ pathname }: { pathname: string }) {
  const [a, b, c, d] = MOBILE_NAV
  return (
    <nav
      aria-label="Main navigation"
      className="fixed inset-x-4 bottom-[calc(var(--space-4)+env(safe-area-inset-bottom))] z-40 flex h-[72px] items-center justify-around rounded-lg bg-inverse px-2 shadow-pop md:hidden"
    >
      {[a, b].map((n) => (
        <Tab key={n.href} item={n} active={isActive(pathname, n.href, true)} />
      ))}
      <QuickAdd variant="nav" />
      {[c, d].map((n) => (
        <Tab key={n.href} item={n} active={isActive(pathname, n.href, true)} />
      ))}
    </nav>
  )
}

function Tab({ item: { href, label, icon: Icon }, active }: { item: (typeof MOBILE_NAV)[number]; active: boolean }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className="group flex min-w-14 flex-col items-center gap-1 text-[11px] font-semibold text-on-inverse-muted aria-[current=page]:text-on-inverse"
    >
      <Icon
        className="box-content size-5 rounded-full group-aria-[current=page]:-m-[5px] group-aria-[current=page]:bg-on-inverse group-aria-[current=page]:p-[5px] group-aria-[current=page]:text-inverse"
        strokeWidth={1.75}
        aria-hidden="true"
      />
      {label}
    </Link>
  )
}
