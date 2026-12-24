import {
  ArrowLeftRightIcon,
  ChartColumnIcon,
  CalendarDaysIcon,
  CircleCheckBigIcon,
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
  WalletIcon,
} from "lucide-react"

export type NavItem = { href: string; label: string; icon: LucideIcon }

/** The main pages, in order. The Assistant is a button (TopNav, AssistantPanel), not a nav item. */
export const NAV: NavItem[] = [
  { href: "/", label: "Today", icon: HouseIcon },
  { href: "/todo", label: "Todo", icon: ListChecksIcon },
  { href: "/agenda", label: "Agenda", icon: CalendarDaysIcon },
  { href: "/notes", label: "Notes", icon: FileTextIcon },
  { href: "/finance", label: "Finance", icon: WalletIcon },
]

/** Not in the top nav: opened from Today, the palette and the phone's More menu. */
export const HABITS: NavItem = { href: "/habits", label: "Habits", icon: CircleCheckBigIcon }

/** Finance's sections: a side menu (≥768px), a scrolling tab row under the title on phones. */
export const FINANCE_NAV: NavItem[] = [
  { href: "/finance", label: "Overview", icon: LayoutDashboardIcon },
  { href: "/finance/transactions", label: "Transactions", icon: ArrowLeftRightIcon },
  { href: "/finance/budgets", label: "Budgets", icon: PiggyBankIcon },
  { href: "/finance/subscriptions", label: "Bills & Subscriptions", icon: RepeatIcon },
  { href: "/finance/goals", label: "Goals", icon: TargetIcon },
  { href: "/finance/accounts", label: "Accounts", icon: LandmarkIcon },
  { href: "/finance/debts", label: "Debts", icon: HandCoinsIcon },
  { href: "/finance/report", label: "Report", icon: ChartColumnIcon },
  { href: "/finance/categories", label: "Categories", icon: SettingsIcon },
]

/** Active main page; "/" matches only itself. */
export function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === href : pathname.startsWith(href)
}
