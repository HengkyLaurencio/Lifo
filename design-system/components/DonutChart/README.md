# DonutChart

Donut tebal 14 unit (viewBox 100) untuk komposisi pengeluaran per kategori, dengan total di tengah dan legenda persen.

- Maksimal 4 segmen: tiga kategori terbesar lalu "Lainnya". Warna berurutan: `brand-ink`, `brand`, `peach-ink`, lalu `line-strong` untuk Lainnya. Tidak ada warna lain.
- Setiap segmen dipisah celah tipis; track di belakangnya `surface-sunken`.
- Legenda wajib (persen sebagai teks); seluruh donut diberi `role="img"` dan `aria-label` berisi semua angka.
