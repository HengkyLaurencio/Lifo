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

/** Urutan desktop (Sidebar README). */
export const NAV: NavItem[] = [
  { href: "/", label: "Hari ini", icon: HouseIcon },
  { href: "/todo", label: "Todo", icon: ListChecksIcon },
  { href: "/agenda", label: "Agenda", icon: CalendarDaysIcon },
  { href: "/keuangan", label: "Keuangan", icon: WalletIcon },
  { href: "/langganan", label: "Langganan", icon: RepeatIcon },
  { href: "/catatan", label: "Catatan", icon: FileTextIcon },
]

/** Mobile: 4 tujuan + FAB. Todo dibuka dari Hari ini, Langganan dari Keuangan. */
export const MOBILE_NAV = [NAV[0], NAV[2], NAV[3], NAV[5]]

/** Tab aktif; Todo & Langganan menyala di induknya pada mobile. */
export function isActive(pathname: string, href: string, mobile = false) {
  if (mobile && href === "/" && pathname.startsWith("/todo")) return true
  if (mobile && href === "/keuangan" && pathname.startsWith("/langganan")) return true
  return href === "/" ? pathname === "/" : pathname.startsWith(href)
}
