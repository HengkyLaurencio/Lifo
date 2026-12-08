# PageHeader

Kepala halaman: eyebrow tanggal, judul besar Bricolage Grotesque, lalu aksi di kanan (pencarian, notifikasi, avatar, atau satu tombol primer).

- Halaman Hari ini memakai `hr-greeting` (sapaan, `greeting`). Halaman modul memakai `hr-page-title` (`display-sm`). Keduanya Bricolage Grotesque.
- Struktur: `.hr-header` > `.hr-header-text` (`.hr-eyebrow` + judul) + aksi.
- Nama di sapaan dibungkus `.hr-hl` (sorotan peach berbentuk pill). Sapaan mengikuti jam: Selamat pagi (04–11), siang (11–15), sore (15–18), malam (18–04).
- Titik notifikasi: tambahkan `hr-has-dot` pada tombol ikon dan sebutkan jumlahnya di `aria-label`.
