# TaskItem

Baris tugas di kartu putih `radius-md`: checkbox bulat, judul `body-strong`, meta waktu `caption`.

- Checkbox adalah `<button role="checkbox" aria-checked>` dengan kelas `hr-check`; saat selesai berisi centang dan baris diberi `data-done` (judul dicoret).
- Tenggat lewat: meta diberi `is-late` (warna `negative`) dan teks "Terlambat".
- Konsumen menyediakan judul, waktu, dan handler toggle; menu ⋮ opsional di kanan (`hr-btn-icon`).
