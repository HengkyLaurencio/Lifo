# ERD Lifo

Basis data Lifo terdiri dari 24 tabel PostgreSQL dalam 6 kelompok modul. Semua tabel data berpusat pada `users`: setiap baris punya `user_id`, sehingga data satu pengguna tidak pernah tercampur dengan pengguna lain.

Sumber kebenaran skema: `src/db/schema/*.ts` (Drizzle) dan migrasi di `drizzle/`.

## Perubahan dari versi awal (8 Des 2026)

Disesuaikan agar memakai skema auth standar Better Auth dan isolasi data yang didukung Neon + Drizzle.

- **Auth standar Better Auth:** `users`, `sessions`, `accounts` (data OAuth Google), `verifications` (tantangan sementara), `passkeys`. Dua tabel baru → 24 tabel.
- **`accounts` Keuangan → `wallets`.** Nama `accounts` dipakai Better Auth. Kolom ikut berganti: `transactions.wallet_id`, `transactions.to_wallet_id`, `subscriptions.wallet_id`. UI tetap menyebutnya "Akun".
- **`users`:** `full_name` → `name`, `avatar_url` → `image`, tambah `email_verified`; `google_sub` dihapus (diganti `accounts(provider_id = 'google', account_id = sub)` unik); `email` `text` (Better Auth menormalkan huruf kecil). Tambah `pin_verified_at` (PIN wajib diketik tiap 7 hari) dan `pin_reset_requested_at` (alur Lupa PIN).
- **`sessions`:** kolom standar Better Auth (`token`, `expires_at`, `ip_address`, `user_agent`); `token_hash`, `device_label`, `revoked_at` dihapus (sesi yang dicabut dihapus barisnya; label perangkat dari `user_agent`). `last_unlocked_at` → `unlocked_at` + `last_seen_at` + `unlock_challenge`.
- **`passkeys`:** kolom plugin passkey Better Auth (`credential_id`, `public_key` base64 `text`, `counter`, `device_type`, `backed_up`, `transports`, `aaguid`, `name`) + `session_id`, `last_used_at`. `revoked_at` dihapus (dicabut = dihapus).
- **RLS:** `auth.uid()` adalah fungsi Supabase. Diganti `current_setting('app.user_id')` yang di-set per transaksi oleh `withUser()`; aplikasi memakai role `lifo_app` tanpa BYPASSRLS.
- **ID:** `uuidv7()` bawaan PostgreSQL 18.
- `event_exceptions` dan `event_reminders` punya `id` + `user_id` sesuai konvensi; `task_labels`/`note_labels` mengikuti RLS induknya.
- `transactions.occurred_on` tanpa default (tanggal "hari ini" bergantung zona waktu pengguna, diisi aplikasi).
- `notifications` unik per (`user_id`, `source_type`, `source_id`, `scheduled_for`).

## Ringkasan dan konvensi

| Kelompok | Tabel | Jumlah |
| --- | --- | --- |
| Akun & Pengaturan | `users`, `sessions`, `accounts`, `verifications`, `passkeys`, `user_settings`, `push_devices`, `notifications` | 8 |
| Bersama | `labels` | 1 |
| Todo | `task_lists`, `tasks`, `task_labels` | 3 |
| Agenda | `calendars`, `events`, `event_exceptions`, `event_reminders` | 4 |
| Keuangan | `wallets`, `categories`, `transactions`, `budgets` | 4 |
| Langganan | `subscriptions`, `subscription_charges` | 2 |
| Catatan | `notes`, `note_labels` | 2 |

**Konvensi**

