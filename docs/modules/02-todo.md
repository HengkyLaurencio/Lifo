# Modul Todo

Todo menyimpan semua tugas pengguna: dari yang bertenggat jam tertentu sampai ide kecil tanpa tanggal. Tugas dikelompokkan dalam daftar (Kuliah, Kerja, Pribadi) dan bisa diberi label serta prioritas.

## Kegunaan

- Mencatat tugas dalam satu baris, lalu melupakannya sampai waktunya tiba.
- Melihat apa yang harus selesai hari ini, yang terlambat, dan yang akan datang.
- Mengukur kemajuan mingguan (dipakai kartu target di Hari ini).

## Fitur

| ID | Fitur | Deskripsi | Prioritas |
| --- | --- | --- | --- |
| TD-01 | Tambah cepat | Satu kolom judul; tanggal, jam, dan daftar dikenali dari teks ("rapat besok 14.00 #kerja") atau dipilih lewat chip | P0 |
| TD-02 | Tenggat | Tanggal saja atau tanggal + jam; tugas lewat tenggat ditandai "Terlambat" (merah) | P0 |
| TD-03 | Prioritas | Tidak ada, Rendah, Sedang, Penting; Penting tampil sebagai chip peach | P0 |
| TD-04 | Daftar | Membuat, mengganti nama, mengurutkan, mengarsipkan daftar; daftar bawaan "Kotak masuk" | P0 |
| TD-05 | Selesai & urungkan | Centang = selesai + toast Urungkan 5 detik; tugas selesai tampil dicoret di bagian bawah | P0 |
| TD-06 | Tampilan cepat | Hari ini, Mendatang (7 hari), Terlambat, Tanpa tanggal, Selesai | P0 |
| TD-07 | Edit & hapus | Ubah semua isian; hapus masuk Sampah 30 hari | P0 |
| TD-08 | Pengingat | Notifikasi pada jam tenggat atau x menit sebelumnya | P0 |
| TD-09 | Label | Label bebas (#skripsi) dipakai bersama modul Catatan; filter per label | P1 |
| TD-10 | Subtugas | Satu tingkat subtugas dengan progres x/y pada tugas induk | P1 |
| TD-11 | Tugas berulang | Harian, mingguan (pilih hari), bulanan, tiap x hari; tugas berikutnya dibuat saat yang sekarang selesai | P1 |
| TD-12 | Geser ke besok | Satu aksi untuk semua tugas yang belum selesai hari ini | P1 |
| TD-13 | Urutkan manual | Seret untuk mengurutkan dalam satu daftar | P1 |
| TD-14 | Tugas dari event | Buat tugas persiapan dari sebuah event Agenda (tertaut) | P2 |

## Alur utama

1. Tombol + → Tambah tugas → ketik judul → pilih chip Hari ini / Besok / tanggal → Simpan. Tugas muncul di Hari ini bila bertenggat hari ini.
2. Di daftar, ketuk lingkaran centang → tugas selesai, `completed_at` diisi, progres minggu naik.
3. Ketuk tugas → sheet detail: judul, catatan, tenggat, prioritas, daftar, label, subtugas, pengulangan.

## Aturan bisnis

- Status tugas: `open` atau `done`; "terlambat" dihitung, tidak disimpan (open dan tenggat < sekarang).
- Tugas tanpa jam dianggap jatuh tempo pukul 23.59 hari itu.
- Target minggu ini = tugas selesai Senin–Minggu ÷ tugas bertenggat di minggu itu, dibandingkan target di Pengaturan.
- Menghapus daftar memindahkan tugasnya ke Kotak masuk, bukan ikut terhapus.
- Tugas berulang: menyelesaikan satu kejadian membuat tugas baru dengan tenggat berikutnya; riwayat tetap tersimpan.

## Kriteria penerimaan

- [ ] Tugas baru bisa dibuat dalam ≤ 3 ketukan dan ≤ 8 detik.
- [ ] Urungkan mengembalikan status tugas persis seperti sebelumnya.
- [ ] Tampilan Terlambat hanya berisi tugas open dengan tenggat lewat.
- [ ] Tugas yang dibuat offline muncul di perangkat lain setelah online.

## Data

Tabel `task_lists`, `tasks`, `labels`, `task_labels` (lihat tab ERD).
