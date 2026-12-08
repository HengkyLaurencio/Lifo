import { CheckIcon, WalletIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { ThemeToggle } from "@/components/theme-toggle"

// Halaman sementara Fase 0: cek pemetaan token → Tailwind/shadcn di kedua tema.
export default function Page() {
  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-6 p-6">
      <h1 className="font-display text-[34px] leading-10 font-bold tracking-[-0.03em]">
        Selamat pagi, <span className="rounded-full bg-peach px-2 text-on-peach">Rina</span>
      </h1>
      <ThemeToggle />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {["Tugas", "Pengeluaran", "Event", "Tagihan"].map((t, i) => (
          <div key={t} className="flex flex-col gap-3 rounded-lg bg-surface p-4 shadow-card">
            <span className={`grid size-9 place-items-center rounded-full ${i === 3 ? "bg-peach-soft text-peach-ink" : "bg-brand-soft text-brand-ink"}`}>
              <CheckIcon className="size-[18px]" />
            </span>
            <span className="font-display text-[26px] leading-[30px] font-bold tracking-[-0.02em] tabular-nums">3/5</span>
            <span className="text-xs text-ink-muted">{t}</span>
          </div>
        ))}
      </div>
      <div className="rounded-lg bg-brand p-5 text-on-brand">Target minggu ini · 64%</div>
      <div className="flex items-center gap-3 rounded-lg bg-inverse p-5 text-on-inverse">
        <WalletIcon /> <span className="font-display text-[34px] font-bold tabular-nums">Rp4.560.000</span>
      </div>
      <div className="flex flex-wrap gap-3">
        <Button variant="primary">Simpan</Button>
        <Button>Batal</Button>
        <Button variant="soft">Tambah tugas</Button>
        <Button variant="link">Lihat semua</Button>
        <span className="inline-flex h-7 items-center rounded-full bg-peach-soft px-3 text-xs font-semibold text-peach-ink">Penting</span>
        <span className="text-negative">Terlambat</span>
        <span className="text-positive">+Rp2.000.000</span>
      </div>
      <label className="flex flex-col gap-1.5">
        <span className="text-[13px] font-semibold">Nominal</span>
        <Input inputMode="numeric" placeholder="Rp0" />
        <span className="text-xs text-ink-muted">Format Rp tampil saat keluar dari kolom.</span>
      </label>
    </main>
  )
}
