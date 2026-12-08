import { FileTextIcon } from "lucide-react"
import type { Metadata } from "next"
import { ModulePlaceholder } from "@/components/shell/module-placeholder"

export const metadata: Metadata = { title: "Notes · Lifo" }

export default function Page() {
  return <ModulePlaceholder title="Notes" icon={FileTextIcon} empty="No notes yet" text="Write your first idea or meeting note here." />
}