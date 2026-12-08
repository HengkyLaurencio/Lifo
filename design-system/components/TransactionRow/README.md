# TransactionRow

Baris transaksi: ikon kategori dalam kotak 40px bertone, nama dan kategori di tengah, nominal tabular di kanan.

- Pengeluaran: `hr-txn-amount` biasa (warna `ink`) dengan tanda "−". Pemasukan: tambah `is-in` (warna `positive`) dan tanda "+".
- Baris berurutan otomatis diberi garis pemisah `line`. Kelompokkan per hari dengan judul `caption`: "Hari ini", "Kemarin", "6 Des".
- Format nominal: `Intl.NumberFormat('id-ID', {style:'currency', currency:'IDR', maximumFractionDigits:0})`.