- Kunci utama `id uuid` (UUID v7, urut waktu, `default uuidv7()`) kecuali tabel penghubung dan `user_settings`.
- Setiap tabel data punya `user_id uuid not null` → `users.id` (`on delete cascade`) dan dilindungi row-level security `user_id = current_setting('app.user_id')::uuid` untuk role `lifo_app`. Tabel auth tidak memakai RLS (dibaca Better Auth sebelum pengguna diketahui).
- Kolom waktu `created_at`, `updated_at timestamptz not null default now()`; tabel yang bisa dipulihkan punya `deleted_at timestamptz null`.
- Uang disimpan sebagai `bigint` rupiah (tanpa desimal), selalu positif; arah ditentukan kolom `type`.
- Nilai pilihan memakai `text` + `check` (mudah ditambah) daripada enum PostgreSQL.
- Waktu disimpan UTC; tanggal tanpa jam (`date`) untuk tenggat seharian, tanggal transaksi, dan tanggal tagihan.

## Diagram ERD

> Diagram interaktif (ERD Lifo · 22 tabel dalam 7 kelompok, 4 relasi antar modul): https://claude.ai/artifact/HsFWQgbV4axZiKKYwZDpJR — buka tab **ERD**.

Modul hampir berdiri sendiri: hanya empat kunci asing yang melintasi modul — tugas dan catatan merujuk event, langganan merujuk akun pembayar, dan setiap tagihan yang dibayar merujuk satu transaksi. Label dipakai bersama oleh Todo dan Catatan lewat dua tabel penghubung.

## Definisi tabel

Kolom `id`, `user_id`, `created_at`, `updated_at` ada di setiap tabel data sesuai konvensi dan tidak diulang di bawah, kecuali punya aturan khusus. PK = kunci utama, FK = kunci asing, UQ = unik.

### Akun & Pengaturan

**users** — satu baris per pengguna.

| Kolom | Tipe | Constraint | Keterangan |
| --- | --- | --- | --- |
| id | uuid | PK |  |
| name | text | not null | Dari Google |
| email | text | UQ, not null | Dari Google, hanya untuk tampilan dan kontak |
| email\_verified | boolean | default false | Dari Google |
| image | text | null | Foto Google; kosong → inisial |
| nickname | text | null | Dipakai di sapaan "Selamat pagi, Rina" |
| pin\_hash | text | null | Hash argon2id PIN 6 digit; null = belum membuat PIN |
| pin\_set\_at | timestamptz | null | Terakhir PIN dibuat/diganti |
| pin\_verified\_at | timestamptz | null | PIN terakhir diketik benar; biometrik ditolak bila > 7 hari |
| pin\_failed\_count | smallint | default 0 | Kembali 0 setelah PIN benar |
| pin\_locked\_until | timestamptz | null | Terisi setelah 5 kali salah (5 menit) |
| pin\_reset\_requested\_at | timestamptz | null | "Lupa PIN"; berlaku 10 menit untuk masuk Google berikutnya |
| onboarded\_at | timestamptz | null |  |
| deleted\_at | timestamptz | null | Permintaan hapus akun; dihapus permanen setelah 30 hari |

**accounts** (Better Auth) — identitas OAuth. `provider_id = 'google'`, `account_id` = klaim `sub`; UQ (`provider_id`, `account_id`) menjamin satu akun Google = satu pengguna. Kolom token OAuth standar Better Auth.

**verifications** (Better Auth) — nilai sementara (state OAuth, tantangan WebAuthn pendaftaran): `identifier`, `value`, `expires_at`.

**sessions** — satu baris per perangkat yang masuk dengan Google; tetap terkunci sampai PIN benar.

| Kolom | Tipe | Constraint | Keterangan |
| --- | --- | --- | --- |
| user\_id | uuid | FK users |  |
| token | text | UQ, not null | Token sesi (cookie bertanda tangan), standar Better Auth |
| ip\_address, user\_agent | text | null | Label perangkat diturunkan dari user agent |
| expires\_at | timestamptz | not null | 30 hari, diperpanjang saat dipakai |
| unlocked\_at | timestamptz | null | PIN/biometrik benar terakhir; null = terkunci |
| last\_seen\_at | timestamptz | null | Aktivitas terakhir; terkunci lagi bila ≥ 1 menit tanpa aktivitas (latar belakang/ditutup) |
| unlock\_challenge | text | null | Tantangan WebAuthn untuk buka kunci, sekali pakai |

