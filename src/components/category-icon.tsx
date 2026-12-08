import {
  ArrowLeftRightIcon,
  BanknoteIcon,
  BookOpenIcon,
  BriefcaseIcon,
  BusIcon,
  CarIcon,
  ClapperboardIcon,
  CoffeeIcon,
  EllipsisIcon,
  FuelIcon,
  Gamepad2Icon,
  GiftIcon,
  GraduationCapIcon,
  HeartPulseIcon,
  HouseIcon,
  PiggyBankIcon,
  PlaneIcon,
  ReceiptIcon,
  RepeatIcon,
  ShirtIcon,
  ShoppingBagIcon,
  ShoppingCartIcon,
  SmartphoneIcon,
  UtensilsIcon,
  WifiIcon,
  type LucideIcon,
} from "lucide-react"
import type { CategoryIcon as Name } from "@/lib/finance"
import { cn } from "@/lib/utils"

export const ICONS: Record<Name, LucideIcon> = {
  utensils: UtensilsIcon,
  coffee: CoffeeIcon,
  "shopping-cart": ShoppingCartIcon,
  "shopping-bag": ShoppingBagIcon,
  bus: BusIcon,
  car: CarIcon,
  fuel: FuelIcon,
  plane: PlaneIcon,
  receipt: ReceiptIcon,
  home: HouseIcon,
  wifi: WifiIcon,
  smartphone: SmartphoneIcon,
  repeat: RepeatIcon,
  clapperboard: ClapperboardIcon,
  "gamepad-2": Gamepad2Icon,
  shirt: ShirtIcon,
  "heart-pulse": HeartPulseIcon,
  "graduation-cap": GraduationCapIcon,
  "book-open": BookOpenIcon,
  gift: GiftIcon,
  banknote: BanknoteIcon,
  briefcase: BriefcaseIcon,
  "piggy-bank": PiggyBankIcon,
  ellipsis: EllipsisIcon,
}

/** The category icon in a toned 40px square (TransactionRow .hr-txn-icon); transfers get a neutral arrow. */
export function CategoryIcon({ icon, tone, size = "md" }: { icon: string | null; tone: "brand" | "peach" | null; size?: "sm" | "md" }) {
  const Icon = icon ? (ICONS[icon as Name] ?? EllipsisIcon) : ArrowLeftRightIcon
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid flex-none place-items-center rounded-md",
        size === "md" ? "size-10" : "size-8",
        !tone ? "bg-sunken text-ink-muted" : tone === "peach" ? "bg-peach-soft text-peach-ink" : "bg-brand-soft text-brand-ink",
      )}
    >
      <Icon className={size === "md" ? "size-5" : "size-4"} strokeWidth={1.75} />
    </span>
  )
}
