# DashboardDesktop

Mockup halaman Hari ini di desktop (1280×800): sidebar 220px, konten utama, dan rail kanan 320px, disusun hanya dari komponen sistem ini.

- **Kolom kiri:** `Sidebar` slate dengan logo Lifo, enam modul, Pengaturan, dan profil di bawah.
- **Konten utama:** `PageHeader` (sapaan dengan nama disorot peach + pencarian + notifikasi) → 4 `StatTile` putih → `HighlightCard` target (teal) → `TaskItem` dalam kartu + `DonutChart` pengeluaran.
- **Rail kanan:** `HighlightCard` saldo (inverse, slate) → `Agenda` (week strip + timeline) → `SubscriptionList` ringkas yang jatuh tempo.
- Satu kartu teal, satu kartu slate; sisanya putih dengan ikon bertone teal atau peach. Oranye hanya titik kecil (notifikasi, FAB).
- Jarak antar blok `space-6`, antar tile `space-3`. Jangan menambah blok baru di atas sapaan; kalau perlu lebih banyak konten, tambah ke bawah dan biarkan halaman scroll.
