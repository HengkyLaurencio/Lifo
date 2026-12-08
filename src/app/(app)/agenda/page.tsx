import { CalendarDaysIcon } from "lucide-react"
import type { Metadata } from "next"
import { ModulePlaceholder } from "@/components/shell/module-placeholder"

export const metadata: Metadata = { title: "Agenda · Lifo" }

export default function Page() {
  return <ModulePlaceholder title="Agenda" icon={CalendarDaysIcon} empty="Belum ada event minggu ini" text="Jadwal kuliah dan rapat akan tampil di sini." />
}