import { BellIcon, SearchIcon } from "lucide-react"
import Link from "next/link"
import { Avatar } from "@/components/avatar"
import { requireUnlocked } from "@/lib/session"

/**
 * PageHeader: eyebrow + judul Bricolage, lalu pencarian, notifikasi, avatar.
 * Pencarian global (AK-13) dan pusat notifikasi (AK-09) diaktifkan di fase berikutnya.
 */
export async function PageHeader({ eyebrow, children }: { eyebrow: string; children: React.ReactNode }) {
  const { user } = await requireUnlocked()
  return (
    <header className="flex items-center gap-3">
      <div className="min-w-0 flex-1">
        <p className="text-[13px] leading-[18px] font-medium text-ink-muted">{eyebrow}</p>
        {children}
      </div>
      <label className="relative hidden items-center lg:flex">
        <SearchIcon className="pointer-events-none absolute left-3.5 size-5 text-ink-muted" strokeWidth={1.75} aria-hidden="true" />
        <span className="sr-only">Cari</span>
        <input
          type="search"
          disabled
          placeholder="Cari tugas, transaksi, catatan…"
          title="Pencarian hadir di fase berikutnya"
          className="h-11 w-64 rounded-full border border-line bg-surface pr-4 pl-[42px] text-[15px] shadow-card placeholder:text-ink-muted disabled:cursor-not-allowed"
        />
      </label>
      <button
        type="button"
        disabled
        aria-label="Notifikasi"
        title="Pusat notifikasi hadir di fase berikutnya"
        className="grid size-10 place-items-center rounded-full border border-line bg-surface disabled:cursor-not-allowed"
      >
        <BellIcon className="size-5" strokeWidth={1.75} />
      </button>
      <Link href="/pengaturan" aria-label="Pengaturan akun" className="rounded-full md:hidden">
        <Avatar name={user.name} image={user.image} />
      </Link>
    </header>
  )
}

export function PageTitle({ children }: { children: React.ReactNode }) {
  return <h1 className="mt-0.5 font-display text-[30px] leading-[34px] font-bold tracking-[-0.03em]">{children}</h1>
}
