import {
  CalendarDaysIcon,
  FileTextIcon,
  HouseIcon,
  ListChecksIcon,
  type LucideIcon,
  SparklesIcon,
  WalletIcon,
} from "lucide-react"

export type NavItem = { href: string; label: string; icon: LucideIcon }

/** Desktop order (Sidebar README). */
export const NAV: NavItem[] = [
  { href: "/", label: "Today", icon: HouseIcon },
  { href: "/todo", label: "Todo", icon: ListChecksIcon },
  { href: "/agenda", label: "Agenda", icon: CalendarDaysIcon },
  { href: "/finance", label: "Finance", icon: WalletIcon },
  { href: "/notes", label: "Notes", icon: FileTextIcon },
  { href: "/assistant", label: "Assistant", icon: SparklesIcon },
]

/** Mobile: 4 destinations + FAB. Todo opens from Today. Bills & Subscriptions live in Finance on every screen size. */
export const MOBILE_NAV = [NAV[0], NAV[2], NAV[3], NAV[4]]

/** Active tab; on mobile, Todo lights up Today. */
export function isActive(pathname: string, href: string, mobile = false) {
  if (mobile && href === "/" && pathname.startsWith("/todo")) return true
  return href === "/" ? pathname === "/" : pathname.startsWith(href)
}
