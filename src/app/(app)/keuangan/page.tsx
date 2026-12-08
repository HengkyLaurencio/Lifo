import { WalletIcon } from "lucide-react"
import type { Metadata } from "next"
import { ModulePlaceholder } from "@/components/shell/module-placeholder"

export const metadata: Metadata = { title: "Keuangan · Lifo" }

export default function Page() {
  return <ModulePlaceholder title="Keuangan" icon={WalletIcon} empty="Belum ada transaksi bulan ini" text="Catat pemasukan dan pengeluaran pertamamu di sini." />
}