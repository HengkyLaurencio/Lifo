import type { LucideIcon } from "lucide-react"
import { cn } from "@/lib/utils"

/** EmptyState: ikon bertone, judul, satu kalimat, satu aksi (tombol soft). */
export function EmptyState({
  icon: Icon,
  title,
  text,
  tone = "brand",
  action,
}: {
  icon: LucideIcon
  title: string
  text: string
  tone?: "brand" | "peach"
  action?: React.ReactNode
}) {
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-8 text-center">
      <span
        className={cn(
          "mb-2 grid size-14 place-items-center rounded-full",
          tone === "brand" ? "bg-brand-soft text-brand-ink" : "bg-peach-soft text-peach-ink",
        )}
      >
        <Icon className="size-[26px]" strokeWidth={1.75} aria-hidden="true" />
      </span>
      <h2 className="text-base leading-6 font-bold">{title}</h2>
      <p className="mb-3 max-w-[260px] text-sm leading-5 text-ink-muted">{text}</p>
      {action}
    </div>
  )
}