Keluar, lupa PIN, atau 10 kali salah PIN menghapus baris sesi.

**passkeys** — kredensial WebAuthn untuk membuka aplikasi dengan sidik jari/wajah; satu per perangkat. Kolom standar plugin passkey Better Auth.

| Kolom | Tipe | Constraint | Keterangan |
| --- | --- | --- | --- |
| user\_id | uuid | FK users |  |
| session\_id | uuid | FK sessions, on delete cascade | Perangkat tempat passkey dibuat; ikut terhapus saat sesi berakhir |
| credential\_id | text | UQ, not null | ID kredensial (base64url) |
| public\_key | text | not null | Kunci publik COSE (base64); data biometrik tidak pernah disimpan |
| counter | bigint | not null | Penghitung dari authenticator, deteksi kloning |
| device\_type, backed\_up | text, boolean | not null | Jenis authenticator, tersinkron atau tidak |
| transports | text | null | internal, hybrid (dipisah koma) |
| name | text | null | "Windows Hello · Chrome" |
| aaguid | text | null | Model authenticator |
| last\_used\_at | timestamptz | null |  |

Dicabut dari Pengaturan atau saat lupa PIN = baris dihapus.

**user\_settings** — 1:1 dengan users.

| Kolom | Tipe | Constraint | Keterangan |
| --- | --- | --- | --- |
| user\_id | uuid | PK, FK users |  |
| theme | text | check in (light, dark, system); default system |  |
| timezone | text | default 'Asia/Jakarta' | Nama zona IANA |
| currency | char(3) | default 'IDR' |  |
| week\_start | smallint | 1–7, default 1 (Senin) |  |
| weekly\_task\_target | smallint | 0–100, default 80 | Persen, untuk kartu target |
| quiet\_start, quiet\_end | time | default 22:00, 06:00 | Jam tenang notifikasi |
| daily\_summary\_time | time | default 21:00 | Ringkasan malam |
| notify\_prefs | jsonb | default semua true | Aktif/nonaktif per jenis notifikasi |
| hide\_balance | boolean | default false |  |

**push\_devices** — perangkat yang menerima web push.

| Kolom | Tipe | Constraint | Keterangan |
| --- | --- | --- | --- |
| user\_id | uuid | FK users |  |
| endpoint | text | UQ, not null | URL push dari browser |
| p256dh, auth\_key | text | not null | Kunci enkripsi push |
| device\_label | text | null | "Chrome di Android" |
| last\_seen\_at | timestamptz |  |  |

**notifications** — jadwal dan riwayat notifikasi semua modul.

| Kolom | Tipe | Constraint | Keterangan |
| --- | --- | --- | --- |
| user\_id | uuid | FK users |  |
| type | text | check in (task, event, subscription, budget, summary) |  |
| source\_type | text | null | Nama tabel sumber: tasks, events, subscription\_charges, budgets |
| source\_id | uuid | null | ID baris sumber (polimorfik, tanpa FK) |
| title, body | text | not null | Teks yang tampil |
| scheduled\_for | timestamptz | not null | Kapan dikirim |
| sent\_at | timestamptz | null |  |
| read\_at | timestamptz | null |  |

### Bersama

**labels** — dipakai Todo dan Catatan.

| Kolom | Tipe | Constraint | Keterangan |
| --- | --- | --- | --- |
| user\_id | uuid | FK users |  |
| name | text | not null; UQ (user\_id, lower(name)) | Tanpa # |
| tone | text | check in (brand, peach), default brand | Warna chip |

### Todo

**task\_lists**

