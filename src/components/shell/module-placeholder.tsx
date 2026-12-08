import type { LucideIcon } from "lucide-react"
import { EmptyState } from "@/components/empty-state"
import { PageHeader, PageTitle } from "@/components/shell/page-header"

/** Halaman modul sebelum fasenya dibangun. */
export function ModulePlaceholder({ title, icon, empty, text }: { title: string; icon: LucideIcon; empty: string; text: string }) {
  return (
    <>
      <PageHeader eyebrow="Lifo">
        <PageTitle>{title}</PageTitle>
      </PageHeader>
      <section className="rounded-lg bg-surface p-5 shadow-card">
        <EmptyState icon={icon} title={empty} text={text} />
      </section>
    </>
  )
}
