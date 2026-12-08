# DashboardMobile

Mockup empat layar mobile (375×812): Hari ini, Keuangan, Langganan, dan Agenda, dengan `BottomNav` slate melayang dan FAB oranye di tengah.

- **Hari ini:** avatar + sapaan → 3 `StatTile` → `HighlightCard` target (teal) → 3 tugas.
- **Keuangan:** judul halaman → `HighlightCard` saldo (inverse) → `BarChart` 6 bulan → `TransactionRow`.
- **Langganan:** dibuka dari tab Keuangan. `HighlightCard` total per bulan (peach) → jatuh tempo minggu ini → sisanya.
- **Agenda:** judul + tombol soft "Event" → week strip → timeline hari ini → `NoteCard` terkait.
- Padding layar `space-4`, jarak antar blok `space-4`. Sisakan 112px di bawah konten agar tidak tertutup bottom nav.
