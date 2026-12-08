# Modul Akun, Pengaturan, dan Notifikasi

Modul dasar yang dipakai semua modul lain: identitas pengguna, preferensi (tema, zona waktu, mata uang), pusat notifikasi, pencarian global, dan kendali atas data pribadi.

## Kegunaan

- Masuk hanya dengan akun Google, lalu membuka aplikasi dengan PIN atau sidik jari/wajah setiap kali.
- Menyesuaikan Lifo: tema terang/gelap, target mingguan, jam tenang.
- Mengatur dan membaca semua pengingat di satu tempat.
- Memiliki data sendiri: ekspor dan hapus akun.

## Fitur

| ID | Fitur | Deskripsi | Prioritas |
| --- | --- | --- | --- |
| AK-01 | Masuk dengan Google | Satu-satunya cara masuk dan daftar: Google Sign-In (OAuth). Tidak ada email + kata sandi, Apple, atau penyedia lain | P0 |
| AK-02 | PIN aplikasi | PIN 6 digit wajib dibuat saat pertama masuk; diminta setiap kali aplikasi dibuka atau kembali dari latar belakang | P0 |
| AK-03 | Lupa PIN | "Lupa PIN" → masuk ulang dengan Google → buat PIN baru; semua sesi lain diakhiri | P0 |
| AK-04 | Ganti PIN | Masukkan PIN lama → PIN baru dua kali | P0 |
| AK-18 | Buka dengan biometrik | Sidik jari, Face ID, atau Windows Hello sebagai ganti mengetik PIN, lewat WebAuthn (passkey). Opsional, diaktifkan per perangkat di Pengaturan; PIN tetap jadi cadangan | P0 |
| AK-05 | Onboarding | 3 langkah setelah Google: buat PIN (lalu tawaran aktifkan biometrik bila perangkat mendukung), akun keuangan pertama + saldo, izin notifikasi | P0 |
| AK-06 | Profil | Nama dan foto dari Google; nama panggilan (dipakai sapaan) bisa diubah | P0 |
| AK-07 | Tema | Terang, Gelap, Ikuti sistem (bawaan) | P0 |
| AK-08 | Regional | Zona waktu (bawaan Asia/Jakarta), mata uang (IDR), awal minggu (Senin) | P0 |
| AK-09 | Pusat notifikasi | Daftar notifikasi in-app; tandai dibaca; ketuk → buka sumbernya | P0 |
| AK-10 | Preferensi notifikasi | Aktif/nonaktif per jenis (tugas, event, langganan, budget, ringkasan); jam tenang (bawaan 22.00–06.00) | P0 |
| AK-11 | Push PWA | Daftarkan perangkat untuk web push | P0 |
| AK-12 | Perangkat & sesi | Daftar perangkat yang sedang masuk dan biometrik yang terdaftar; keluarkan perangkat atau cabut biometrik dari jarak jauh | P0 |
| AK-13 | Pencarian global | Satu kolom cari lintas modul, hasil dikelompokkan per modul | P0 |
| AK-14 | Ekspor data | Unduh semua data sebagai JSON + CSV per modul (minta PIN) | P0 |
| AK-15 | Hapus akun | Konfirmasi dengan PIN + masuk ulang Google; data dihapus permanen dalam 30 hari | P0 |
| AK-16 | Target mingguan | Persentase target tugas selesai (bawaan 80%) untuk kartu Hari ini | P1 |
| AK-17 | Sembunyikan saldo | Saldo disamarkan bawaan sampai diketuk | P1 |

## Keamanan: PIN dan biometrik

1. **Pertama kali:** Masuk dengan Google → buat PIN 6 digit (ketik dua kali) → bila perangkat punya sidik jari/wajah, tawarkan "Aktifkan buka dengan sidik jari?" → masuk ke Hari ini.
2. **Setiap membuka aplikasi:** bila biometrik aktif, prompt sidik jari/wajah bawaan HP langsung muncul; bila dibatalkan atau gagal, layar kunci dengan keypad PIN. Bila biometrik tidak aktif, langsung keypad PIN.
3. **Kembali dari latar belakang:** buka kunci lagi bila aplikasi ditinggal ≥ 1 menit.
4. **Salah PIN:** 5 kali salah → terkunci 5 menit; 10 kali salah → sesi di perangkat itu diakhiri dan harus masuk ulang dengan Google.
5. **Lupa PIN:** masuk ulang Google → buat PIN baru; perangkat lain ikut keluar dan semua biometrik terdaftar dicabut.
6. **PIN wajib tetap diketik** (biometrik tidak diterima) untuk: ganti PIN, ekspor data, hapus akun, dan sekali setiap 7 hari agar PIN tidak terlupa.

