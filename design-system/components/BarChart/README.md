# BarChart

Bar vertikal pill untuk tren bulanan; bulan berjalan `action` dengan label nilai, bulan lain `line-strong`.

- Struktur: `.hr-bars` (tinggi lewat `--h`) > `.hr-bar` (`i` dengan `height:%` + label bulan). Bulan berjalan: `is-current` + `.hr-bar-tip`.
- 6 bulan di mobile, 12 di desktop. Tanpa garis grid dan sumbu Y; nilai muncul di tooltip saat disentuh.
