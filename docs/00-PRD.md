# Lifo — PRD & ERD

Dec 8, 2026 · @Hengky Laurencio

## Ringkasan produk

Lifo adalah personal dashboard "all in one" yang menyatukan tugas, agenda, uang, langganan, dan catatan dalam satu layar **Hari ini**. Satu pengguna, satu akun, data pribadi; dipakai di web (desktop) dan mobile (PWA).

- **Untuk siapa:** mahasiswa dan pekerja muda yang mengatur kuliah/kerja, keuangan bulanan, dan banyak langganan digital sekaligus.
- **Nilai utama:** buka satu aplikasi pagi hari dan langsung tahu: apa yang harus dikerjakan, ke mana harus pergi, berapa uang tersisa, dan tagihan apa yang segera jatuh tempo.
- **Prinsip produk:** cepat dicatat (≤ 3 ketukan untuk menambah tugas atau transaksi), tenang dilihat (mengikuti Lifo Design System), dan data milik pengguna (bisa diekspor kapan saja).
- **Dokumen ini berisi:** PRD umum di tab ini, spesifikasi fitur per modul di tab **Modul**, dan rancangan basis data di tab **ERD**.

## Masalah, tujuan, dan non-tujuan

Hari ini kebutuhan harian tersebar di 4–6 aplikasi (to-do, kalender, catatan keuangan di spreadsheet, notes, pengingat tagihan), sehingga tagihan terlewat, pengeluaran tidak terasa, dan rencana harian tidak terlihat utuh.

**Tujuan**

1. Satu layar ringkasan harian yang menjawab "hari ini aku harus apa" dalam ≤ 5 detik.
2. Mencatat tugas, event, transaksi, dan catatan secepat membuka aplikasi chat.
3. Tidak ada lagi tagihan langganan yang terlewat: pengingat H-1 dan hari H.
4. Pengguna tahu sisa budget bulanan per kategori setiap saat.

**Non-tujuan (tidak dibuat di versi awal)**

- Kolaborasi atau berbagi dengan orang lain (tim, keluarga).
- Sinkronisasi otomatis dengan rekening bank atau e-wallet.
- Fitur Fokus (Pomodoro), Kebiasaan (habit tracker), dan Jurnal mood — sengaja dihapus agar produk tetap ringan.
- Investasi, pajak, dan laporan akuntansi formal.

## Pengguna dan skenario harian

Persona utama adalah satu orang yang mengatur hidupnya sendiri; tidak ada peran admin atau anggota tim.

| Persona | Konteks | Kebutuhan utama |
| --- | --- | --- |
| Rina, mahasiswa tingkat akhir yang magang | Skripsi, magang, uang saku + gaji magang, 5 langganan | Tenggat tugas, jadwal kuliah/rapat, sisa uang bulanan |
| Dimas, karyawan baru | Gaji bulanan, cicilan, banyak rapat | Budget per kategori, tagihan rutin, catatan rapat |
| Pekerja lepas | Pemasukan tidak tetap, banyak klien | Arus kas, tenggat proyek, catatan per klien |

**Satu hari bersama Lifo**

1. **07.00** — Buka **Hari ini**: sapaan, 4 angka ringkas (tugas, pengeluaran, event, tagihan dekat), target minggu ini, saldo.
2. **07.05** — Notifikasi: "Spotify Premium Rp54.990 ditagih hari ini" → konfirmasi jadi transaksi dengan satu ketukan.
3. **12.30** — Tombol + → "Catat transaksi" → makan siang Rp25.000, kategori Makan.
4. **13.00** — Pengingat event "Rapat tim magang" 15 menit sebelumnya; tulis catatan rapat dari event itu.
5. **21.00** — Centang tugas selesai, geser tugas yang belum ke besok, lihat sisa budget minggu ini.

## Peta modul

Lifo terdiri dari 6 modul fitur dan 1 modul dasar (akun, pengaturan, notifikasi, pencarian). Modul **Hari ini** tidak menyimpan data sendiri: ia membaca dari 5 modul lain. Spesifikasi lengkap ada di tiap tab; rancangan tabel di ERD.

| Modul | Kegunaan | Data utama | Fitur inti (P0) | Spesifikasi |
| --- | --- | --- | --- | --- |
| Hari ini | Ringkasan harian di satu layar, titik masuk aplikasi | (membaca modul lain) | Sapaan, 4 stat tile, target minggu ini, saldo, agenda, jatuh tempo, tombol + | 1. Hari ini |
| Todo | Mencatat dan menyelesaikan tugas | Tugas, subtugas, proyek/list, label | Tambah cepat, tenggat + jam, prioritas, centang selesai, filter Hari ini/Mendatang | 2. Todo |
| Agenda | Jadwal kuliah, rapat, dan acara | Event, kalender, pengulangan | Tampilan minggu + timeline hari, event berulang, pengingat | 3. Agenda |
| Keuangan | Mencatat uang masuk/keluar dan menjaga budget | Akun/dompet, transaksi, kategori, budget | Catat transaksi, saldo per akun, budget bulanan per kategori, grafik bulanan | 4. Keuangan |
| Langganan | Mengingat tagihan rutin agar tidak terlewat | Langganan, riwayat tagihan | Daftar langganan, total per bulan, pengingat H-1 dan hari H, konfirmasi jadi transaksi | 5. Langganan |
| Catatan | Ide, catatan rapat, catatan kuliah | Catatan, label | Tulis cepat, sematkan, label, pencarian, tautan ke event | 6. Catatan |
| Akun & Pengaturan | Identitas, preferensi, notifikasi, data | Pengguna, preferensi, notifikasi, perangkat | Masuk dengan Google, PIN aplikasi + biometrik, tema terang/gelap, zona waktu & mata uang, pusat notifikasi, ekspor data | 7. Akun & Pengaturan |

