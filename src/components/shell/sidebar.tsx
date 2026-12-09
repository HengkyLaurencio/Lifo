"use client"

import { SettingsIcon } from "lucide-react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { Suspense } from "react"
import { Logo, LogoMark } from "@/components/logo"
import { cn } from "@/lib/utils"
import { isActive, NAV } from "./nav-items"

const item =
  "flex h-11 items-center gap-3 rounded-md px-3 text-sm font-semibold text-on-inverse-muted transition-colors duration-150 hover:text-on-inverse aria-[current=page]:bg-on-inverse aria-[current=page]:text-inverse max-lg:justify-center max-lg:px-0"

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
      className="sticky top-6 hidden h-[calc(100dvh-3rem)] w-[72px] flex-none flex-col gap-1 rounded-lg bg-inverse p-4 text-on-inverse md:flex lg:w-[220px]"
    >
      <Link href="/" className="px-2 pb-6 max-lg:px-0 max-lg:self-center" aria-label="Lifo, Today">
        <Logo className="text-on-inverse max-lg:hidden" />
        <LogoMark className="lg:hidden" />
      </Link>
      {NAV.map(({ href, label, icon: Icon }) => (
        <Link key={href} href={href} aria-label={label} aria-current={isActive(pathname, href) ? "page" : undefined} className={item}>
          <Icon className="size-5 flex-none" strokeWidth={1.75} aria-hidden="true" />
          <span className="max-lg:sr-only">{label}</span>
        </Link>
      ))}
      <div className="mt-auto flex flex-col gap-1">
        <Link
          href="/settings"
          aria-label="Settings"
          aria-current={pathname.startsWith("/settings") ? "page" : undefined}
          className={item}
        >
          <SettingsIcon className="size-5 flex-none" strokeWidth={1.75} aria-hidden="true" />
          <span className="max-lg:sr-only">Settings</span>
        </Link>
        <div className={cn(item, "pointer-events-none mt-2 hover:text-on-inverse-muted")}>{profile}</div>
      </div>
    </nav>
  )
}
