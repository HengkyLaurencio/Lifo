"use client"

import { ArrowLeftIcon, EllipsisIcon, PlusIcon } from "lucide-react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { Suspense } from "react"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { FINANCE_CATEGORIES, FINANCE_NAV, FINANCE_PLAN, inFinance, isActive, MOBILE_NAV, type NavItem } from "./nav-items"
import { SlidingPill } from "@/components/sliding-pill"
import { ADD_EVENT, QuickAdd } from "./quick-add"

/** Floating slate BottomNav (<768px): Today, Todo, FAB, Agenda, Notes; in Finance its own tabs. Suspense: see Sidebar. */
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

const tab = "group press flex min-w-14 flex-col items-center gap-1 text-[11px] font-semibold text-on-inverse-muted duration-300 aria-[current=page]:text-on-inverse"
const icon =
  "size-5 transition-colors duration-300 group-aria-[current=page]:text-inverse"
const [overview, transactions] = FINANCE_NAV[0].items
const MORE = [...FINANCE_NAV[2].items, ...FINANCE_NAV[3].items, FINANCE_CATEGORIES]

function BottomNavBar({ pathname }: { pathname: string }) {
  const finance = inFinance(pathname)
  const [a, b, c, d] = MOBILE_NAV
  const left = finance ? [overview, transactions] : [a, b]
  return (
    <nav
      aria-label="Main navigation"
      style={{ viewTransitionName: "bottom-nav" }}
      className="hide-when-typing isolate fixed inset-x-4 bottom-[calc(var(--space-4)+env(safe-area-inset-bottom))] z-40 flex h-16 items-center justify-around rounded-lg bg-inverse px-2 shadow-pop md:hidden"
    >
      {/* the icon circle: 20px icon + 5px around */}
      <SlidingPill target="svg" pad={5} className="rounded-full bg-on-inverse" />
      {left.map((n) => (
        <Tab key={n.href} item={n} active={isActive(pathname, n.href)} />
      ))}
      {finance ? (
        <>
          {/* QuickAdd stays mounted (hidden) so its form listener still opens New transaction on phones */}
          <span className="hidden">
            <QuickAdd variant="nav" />
          </span>
          <button
            type="button"
            aria-label="New transaction"
            onClick={() => window.dispatchEvent(new CustomEvent(ADD_EVENT, { detail: "transaction" }))}
            className="press grid size-[52px] place-items-center rounded-full bg-orange text-on-orange"
          >
            <PlusIcon className="size-6" strokeWidth={2} />
          </button>
          <Tab
            item={{ ...FINANCE_PLAN[0], label: "Plan" }}
            active={FINANCE_PLAN.some((n) => isActive(pathname, n.href))}
          />
          <DropdownMenu>
            <DropdownMenuTrigger aria-current={MORE.some((n) => isActive(pathname, n.href)) ? "page" : undefined} className={tab}>
              <EllipsisIcon className={icon} strokeWidth={1.75} aria-hidden="true" />
              More
            </DropdownMenuTrigger>
            <DropdownMenuContent side="top" align="end" className="w-52">
              {[...MORE, { href: "/", label: "Back to Lifo", icon: ArrowLeftIcon }].map(({ href, label, icon: Icon }) => (
                <DropdownMenuItem
                  key={href}
                  render={<Link href={href} aria-current={href !== "/" && isActive(pathname, href) ? "page" : undefined} />}
                  className="aria-[current=page]:font-semibold aria-[current=page]:text-brand-ink"
                >
                  <Icon strokeWidth={1.75} aria-hidden="true" />
                  {label}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </>
      ) : (
        <>
          <QuickAdd variant="nav" />
          {[c, d].map((n) => (
            <Tab key={n.href} item={n} active={isActive(pathname, n.href)} />
          ))}
        </>
      )}
    </nav>
  )
}

function Tab({ item: { href, label, icon: Icon }, active }: { item: NavItem; active: boolean }) {
  return (
    <Link href={href} data-tab aria-current={active ? "page" : undefined} className={tab}>
      <Icon className={icon} strokeWidth={1.75} aria-hidden="true" />
      {label}
    </Link>
  )
}