## Kebutuhan lintas modul

Aturan di bawah berlaku untuk semua modul; tab modul hanya menulis pengecualiannya.

| Area | Kebutuhan |
| --- | --- |
| Platform | Web responsif (desktop ≥ 1024px dengan sidebar, mobile < 768px dengan bottom nav) dan PWA yang bisa dipasang di HP. Stack: Next.js + Tailwind + shadcn/ui, PostgreSQL. |
| Tampilan | Mengikuti Lifo Design System: tema terang, gelap, dan "ikuti sistem"; bahasa Indonesia; format `id-ID` (Rp4.560.000, 18.00, 8 Des 2026). |
| Tambah cepat | Tombol + (FAB) tersedia di semua layar: Tambah tugas, Catat transaksi, Tambah event, Tulis catatan. Form singkat di sheet, ≤ 3 isian wajib. |
| Notifikasi | Satu pusat notifikasi; kanal push (PWA) dan in-app; jam tenang yang bisa diatur. Detail di tab Akun & Pengaturan. |
| Pencarian global | Satu kolom cari di header: tugas, event, transaksi, langganan, catatan; hasil dikelompokkan per modul, < 300 ms untuk 10.000 data. |
| Offline | Membaca data terakhir tanpa internet; tambah tugas/transaksi/catatan disimpan lokal dan disinkronkan saat online (konflik: perubahan terakhir menang). |
| Keamanan & privasi | Semua data milik satu pengguna (`user_id` di setiap tabel, row-level security). Masuk hanya dengan Google. Setiap membuka aplikasi: PIN 6 digit (hash argon2id, terkunci 5 menit setelah 5 kali salah) atau sidik jari/wajah lewat WebAuthn (passkey). HTTPS, sesi 30 hari, hapus akun = hapus semua data dalam 30 hari. |
| Performa | Layar Hari ini tampil < 1,5 detik di 4G; aksi tambah/centang terasa instan (optimistic update). |
| Aksesibilitas | Kontras WCAG AA di kedua tema, target sentuh ≥ 40px, bisa dipakai dengan keyboard dan screen reader. |
| Data | Hapus lunak (`deleted_at`) untuk tugas, transaksi, catatan dengan "Urungkan" 5 detik dan Sampah 30 hari. Ekspor CSV/JSON kapan saja. |

## Metrik keberhasilan

Target diukur 8 minggu setelah rilis MVP.

| Metrik | Definisi | Target |
| --- | --- | --- |
| Pengguna aktif harian / bulanan | DAU ÷ MAU | ≥ 40% |
| Kebiasaan pagi | Pengguna yang membuka Hari ini sebelum 10.00, ≥ 4 hari per minggu | ≥ 30% dari pengguna aktif |
| Kecepatan mencatat | Median waktu dari ketuk + sampai tersimpan (tugas/transaksi) | ≤ 8 detik |
| Pencatatan keuangan | Pengguna aktif yang mencatat ≥ 1 transaksi per hari | ≥ 50% |
| Tagihan terlewat | Tagihan langganan yang lewat tanpa dikonfirmasi atau ditunda | < 5% |
| Tugas selesai | Tugas bertenggat yang selesai sebelum tenggat | ≥ 60% |
| Retensi | Pengguna yang masih aktif di minggu ke-4 | ≥ 35% |

## Rencana rilis bertahap

MVP fokus pada alur harian inti; fitur kenyamanan menyusul setelah ada data pemakaian.

| Rilis | Isi | Syarat lanjut |
| --- | --- | --- |
| MVP | Semua fitur P0: Hari ini, Todo, Agenda, Keuangan (1–3 akun, budget per kategori), Langganan dengan pengingat, Catatan teks, masuk dengan Google + PIN/biometrik, tema terang/gelap, PWA | 20 pengguna uji memakai ≥ 2 minggu tanpa bug kritis |
| v1.1 | Fitur P1: subtugas, tugas berulang, transfer antar akun, laporan bulanan, lampiran foto struk, tampilan bulan di Agenda, checklist di Catatan, offline penuh | Retensi minggu ke-4 ≥ 35% |
| v2 | Fitur P2: sinkron Google Calendar, impor CSV mutasi bank, widget layar utama, asisten ringkasan mingguan, berbagi daftar | Ditentukan dari masukan pengguna v1.1 |

## Asumsi dan pertanyaan terbuka

- Masuk hanya dengan akun Google (tanpa email + kata sandi, tanpa Apple ID), dan aplikasi selalu dibuka dengan PIN 6 digit atau sidik jari/wajah (opsional, PIN tetap cadangan).
- Satu mata uang per pengguna (IDR bawaan); multi mata uang belum didukung.
- Satu pengguna per akun; tidak ada ruang kerja bersama.

* [ ] Pengingat langganan: apakah transaksi dibuat otomatis, atau selalu menunggu konfirmasi pengguna? (Saat ini: menunggu konfirmasi.)
* [ ] Target minggu ini di Hari ini: dihitung dari tugas selesai saja, atau bisa diatur pengguna (misalnya target tabungan)?
* [ ] Apakah Lifo gratis sepenuhnya, atau ada paket berbayar (misalnya sinkron kalender dan lampiran di v2)?