| Kolom | Tipe | Constraint | Keterangan |
| --- | --- | --- | --- |
| user\_id | uuid | FK users |  |
| name | text | not null | Kuliah, Kerja, Pribadi |
| icon | text | null | Nama ikon Lucide |
| is\_inbox | boolean | default false; satu per pengguna | Daftar bawaan "Kotak masuk" |
| position | integer | not null | Urutan |
| archived\_at | timestamptz | null |  |

**tasks**

| Kolom | Tipe | Constraint | Keterangan |
| --- | --- | --- | --- |
| user\_id | uuid | FK users |  |
| list\_id | uuid | FK task\_lists, not null |  |
| parent\_task\_id | uuid | FK tasks, null | Subtugas (satu tingkat) |
| event\_id | uuid | FK events, null, on delete set null | Tugas persiapan untuk event |
| title | text | not null, 1–500 karakter |  |
| notes | text | null |  |
| due\_date | date | null |  |
| due\_time | time | null; hanya bila due\_date ada |  |
| priority | smallint | 0–3, default 0 | 0 tidak ada, 3 Penting |
| status | text | check in (open, done), default open | Terlambat dihitung, tidak disimpan |
| completed\_at | timestamptz | null | Terisi saat done |
| reminder\_minutes | integer | null | Menit sebelum tenggat |
| recurrence\_rule | text | null | RRULE, mis. FREQ=WEEKLY;BYDAY=MO |
| position | integer | not null | Urutan manual dalam daftar |
| deleted\_at | timestamptz | null | Sampah |

**task\_labels** — penghubung banyak-ke-banyak.

| Kolom | Tipe | Constraint | Keterangan |
| --- | --- | --- | --- |
| task\_id | uuid | PK, FK tasks, on delete cascade |  |
| label\_id | uuid | PK, FK labels, on delete cascade |  |

### Agenda

**calendars**

| Kolom | Tipe | Constraint | Keterangan |
| --- | --- | --- | --- |
| user\_id | uuid | FK users |  |
| name | text | not null | Kuliah, Kerja, Pribadi |
| tone | text | check in (brand, peach) | Warna titik event |
| is\_default | boolean | default false; satu per pengguna |  |
| is\_visible | boolean | default true | Tampil/sembunyi di kalender |

**events** — satu baris per event atau per seri berulang.

| Kolom | Tipe | Constraint | Keterangan |
| --- | --- | --- | --- |
| user\_id | uuid | FK users |  |
| calendar\_id | uuid | FK calendars, on delete cascade |  |
| title | text | not null |  |
| location | text | null | Tempat atau link rapat |
| description | text | null |  |
| starts\_at | timestamptz | not null |  |
| ends\_at | timestamptz | not null; check ends\_at > starts\_at |  |
| all\_day | boolean | default false | Seharian: jam diabaikan |
| recurrence\_rule | text | null | RRULE; null = sekali |
| recurrence\_until | date | null | Akhir seri, untuk query cepat |
| external\_source, external\_id | text | null | Sinkron Google Calendar (P2) |

**event\_exceptions** — satu kejadian dari seri yang diubah atau dibatalkan.

| Kolom | Tipe | Constraint | Keterangan |
| --- | --- | --- | --- |
| event\_id | uuid | FK events, on delete cascade |  |
| original\_start | timestamptz | not null; UQ (event\_id, original\_start) | Kejadian yang ditimpa |
| is\_cancelled | boolean | default false |  |
| new\_starts\_at, new\_ends\_at | timestamptz | null | Jam baru bila dipindah |
| new\_title, new\_location | text | null | Isian yang diubah |

**event\_reminders**

| Kolom | Tipe | Constraint | Keterangan |
| --- | --- | --- | --- |
| event\_id | uuid | FK events, on delete cascade |  |
| minutes\_before | integer | 0–10080; UQ (event\_id, minutes\_before) | 0, 5, 15, 30, 60, 1440 |

### Keuangan

**wallets** — dompet tempat uang berada (ERD awal: `accounts`).

