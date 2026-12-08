# Modul Langganan

Langganan mencatat semua tagihan rutin (Spotify, Netflix, Google One, Canva, kos, internet) dan mengingatkan sebelum ditagih. Dibuka dari tab Keuangan di mobile dan dari sidebar di desktop.

## Kegunaan

- Tidak ada lagi tagihan yang lewat tanpa disadari.
- Tahu total biaya langganan per bulan dan per tahun.
- Menjadikan setiap tagihan sebuah transaksi tanpa mengetik ulang.

## Fitur

| ID | Fitur | Deskripsi | Prioritas |
| --- | --- | --- | --- |
| LG-01 | Tambah langganan | Nama, nominal, siklus (mingguan/bulanan/tahunan, tiap x), tanggal tagihan berikutnya, akun pembayar, kategori | P0 |
| LG-02 | Daftar langganan | Urut tanggal tagihan terdekat; logo inisial dengan tone teal/peach; chip "Hari ini", "x hari lagi" | P0 |
| LG-03 | Total | Kartu peach: total per bulan (tahunan ÷ 12, mingguan × 52 ÷ 12) + perkiraan per tahun | P0 |
| LG-04 | Pengingat | Notifikasi H-x (bawaan H-1) dan hari H pukul 08.00 | P0 |
| LG-05 | Konfirmasi tagihan | Di hari H: "Sudah dibayar" → transaksi dibuat, tanggal tagihan maju satu siklus; "Lewati" → maju tanpa transaksi | P0 |
| LG-06 | Jeda & batalkan | Jeda (tidak diingatkan, tidak dihitung total) atau batalkan dengan tanggal berakhir | P0 |
| LG-07 | Riwayat tagihan | Daftar tagihan per langganan: tanggal, nominal, status (dibayar/dilewati/menunggu) | P1 |
| LG-08 | Masa uji coba | Tanggal akhir trial + pengingat sebelum trial berubah berbayar | P1 |
| LG-09 | Perubahan harga | Ubah nominal mulai tagihan berikutnya; riwayat lama tetap | P1 |
| LG-10 | Saran langganan | Mendeteksi transaksi berulang yang mirip dan menawarkan menjadikannya langganan | P2 |

## Alur utama

1. Tambah langganan → isi nama, nominal, siklus, tanggal berikutnya → Simpan → muncul di daftar dan kartu Jatuh tempo bila ≤ 7 hari.
2. H-1 08.00: "Spotify Premium Rp54.990 ditagih besok".
3. Hari H: notifikasi + toast di aplikasi → "Sudah dibayar" → transaksi Rp54.990 kategori Langganan di akun pembayar; tanggal berikutnya 10 Jan.

## Aturan bisnis

- Setiap tanggal tagihan menjadi satu baris `subscription_charges` berstatus `pending`, dibuat saat masuk jendela pengingat.
- Tanggal berikutnya dihitung dari tanggal tagihan, bukan tanggal konfirmasi; tagihan tanggal 31 jatuh ke hari terakhir bulan pendek.
- Tagihan `pending` yang lewat 3 hari ditandai "Terlambat" (chip merah) dan tetap bisa dikonfirmasi.
- Langganan dijeda atau dibatalkan tidak masuk total dan tidak membuat tagihan baru.
- Transaksi dari tagihan tertaut ke tagihannya; menghapus transaksi mengembalikan tagihan ke `pending`.

## Kriteria penerimaan

- [ ] Total per bulan benar untuk campuran siklus mingguan, bulanan, dan tahunan.
- [ ] Konfirmasi membuat tepat satu transaksi dan memajukan tanggal tepat satu siklus.
- [ ] Pengingat H-1 dan hari H terkirim untuk setiap langganan aktif.
- [ ] Langganan tanggal 31 tertagih 28/29 Feb.

## Data

Tabel `subscriptions`, `subscription_charges`, ditautkan ke `transactions`, `accounts`, `categories` (lihat tab ERD).
