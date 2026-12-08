import { RepeatIcon } from "lucide-react"
import type { Metadata } from "next"
import { ModulePlaceholder } from "@/components/shell/module-placeholder"

export const metadata: Metadata = { title: "Subscriptions · Lifo" }

export default function Page() {
  return <ModulePlaceholder title="Subscriptions" icon={RepeatIcon} empty="No subscriptions yet" text="Add a subscription so no bill slips by." />
}