| Kolom | Tipe | Constraint | Keterangan |
| --- | --- | --- | --- |
| user\_id | uuid | FK users |  |
| name | text | not null | BCA, GoPay, Tunai |
| type | text | check in (cash, bank, ewallet, credit, other) |  |
| opening\_balance | bigint | default 0 | Saldo saat akun dibuat |
| position | integer |  |  |
| archived\_at | timestamptz | null |  |

Saldo tidak disimpan; dihitung = `opening_balance` + Σ income − Σ expense ± transfer (atau view `wallet_balances`).

**categories**

| Kolom | Tipe | Constraint | Keterangan |
| --- | --- | --- | --- |
| user\_id | uuid | FK users | Kategori bawaan disalin per pengguna saat daftar |
| name | text | not null; UQ (user\_id, kind, lower(name)) |  |
| kind | text | check in (income, expense) |  |
| icon | text |  | Nama ikon Lucide |
| tone | text | check in (brand, peach) |  |
| is\_system | boolean | default false | Langganan, Lainnya: tidak bisa dihapus |
| archived\_at | timestamptz | null |  |

**transactions**

| Kolom | Tipe | Constraint | Keterangan |
| --- | --- | --- | --- |
| user\_id | uuid | FK users |  |
| wallet\_id | uuid | FK wallets, not null | Akun asal |
| type | text | check in (income, expense, transfer) |  |
| amount | bigint | not null; check amount > 0 | Rupiah |
| category\_id | uuid | FK categories; wajib kecuali transfer |  |
| to\_wallet\_id | uuid | FK wallets; wajib hanya untuk transfer, ≠ wallet\_id |  |
| occurred\_on | date | not null | Tanggal yang dilaporkan (hari ini menurut zona waktu pengguna) |
| occurred\_at | timestamptz | null | Jam bila dicatat |
| note | text | null | "Belanja mingguan" |
| receipt\_url | text | null | Foto struk (P1) |
| deleted\_at | timestamptz | null | Sampah |

**budgets**

| Kolom | Tipe | Constraint | Keterangan |
| --- | --- | --- | --- |
| user\_id | uuid | FK users |  |
| category\_id | uuid | FK categories (kind = expense) |  |
| month | date | tanggal 1 bulan itu; UQ (user\_id, category\_id, month) |  |
| amount | bigint | not null; check amount > 0 | Batas bulan itu |

### Langganan

**subscriptions**

| Kolom | Tipe | Constraint | Keterangan |
| --- | --- | --- | --- |
| user\_id | uuid | FK users |  |
| name | text | not null | Spotify Premium |
| amount | bigint | not null; check amount > 0 | Nominal per siklus |
| cycle\_unit | text | check in (week, month, year) |  |
| cycle\_count | smallint | default 1; check > 0 | Tiap x minggu/bulan/tahun |
| billing\_anchor\_day | smallint | 1–31 | Tanggal asli, untuk bulan pendek |
| next\_billing\_date | date | not null |  |
| wallet\_id | uuid | FK wallets, null | Akun pembayar bawaan |
| category\_id | uuid | FK categories | Bawaan kategori Langganan |
| status | text | check in (active, paused, cancelled), default active |  |
| reminder\_days\_before | smallint | default 1 | H-x |
| trial\_ends\_on | date | null | Masa uji coba (P1) |
| ended\_on | date | null | Tanggal batal |
| initial, tone | text |  | Logo inisial "S" + warna |

**subscription\_charges** — satu baris per tanggal tagihan.

| Kolom | Tipe | Constraint | Keterangan |
| --- | --- | --- | --- |
| user\_id | uuid | FK users |  |
| subscription\_id | uuid | FK subscriptions, on delete cascade |  |
| due\_date | date | not null; UQ (subscription\_id, due\_date) |  |
| amount | bigint | not null | Disalin saat dibuat (harga bisa berubah) |
| status | text | check in (pending, paid, skipped), default pending |  |
| transaction\_id | uuid | FK transactions, UQ, null, on delete set null | Terisi saat dibayar |
| resolved\_at | timestamptz | null | Saat dikonfirmasi/dilewati |

