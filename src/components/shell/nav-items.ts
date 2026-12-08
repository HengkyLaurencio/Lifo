import {
  CalendarDaysIcon,
  FileTextIcon,
  HouseIcon,
  ListChecksIcon,
  type LucideIcon,
  RepeatIcon,
  WalletIcon,
} from "lucide-react"

export type NavItem = { href: string; label: string; icon: LucideIcon }

/** Desktop order (Sidebar README). */
export const NAV: NavItem[] = [
  { href: "/", label: "Today", icon: HouseIcon },
  { href: "/todo", label: "Todo", icon: ListChecksIcon },
  { href: "/agenda", label: "Agenda", icon: CalendarDaysIcon },
  { href: "/finance", label: "Finance", icon: WalletIcon },
  { href: "/subscriptions", label: "Subscriptions", icon: RepeatIcon },
  { href: "/notes", label: "Notes", icon: FileTextIcon },
]

/** Mobile: 4 destinations + FAB. Todo opens from Today, Subscriptions from Finance. */
export const MOBILE_NAV = [NAV[0], NAV[2], NAV[3], NAV[5]]

/** Active tab; on mobile, Todo and Subscriptions light up their parent. */
export function isActive(pathname: string, href: string, mobile = false) {
  if (mobile && href === "/" && pathname.startsWith("/todo")) return true
  if (mobile && href === "/finance" && pathname.startsWith("/subscriptions")) return true
  return href === "/" ? pathname === "/" : pathname.startsWith(href)
}
