import { ListChecksIcon } from "lucide-react"
import type { Metadata } from "next"
import { ModulePlaceholder } from "@/components/shell/module-placeholder"

export const metadata: Metadata = { title: "Todo · Lifo" }

export default function Page() {
  return <ModulePlaceholder title="Todo" icon={ListChecksIcon} empty="No tasks yet" text="Add your first task. The Todo module is built in the next phase." />
}