### Catatan

**notes**

| Kolom | Tipe | Constraint | Keterangan |
| --- | --- | --- | --- |
| user\_id | uuid | FK users |  |
| title | text | null |  |
| body | text | ≤ 100.000 karakter | Markdown |
| is\_pinned | boolean | default false |  |
| tone | text | check in (none, brand, peach) |  |
| event\_id | uuid | FK events, null, on delete set null | Notulen dari event |
| search\_vector | tsvector | generated (title + body) | Pencarian teks penuh |
| deleted\_at | timestamptz | null | Sampah |

**note\_labels**

| Kolom | Tipe | Constraint | Keterangan |
| --- | --- | --- | --- |
| note\_id | uuid | PK, FK notes, on delete cascade |  |
| label\_id | uuid | PK, FK labels, on delete cascade |  |

## Indeks, integritas, dan catatan implementasi

**Indeks utama** (semua diawali `user_id` karena setiap query dibatasi per pengguna)

| Tabel | Indeks | Dipakai untuk |
| --- | --- | --- |
| tasks | (user\_id, status, due\_date) where deleted\_at is null | Hari ini, Terlambat, Mendatang |
| tasks | (list\_id, position) | Urutan dalam daftar |
| events | (user\_id, starts\_at) dan (user\_id, recurrence\_until) where recurrence\_rule is not null | Strip minggu dan timeline hari |
| transactions | (user\_id, occurred\_on desc) where deleted\_at is null | Riwayat, pengeluaran hari ini |
| transactions | (user\_id, category\_id, occurred\_on) | Progres budget, donut kategori |
| subscriptions | (user\_id, status, next\_billing\_date) | Jatuh tempo, total per bulan |
| subscription\_charges | (status, due\_date) | Job pengingat harian |
| notifications | (scheduled\_for) where sent\_at is null | Job pengirim notifikasi |
| notes | GIN (search\_vector) | Pencarian teks penuh |

**Aturan integritas**

- Hapus pengguna → semua data ikut terhapus (`on delete cascade` dari `users`).
- Hapus daftar tugas → tugasnya dipindah ke Kotak masuk oleh aplikasi sebelum daftar dihapus.
- Hapus kalender → event, pengecualian, dan pengingatnya terhapus; catatan dan tugas yang tertaut tetap ada (`set null`).
- Akun atau kategori yang sudah dipakai transaksi tidak dihapus, hanya diarsipkan (`on delete restrict`).
- Hapus transaksi hasil tagihan → `subscription_charges.transaction_id` menjadi null dan status kembali `pending` (trigger).
- Transfer: `to_wallet_id` wajib dan `category_id` kosong; selain transfer sebaliknya (check constraint).

**Job terjadwal**

1. **Setiap 1 menit:** kirim `notifications` yang `scheduled_for` ≤ sekarang dan belum terkirim, dengan memperhatikan jam tenang.
2. **Setiap hari 00.05 per zona waktu:** buat `subscription_charges` untuk tagihan yang masuk jendela pengingat, jadwalkan notifikasinya; tandai tagihan terlambat.
3. **Setiap hari 03.00:** hapus permanen data di Sampah > 30 hari dan akun yang diminta hapus > 30 hari.

**Catatan implementasi**

- ORM: Drizzle (`drizzle-orm/neon-serverless`); RLS lewat `pgPolicy` + `withUser()` (`src/db/index.ts`). Job lintas pengguna memakai role pemilik.
- Kejadian event berulang dihitung di server dengan pustaka RRULE (`rrule` di Node), lalu digabung dengan `event_exceptions`.
- Ekspor data = satu file JSON per tabel milik pengguna + CSV untuk tugas, transaksi, langganan, dan catatan.
