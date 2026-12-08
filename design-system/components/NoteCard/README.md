# NoteCard

Kartu ringkas catatan: chip tag, judul, dua baris pratinjau, lalu tanggal; dipakai di grid catatan dan rail desktop.

- Struktur: `.hr-note` > chip `hr-tone-*` + `.hr-note-title` + `.hr-note-body` (dipotong 2 baris) + `.hr-note-foot`.
- Tone chip mengikuti tag, bukan modul: tetapkan satu tone per tag dan pakai konsisten.
- Grid catatan: kolom minimal 240px, jarak `space-3`. Catatan yang dipin tampil pertama dengan ikon pin di footer.
