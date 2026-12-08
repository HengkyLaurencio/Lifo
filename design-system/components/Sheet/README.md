# Sheet

Bottom sheet di atas `scrim` untuk membuat item baru dari FAB: pilih jenis, isi 2–3 kolom, simpan.

- Struktur: `.hr-scrim` > `.hr-sheet[role=dialog][aria-modal]` > handle + judul + `Segmented` (`is-full`) + `Input` + chip kategori + satu `hr-btn-primary`.
- Maksimal tiga kolom wajib; detail lain diisi nanti dari halaman item. Fokus masuk ke kolom pertama, Escape dan ketuk scrim menutup.
- Desktop: tampil sebagai dialog 440px di tengah dengan radius `radius-lg` di keempat sudut.
