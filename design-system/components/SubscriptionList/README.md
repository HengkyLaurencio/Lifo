# SubscriptionList

Daftar langganan berulang: logo inisial dalam kotak bertone, nama, siklus dan tanggal tagihan berikutnya, nominal, dan chip jatuh tempo.

- Struktur: `.hr-sub` > `.hr-sub-logo.hr-tone-*` (huruf pertama, bukan logo merek) + `.hr-sub-body` + `.hr-sub-right` (`.hr-sub-amount` + chip).
- Chip jatuh tempo: hari ini atau terlambat → `hr-chip-danger`; ≤7 hari → `hr-tone-peach` ("4 hari lagi"); selebihnya tanpa chip. Ukuran `hr-chip-sm`.
- Langganan yang dijeda: `is-paused` (nama dan nominal `ink-muted`, meta "dijeda"); tidak ikut total.
- Ringkasan memakai `HighlightCard`: total per bulan (tahunan dibagi 12), jumlah aktif, dan perkiraan per tahun.
- Perilaku: ingatkan H-1 dan pada hari H; pada tanggal tagihan, buat transaksi otomatis berkategori "Langganan" yang bisa dikonfirmasi atau dibatalkan dari toast.
- Di rail desktop dan kartu saldo cukup tampilkan versi ringkas (tanggal saja) untuk yang jatuh tempo dalam 7 hari.
