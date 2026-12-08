import { ListChecksIcon } from "lucide-react"
import type { Metadata } from "next"
import { ModulePlaceholder } from "@/components/shell/module-placeholder"

export const metadata: Metadata = { title: "Todo · Lifo" }

export default function Page() {
  return <ModulePlaceholder title="Todo" icon={ListChecksIcon} empty="Belum ada tugas" text="Tambah tugas pertamamu. Modul Todo dibangun di fase berikutnya." />
}