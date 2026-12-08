# HighlightCard

Kartu berwarna penuh untuk hal terpenting di layar. Varian default teal (`brand`) untuk target; `is-peach` untuk total langganan; `is-inverse` slate untuk saldo. Paling banyak satu kartu berwarna dan satu kartu slate per layar.

- Struktur: `.hr-hero` > `.hr-hero-label` (ikon + overline) > `.hr-hero-title` + `.hr-hero-sub` **atau** `.hr-hero-value` + `.hr-delta`; opsional `.hr-hero-foot` dengan progress, dan `.hr-hero-btn` di kanan atas.
- Teks memakai `on-brand` (teal), `on-peach` (peach), atau `on-inverse` (slate). Dua cincin garis tipis di pojok kanan sudah otomatis dari CSS; jangan tambah gambar atau gradien.
- Progress di dalam kartu berwarna memakai warna teksnya sendiri dengan track transparan.
- Kalau sudah ada HighlightCard, tombol utama layar itu jangan `hr-btn-primary`; pakai `hr-btn-soft`.