## Jenis notifikasi

| Jenis | Pemicu | Waktu |
| --- | --- | --- |
| Tugas | Tenggat tugas dengan jam | Pada jam itu atau x menit sebelumnya |
| Event | Pengingat event | Sesuai pilihan (0–60 menit, 1 hari) |
| Langganan | Tagihan mendekat / hari H | H-x 08.00 dan hari H 08.00 |
| Budget | Kategori 80% dan 100% | Saat transaksi tersimpan |
| Ringkasan malam | Tugas belum selesai + pengeluaran hari ini | 21.00 (bisa diubah) |

## Aturan bisnis

- Akun dibuat otomatis saat pertama masuk dengan Google; satu akun Google = satu pengguna Lifo (dikunci dengan `google_sub`, bukan email).
- PIN disimpan sebagai hash (argon2id) di server, tidak pernah dalam bentuk asli; PIN tidak boleh 6 angka sama atau berurutan (111111, 123456).
- Pemeriksaan PIN dan hitungan salah dilakukan di server per pengguna, jadi tidak bisa dilewati dengan menghapus data aplikasi.
- Sesi Google berlaku 30 hari dan diperpanjang saat dipakai; tanpa PIN yang benar, sesi tidak membuka data apa pun.
- Notifikasi di jam tenang ditunda ke akhir jam tenang, kecuali event yang mulai di jam tenang. Isi notifikasi di layar kunci HP tidak menampilkan nominal uang.
- Satu notifikasi per sumber per waktu jadwal; jadwal dihitung ulang saat sumbernya diubah atau dihapus.

**Aturan biometrik**

- Memakai WebAuthn dengan authenticator bawaan perangkat (`userVerification: required`): Lifo tidak pernah menerima atau menyimpan data sidik jari/wajah, hanya kunci publik passkey.
- Server mengirim tantangan (challenge) acak setiap kali membuka kunci, lalu memverifikasi tanda tangan dengan kunci publik yang tersimpan; hasilnya sama dengan PIN benar.
- Satu passkey terikat ke satu perangkat dan satu sesi; keluar dari perangkat atau lupa PIN mencabutnya.
- Didukung di Chrome/Edge Android, Safari iOS/iPadOS 16+ (termasuk PWA dari layar utama), Chrome/Edge desktop dengan Windows Hello atau Touch ID. Perangkat tanpa dukungan tidak menampilkan pilihan ini.
- Membuka kunci dengan biometrik juga butuh koneksi ke server (untuk tantangan), sama seperti PIN.

## Kriteria penerimaan

- [ ] Tidak ada cara masuk selain Google; endpoint email/kata sandi tidak ada.
- [ ] Setiap membuka aplikasi (dan setelah ≥ 1 menit di latar belakang) layar kunci muncul sebelum data apa pun tampil.
- [ ] Dengan biometrik aktif, sidik jari/wajah yang benar membuka aplikasi tanpa mengetik PIN di Android Chrome, iPhone Safari PWA, dan Windows Hello.
- [ ] Membatalkan prompt biometrik selalu menampilkan keypad PIN.
- [ ] 5 kali salah PIN mengunci 5 menit; 10 kali salah mengakhiri sesi perangkat itu.
- [ ] Lupa PIN lewat masuk ulang Google berhasil, mengeluarkan perangkat lain, dan mencabut semua biometrik.
- [ ] Ganti tema berlaku seketika di semua layar tanpa memuat ulang.
- [ ] Ekspor berisi semua data pengguna dan bisa dibaca ulang (JSON valid, CSV UTF-8).
- [ ] Notifikasi yang dinonaktifkan per jenis tidak terkirim sama sekali.

## Data

Tabel `users`, `sessions`, `passkeys`, `user_settings`, `push_devices`, `notifications` (lihat tab ERD).
