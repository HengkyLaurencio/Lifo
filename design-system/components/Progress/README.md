# Progress

Bar pill 8px dan cincin (ring) untuk target mingguan dan budget per kategori.

- Bar: `.hr-progress > span` dengan `style="width:70%"`. Warna lewat `--bar` (default `action`); budget >100% pakai `--bar: var(--negative)`.
- Ring: `.hr-ring` berisi SVG dua lingkaran (`.hr-ring-track`, `.hr-ring-fill` dengan `stroke-dasharray`) dan angka di tengah.
- Selalu tulis angkanya ("70%", "Rp640rb / Rp800rb") di dekatnya; beri `role="progressbar"` dan `aria-valuenow`.
