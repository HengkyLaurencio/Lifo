import { CalendarDaysIcon } from "lucide-react"
import type { Metadata } from "next"
import { ModulePlaceholder } from "@/components/shell/module-placeholder"

export const metadata: Metadata = { title: "Agenda · Lifo" }

export default function Page() {
  return <ModulePlaceholder title="Agenda" icon={CalendarDaysIcon} empty="No events this week" text="Classes and meetings will show up here." />
}