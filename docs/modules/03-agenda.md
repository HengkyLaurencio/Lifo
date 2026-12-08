# Modul Agenda

Agenda adalah kalender pribadi: jadwal kuliah, rapat, dan acara yang terikat pada jam tertentu. Berbeda dengan Todo, event punya jam mulai dan selesai dan tidak dicentang.

## Kegunaan

- Tahu ke mana harus pergi dan jam berapa, hari ini dan minggu ini.
- Menyimpan jadwal berulang (kuliah tiap Selasa) sekali saja.
- Diingatkan sebelum acara mulai.

## Fitur

| ID | Fitur | Deskripsi | Prioritas |
| --- | --- | --- | --- |
| AG-01 | Tambah event | Judul, tanggal, jam mulai–selesai atau seharian, lokasi/link, catatan, kalender | P0 |
| AG-02 | Tampilan minggu | Strip 7 hari dengan titik penanda hari yang ada event; ketuk hari → timeline hari itu | P0 |
| AG-03 | Timeline hari | Event urut jam; event yang sedang berlangsung ditandai titik terisi | P0 |
| AG-04 | Kalender (kategori) | Beberapa kalender berwarna teal/peach (Kuliah, Kerja, Pribadi); tampilkan/sembunyikan per kalender | P0 |
| AG-05 | Event berulang | Harian, mingguan (pilih hari), bulanan, tahunan; sampai tanggal tertentu atau selamanya | P0 |
| AG-06 | Ubah satu atau semua | Saat mengubah/menghapus event berulang: "Hanya yang ini" atau "Ini dan berikutnya" | P0 |
| AG-07 | Pengingat | 0, 5, 15, 30, 60 menit atau 1 hari sebelumnya; bisa lebih dari satu | P0 |
| AG-08 | Tampilan bulan | Grid bulan dengan jumlah event per hari | P1 |
| AG-09 | Catatan rapat | Tombol "Tulis catatan" di event → membuat catatan yang tertaut ke event | P1 |
| AG-10 | Tugas & tagihan di kalender | Tampilkan tenggat tugas dan tanggal tagihan langganan sebagai penanda (tidak bisa diedit di sini) | P1 |
| AG-11 | Sinkron Google Calendar | Impor satu arah, lalu dua arah | P2 |

## Alur utama

1. Tombol + → Tambah event → isi judul, jam, pengulangan → Simpan → event muncul di strip minggu dan Hari ini.
2. Pengingat terkirim sesuai menit yang dipilih; ketuk notifikasi → detail event.
3. Ubah jam satu pertemuan kuliah → pilih "Hanya yang ini" → dibuat pengecualian, seri tetap utuh.

## Aturan bisnis

- Waktu disimpan dalam UTC (`timestamptz`) dan ditampilkan di zona waktu pengguna; event seharian disimpan sebagai tanggal.
- Jam selesai harus setelah jam mulai; durasi bawaan 1 jam.
- Pengulangan memakai aturan RRULE (RFC 5545); kejadian dihitung saat dibaca, tidak disimpan satu per satu.
- Pengecualian (satu kejadian diubah atau dibatalkan) disimpan terpisah dan menimpa kejadian dari aturan.
- Menghapus kalender meminta konfirmasi dan menghapus semua event di dalamnya.

## Kriteria penerimaan

- [ ] Event berulang mingguan tampil benar selama 52 minggu ke depan.
- [ ] Mengubah "Hanya yang ini" tidak mengubah kejadian lain.
- [ ] Pengingat terkirim maksimal 1 menit dari jadwal.
- [ ] Event lintas tengah malam tampil di kedua hari.

## Data

Tabel `calendars`, `events`, `event_exceptions`, `event_reminders` (lihat tab ERD).
