import { FileTextIcon } from "lucide-react"
import type { Metadata } from "next"
import { ModulePlaceholder } from "@/components/shell/module-placeholder"

export const metadata: Metadata = { title: "Catatan · Lifo" }

export default function Page() {
  return <ModulePlaceholder title="Catatan" icon={FileTextIcon} empty="Belum ada catatan" text="Tulis ide atau catatan rapat pertamamu di sini." />
}