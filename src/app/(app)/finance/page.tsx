import { WalletIcon } from "lucide-react"
import type { Metadata } from "next"
import { ModulePlaceholder } from "@/components/shell/module-placeholder"

export const metadata: Metadata = { title: "Finance · Lifo" }

export default function Page() {
  return <ModulePlaceholder title="Finance" icon={WalletIcon} empty="No transactions this month" text="Log your first income or expense here." />
}