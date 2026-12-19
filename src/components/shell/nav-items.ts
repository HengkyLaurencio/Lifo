import {
  ArrowLeftRightIcon,
  ChartColumnIcon,
  CalendarDaysIcon,
  FileTextIcon,
  HandCoinsIcon,
  HouseIcon,
  LandmarkIcon,
  LayoutDashboardIcon,
  ListChecksIcon,
  type LucideIcon,
  PiggyBankIcon,
  RepeatIcon,
  SettingsIcon,
  TargetIcon,
} from "lucide-react"

export type NavItem = { href: string; label: string; icon: LucideIcon }

/** The main pages, in order. The Assistant is a button (TopNav, AssistantFab), not a nav item. Finance is its own space (FINANCE_NAV), reached from Today and the palette. */
export const NAV: NavItem[] = [
  { href: "/", label: "Today", icon: HouseIcon },
  { href: "/todo", label: "Todo", icon: ListChecksIcon },
  { href: "/agenda", label: "Agenda", icon: CalendarDaysIcon },
  { href: "/notes", label: "Notes", icon: FileTextIcon },
]

/** Phones: the same 4 around the + button. */
export const MOBILE_NAV = NAV

/** The Finance space's menu: a second row under the top nav on /finance*; phones get their own bottom tabs. */
export const FINANCE_NAV: { heading?: string; items: NavItem[] }[] = [
  {
    items: [
      { href: "/finance", label: "Overview", icon: LayoutDashboardIcon },
      { href: "/finance/transactions", label: "Transactions", icon: ArrowLeftRightIcon },
    ],
  },
  {
    heading: "Plan",
    items: [
      { href: "/finance/budgets", label: "Budgets", icon: PiggyBankIcon },
      { href: "/finance/subscriptions", label: "Bills & Subscriptions", icon: RepeatIcon },
      { href: "/finance/goals", label: "Goals", icon: TargetIcon },
    ],
  },
  {
    heading: "Accounts",
    items: [
      { href: "/finance/accounts", label: "Accounts", icon: LandmarkIcon },
      { href: "/finance/debts", label: "Debts", icon: HandCoinsIcon },
    ],
  },
  { heading: "Reports", items: [{ href: "/finance/report", label: "Report", icon: ChartColumnIcon }] },
]
export const FINANCE_CATEGORIES: NavItem = { href: "/finance/categories", label: "Categories", icon: SettingsIcon }
export const FINANCE_PLAN = FINANCE_NAV[1].items

export const inFinance = (pathname: string) => pathname === "/finance" || pathname.startsWith("/finance/")

/** Active tab; "/" and "/finance" match only themselves. */
export function isActive(pathname: string, href: string) {
  return href === "/" || href === "/finance" ? pathname === href : pathname.startsWith(href)
}
