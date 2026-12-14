"use client"

import { ArrowLeftIcon, SettingsIcon } from "lucide-react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { Suspense } from "react"
import { Logo, LogoMark } from "@/components/logo"
import { cn } from "@/lib/utils"
import { FINANCE_CATEGORIES, FINANCE_NAV, inFinance, isActive, NAV, type NavItem } from "./nav-items"
import { SlidingPill } from "@/components/sliding-pill"

const item =
  "flex h-11 items-center gap-3 rounded-md px-3 text-sm font-semibold text-on-inverse-muted press duration-300 hover:text-on-inverse aria-[current=page]:text-inverse max-lg:justify-center max-lg:px-0"

/**
 * Slate sidebar: 220px on desktop (≥1024), 72px icons only on tablet (768–1023).
 * The pathname is request data on dynamic routes (/notes/[id]), so it sits behind Suspense;
 * the fallback is the same nav with nothing highlighted.
 */
export function Sidebar({ profile }: { profile: React.ReactNode }) {
  return (
    <Suspense fallback={<SidebarNav profile={profile} pathname="" />}>
      <ActiveSidebar profile={profile} />
    </Suspense>
  )
}

function ActiveSidebar({ profile }: { profile: React.ReactNode }) {
  return <SidebarNav profile={profile} pathname={usePathname()} />
}

function SidebarNav({ profile, pathname }: { profile: React.ReactNode; pathname: string }) {
  return (
    <nav
      aria-label="Main navigation"
      style={{ viewTransitionName: "sidebar" }}
      className="sticky top-6 isolate hidden h-[calc(100dvh-3rem)] w-[72px] flex-none flex-col gap-1 overflow-y-auto rounded-lg bg-inverse p-4 text-on-inverse md:flex lg:w-[220px]"
    >
      <SlidingPill className="rounded-md bg-on-inverse" />
      <Link href="/" className="px-2 pb-6 max-lg:px-0 max-lg:self-center" aria-label="Lifo, Today">
        <Logo className="text-on-inverse max-lg:hidden" />
        <LogoMark className="lg:hidden" />
      </Link>
      {inFinance(pathname) ? (
        <>
          <Link href="/" aria-label="Back to Lifo" className={item}>
            <ArrowLeftIcon className="size-5 flex-none" strokeWidth={1.75} aria-hidden="true" />
            <span className="max-lg:sr-only">Back to Lifo</span>
          </Link>
          <p className="px-3 pt-3 pb-1 text-xs font-semibold tracking-[.04em] text-on-inverse-muted uppercase max-lg:sr-only">Finance</p>
          {FINANCE_NAV.map((g, i) => (
            <div key={i} className="flex flex-col gap-1">
              {g.heading && <p className="px-3 pt-2 text-[11px] font-semibold text-on-inverse-muted max-lg:hidden">{g.heading}</p>}
              {g.items.map((n) => (
                <Item key={n.href} n={n} pathname={pathname} />
              ))}
            </div>
          ))}
        </>
      ) : (
        NAV.map((n) => <Item key={n.href} n={n} pathname={pathname} />)
      )}
      <div className="mt-auto flex flex-col gap-1">
        <Item n={inFinance(pathname) ? FINANCE_CATEGORIES : { href: "/settings", label: "Settings", icon: SettingsIcon }} pathname={pathname} />
        <div className={cn(item, "pointer-events-none mt-2 hover:text-on-inverse-muted")}>{profile}</div>
      </div>
    </nav>
  )
}

function Item({ n: { href, label, icon: Icon }, pathname }: { n: NavItem; pathname: string }) {
  return (
    <Link href={href} data-tab aria-label={label} aria-current={isActive(pathname, href) ? "page" : undefined} className={item}>
      <Icon className="size-5 flex-none" strokeWidth={1.75} aria-hidden="true" />
      <span className="truncate max-lg:sr-only">{label}</span>
    </Link>
  )
}
