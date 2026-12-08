# Modul Keuangan

Keuangan mencatat uang masuk dan keluar dari beberapa akun (tunai, rekening, e-wallet) dan menjaga budget bulanan per kategori. Pencatatan manual; tidak terhubung ke bank.

## Kegunaan

- Tahu saldo total dan saldo per akun saat ini.
- Tahu sisa budget per kategori sebelum akhir bulan.
- Melihat tren pengeluaran 6 bulan terakhir.

## Fitur

| ID | Fitur | Deskripsi | Prioritas |
| --- | --- | --- | --- |
| KU-01 | Akun / dompet | Tunai, Bank, E-wallet, Lainnya; saldo awal; arsipkan akun lama | P0 |
| KU-02 | Catat transaksi | Nominal, keluar/masuk, kategori, akun, tanggal (bawaan hari ini), catatan; keypad angka besar | P0 |
| KU-03 | Kategori | Kategori bawaan (Makan, Transport, Belanja, Tagihan, Hiburan, Langganan, Gaji, Lainnya) + kategori sendiri dengan ikon | P0 |
| KU-04 | Saldo | Saldo per akun = saldo awal + masuk − keluar ± transfer; total semua akun di kartu saldo | P0 |
| KU-05 | Riwayat transaksi | Dikelompokkan per tanggal; filter akun, kategori, tipe, rentang tanggal; cari teks | P0 |
| KU-06 | Budget bulanan | Nominal per kategori per bulan; progres teal, merah bila > 100%; salin dari bulan lalu | P0 |
| KU-07 | Grafik | Donut pengeluaran per kategori (maks. 4 segmen) dan bar 6 bulan terakhir | P0 |
| KU-08 | Transfer antar akun | Satu transaksi transfer dengan akun asal dan tujuan; tidak dihitung sebagai pengeluaran | P1 |
| KU-09 | Foto struk | Lampirkan 1 foto per transaksi | P1 |
| KU-10 | Laporan bulanan | Ringkasan pemasukan, pengeluaran, selisih, kategori terbesar; ekspor CSV | P1 |
| KU-11 | Peringatan budget | Notifikasi saat kategori mencapai 80% dan 100% | P1 |
| KU-12 | Impor mutasi | Impor CSV mutasi bank dengan pemetaan kolom | P2 |

## Alur utama

1. Tombol + → Catat transaksi → ketik nominal → pilih kategori (5 tersering di atas) → Simpan. Saldo, budget, dan Hari ini langsung diperbarui.
2. Awal bulan: banner "Atur budget Desember" → salin dari November → ubah seperlunya.
3. Tagihan langganan dikonfirmasi → transaksi kategori Langganan dibuat otomatis di akun yang dipilih.

## Aturan bisnis

- Nominal disimpan sebagai bilangan bulat rupiah (`bigint`), selalu positif; arah ditentukan oleh `type` (`income`, `expense`, `transfer`).
- Pengeluaran ditampilkan dengan tanda − dan warna teks biasa; merah hanya untuk budget terlampaui.
- Budget dihitung dari transaksi `expense` dengan kategori sama di bulan kalender yang sama; transfer tidak dihitung.
- Kategori yang sudah dipakai tidak bisa dihapus, hanya diarsipkan.
- Saldo akun boleh negatif (misalnya kartu kredit), ditampilkan merah.

## Kriteria penerimaan

- [ ] Saldo akun sama dengan saldo awal + jumlah transaksinya, termasuk setelah edit dan hapus.
- [ ] Transfer Rp100.000 mengurangi akun asal dan menambah akun tujuan, total saldo tetap.
- [ ] Progres budget berubah setelah transaksi disimpan, tanpa memuat ulang.
- [ ] Grafik 6 bulan menampilkan angka yang sama dengan laporan bulanan.

## Data

Tabel `accounts`, `categories`, `transactions`, `budgets` (lihat tab ERD).
