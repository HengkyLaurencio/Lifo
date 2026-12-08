# Modul Catatan

Catatan menyimpan teks bebas: ide, catatan kuliah, notulen rapat, daftar belanja. Ringan seperti aplikasi notes di HP, dengan label dan tautan ke event.

## Kegunaan

- Menangkap ide dalam hitungan detik sebelum lupa.
- Menemukan kembali catatan lama lewat pencarian dan label.
- Menyimpan notulen langsung dari event rapat atau kuliah.

## Fitur

| ID | Fitur | Deskripsi | Prioritas |
| --- | --- | --- | --- |
| CT-01 | Tulis cepat | Judul opsional + isi; tersimpan otomatis setiap 1 detik setelah berhenti mengetik | P0 |
| CT-02 | Format dasar | Tebal, miring, daftar berpoin/bernomor, tautan (disimpan sebagai Markdown) | P0 |
| CT-03 | Daftar catatan | Kartu grid (desktop) atau list (mobile), urut terakhir diubah; potongan isi 2 baris | P0 |
| CT-04 | Sematkan | Catatan disematkan tampil paling atas | P0 |
| CT-05 | Cari | Pencarian teks penuh pada judul dan isi | P0 |
| CT-06 | Hapus & Sampah | Hapus masuk Sampah 30 hari, bisa dipulihkan | P0 |
| CT-07 | Label | Label yang sama dengan Todo; filter per label | P1 |
| CT-08 | Checklist | Baris centang di dalam catatan (daftar belanja); bisa diubah jadi tugas Todo | P1 |
| CT-09 | Tautan ke event | Catatan dibuat dari event Agenda menyimpan tautan dan tampil di detail event | P1 |
| CT-10 | Warna kartu | Tone teal atau peach untuk membedakan | P1 |
| CT-11 | Lampiran gambar | Sisipkan foto (papan tulis, struk) | P2 |

## Alur utama

1. Tombol + → Tulis catatan → langsung fokus di isi → ketik → kembali; catatan tersimpan tanpa tombol Simpan.
2. Dari event "Rapat tim magang" → Tulis catatan → judul terisi "Rapat tim magang · 8 Des" dan tertaut ke event.
3. Cari "bab 3" → hasil dengan kata yang disorot.

## Aturan bisnis

- Catatan kosong (tanpa judul dan isi) tidak disimpan.
- Judul kosong → baris pertama isi dipakai sebagai judul tampilan.
- Isi maksimum 100.000 karakter per catatan.
- Menghapus event tidak menghapus catatannya; tautan menjadi kosong.

## Kriteria penerimaan

- [ ] Tidak ada ketikan yang hilang saat aplikasi ditutup mendadak (simpan lokal dulu).
- [ ] Pencarian menemukan kata di isi untuk 5.000 catatan dalam < 300 ms.
- [ ] Catatan yang dipulihkan dari Sampah kembali dengan label dan tautannya.

## Data

Tabel `notes`, `labels`, `note_labels` (lihat tab ERD).
