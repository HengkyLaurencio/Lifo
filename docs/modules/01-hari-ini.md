# Modul Hari ini

Hari ini adalah layar pertama setelah login: satu halaman yang merangkum tugas, uang, jadwal, dan tagihan hari ini, lalu membawa pengguna ke modul yang tepat dengan satu ketukan. Modul ini hanya membaca data; semua penulisan terjadi di modul asal.

## Kegunaan

- Menjawab "hari ini aku harus apa" dalam ≤ 5 detik tanpa membuka modul lain.
- Menjadi pintu masuk tambah cepat (tombol +) untuk semua jenis data.
- Memberi dorongan ringan lewat target minggu ini dan sapaan yang mengikuti jam.

## Fitur

| ID | Fitur | Deskripsi | Prioritas |
| --- | --- | --- | --- |
| HI-01 | Sapaan | "Selamat pagi/siang/sore/malam, {nama}" sesuai jam lokal (04–11, 11–15, 15–18, 18–04) dan tanggal hari ini | P0 |
| HI-02 | 4 stat tile | Tugas selesai (x/y hari ini), pengeluaran hari ini, jumlah event hari ini, tagihan ≤ 7 hari; tiap tile membuka modulnya | P0 |
| HI-03 | Target minggu ini | Kartu teal: progres tugas selesai minggu ini vs target (bawaan 80%), dengan kalimat penyemangat | P0 |
| HI-04 | Kartu saldo | Total saldo semua akun + perubahan vs bulan lalu; disembunyikan dengan ikon mata | P0 |
| HI-05 | Tugas hari ini | Maks. 5 tugas: terlambat dulu, lalu tenggat hari ini urut jam; centang langsung dari sini | P0 |
| HI-06 | Agenda ringkas | Strip 7 hari + timeline event hari ini; event yang sedang berlangsung ditandai | P0 |
| HI-07 | Jatuh tempo | 2–3 langganan terdekat (≤ 7 hari) dengan chip "Hari ini" / "x hari lagi" | P0 |
| HI-08 | Pengeluaran bulan ini | Donut 4 segmen per kategori + persen budget terpakai | P0 |
| HI-09 | Tombol + global | Sheet pilihan: Tambah tugas, Catat transaksi, Tambah event, Tulis catatan | P0 |
| HI-10 | Atur kartu | Pengguna menyembunyikan atau mengurutkan ulang kartu | P1 |
| HI-11 | Ringkasan malam | Notifikasi 21.00: tugas belum selesai + total pengeluaran hari ini, opsi geser ke besok | P1 |
| HI-12 | Ringkasan mingguan | Kartu setiap Senin: minggu lalu vs minggu ini (tugas, uang) | P2 |

## Alur utama

1. Pengguna membuka aplikasi → Hari ini memuat ringkasan dari cache, lalu memperbarui dari server.
2. Pengguna mencentang tugas di kartu Tugas → tile "Tugas selesai" dan target minggu ini ikut naik, toast "Tugas ditandai selesai · Urungkan".
3. Pengguna mengetuk tile atau kartu → pindah ke modul terkait dengan filter yang sesuai (misalnya Keuangan → Hari ini).

## Aturan bisnis

- "Hari ini" mengikuti zona waktu di Pengaturan; pergantian hari pukul 00.00 lokal.
- Pengeluaran hari ini = jumlah transaksi tipe keluar bertanggal hari ini, tanpa transfer antar akun.
- Tagihan dekat = langganan aktif dengan tanggal tagihan berikutnya ≤ 7 hari; yang dijeda tidak dihitung.
- Data kosong menampilkan empty state dengan satu ajakan ("Belum ada tugas hari ini. Tambah satu tugas kecil.").

## Kriteria penerimaan

- [ ] Layar tampil < 1,5 detik di 4G dengan 500 tugas dan 2.000 transaksi.
- [ ] Mencentang tugas memperbarui tile, target, dan daftar tanpa memuat ulang halaman.
- [ ] Semua angka sama dengan angka di modul asalnya.
- [ ] Tampilan desktop dan mobile sesuai mockup DashboardDesktop dan DashboardMobile.

## Data yang dipakai

Tidak ada tabel sendiri. Membaca `tasks`, `events`, `transactions`, `accounts`, `budgets`, `subscriptions`, dan `user_settings` (lihat tab ERD).
