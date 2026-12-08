# Input

Kolom teks 44px dengan label di atas dan hint di bawah; varian pencarian berbentuk pill dengan bayangan kartu.

- Struktur: `.hr-field` > `label.hr-field-label` + `input.hr-input` + `.hr-field-hint`. Selalu pakai label yang terlihat, bukan placeholder saja.
- Error: `is-error` pada input dan hint, plus `aria-invalid="true"`. Pesan menjelaskan cara memperbaikinya.
- Pencarian: `label.hr-search` berisi ikon dan input. Dipakai di header, bukan di dalam form.
- Nominal: `inputmode="numeric"`, format `Rp` ditampilkan saat blur.
