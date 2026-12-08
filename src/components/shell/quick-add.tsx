"use client"

import { CalendarPlusIcon, CheckSquareIcon, NotebookPenIcon, PlusIcon, ReceiptIcon } from "lucide-react"
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "@/components/ui/sheet"
import { cn } from "@/lib/utils"

// HI-09: Tambah tugas, Catat transaksi, Tambah event, Tulis catatan.
// Form tiap modul dibangun di fasenya; sampai saat itu tombolnya nonaktif.
const ACTIONS = [
  { label: "Tambah tugas", icon: CheckSquareIcon, tone: "brand" },
  { label: "Catat transaksi", icon: ReceiptIcon, tone: "peach" },
  { label: "Tambah event", icon: CalendarPlusIcon, tone: "brand" },
  { label: "Tulis catatan", icon: NotebookPenIcon, tone: "peach" },
] as const

/** FAB "Tambah": oranye di bottom nav (mobile), teal di pojok kanan bawah (desktop). */
export function QuickAdd({ variant }: { variant: "nav" | "corner" }) {
  return (
    <Sheet>
      <SheetTrigger
        aria-label="Tambah"
        className={cn(
          "grid place-items-center rounded-full transition-colors duration-150",
          variant === "nav"
            ? "size-[52px] bg-orange text-on-orange"
            : "fixed right-6 bottom-6 z-40 hidden size-14 bg-action text-on-action shadow-fab hover:bg-action-hover md:grid",
        )}
      >
        <PlusIcon className="size-6" strokeWidth={2} />
      </SheetTrigger>
      <SheetContent side="bottom" className="mx-auto max-w-lg gap-4 px-5 pt-3">
        <span aria-hidden="true" className="mx-auto h-1 w-10 rounded-full bg-line-strong" />
        <SheetTitle className="text-xl leading-7 font-bold text-ink">Tambah</SheetTitle>
        <SheetDescription className="sr-only">Pilih jenis catatan baru</SheetDescription>
        <div className="grid grid-cols-2 gap-2">
          {ACTIONS.map(({ label, icon: Icon, tone }) => (
            <button
              key={label}
              disabled
              title="Segera hadir"
              className={cn(
                "flex h-[52px] items-center gap-2 rounded-md px-2 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-45",
                tone === "brand" ? "bg-brand-soft text-brand-ink" : "bg-peach-soft text-peach-ink",
              )}
            >
              <span className="grid size-[34px] flex-none place-items-center rounded-full bg-surface">
                <Icon className="size-[18px]" strokeWidth={1.75} aria-hidden="true" />
              </span>
              {label}
            </button>
          ))}
        </div>
        <p className="text-xs text-ink-muted">Form tambah cepat hadir bersama modulnya.</p>
      </SheetContent>
    </Sheet>
  )
}
