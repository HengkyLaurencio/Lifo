import { RepeatIcon } from "lucide-react"
import type { Metadata } from "next"
import { ModulePlaceholder } from "@/components/shell/module-placeholder"

export const metadata: Metadata = { title: "Langganan · Lifo" }

export default function Page() {
  return <ModulePlaceholder title="Langganan" icon={RepeatIcon} empty="Belum ada langganan" text="Tambah langganan supaya tagihan tidak terlewat." />
}