# Lifo

Lifo adalah design system untuk personal dashboard: tugas, agenda, keuangan, langganan, dan catatan dalam satu aplikasi. Palet hanya empat warna, diambil dari satu referensi: **teal petrol** (merek dan aksi), **peach** (kartu hangat), **oranye** (titik aksen kecil), dan **slate** (sidebar, kartu saldo, bottom nav), di atas kanvas abu kebiruan terang dan kartu putih. Tersedia tema **terang** dan **gelap** dengan token yang sama.

## Mulai dari mockup

Dua kartu di grup **Mockup** menunjukkan semua bagian sistem ini bekerja bersama. Pakai keduanya sebagai acuan tata letak sebelum membangun halaman apa pun:

- `DashboardDesktop`: halaman Hari ini di 1280×800, terdiri dari sidebar, konten utama, dan rail kanan.
- `DashboardMobile`: empat layar 375×812 (Hari ini, Keuangan, Langganan, Agenda) dengan bottom nav slate dan FAB oranye.
- `Themes`: layar yang sama berdampingan di tema terang dan gelap.

Setiap blok di mockup adalah komponen yang terdaftar di bawah; jangan membuat varian baru kalau komponen yang ada sudah cukup.

## Prinsip

1. **Datar, bukan berbayang.** Kartu `surface` di atas `canvas` dibedakan oleh warna, bukan bayangan (`shadow-card` hampir tak terlihat). `shadow-pop` hanya untuk yang melayang: sheet, toast, bottom nav.
2. **Empat warna, tidak lebih.** Teal, peach, oranye, slate. Tidak ada warna per modul; ikon dan chip memakai `hr-tone-brand` (biasa) atau `hr-tone-peach` (butuh perhatian). Merah dan hijau hanya untuk status.
3. **Satu kartu teal, satu slate.** Setiap layar punya paling banyak satu `HighlightCard` berwarna (teal, atau peach untuk langganan) dan satu elemen `inverse` (sidebar/kartu saldo/bottom nav). Sisanya putih.
4. **Angka adalah kontennya.** Saldo, jumlah tugas, dan total langganan ditulis besar dengan `number-xl` / `number` (Bricolage Grotesque) dan `tabular-nums`. Labelnya kecil (`caption`, `ink-muted`).
5. **Oranye itu bumbu.** Hanya FAB, tombol play/aksi di kartu, titik notifikasi, garis bawah link, dan titik huruf i di logo. Tidak pernah sebagai teks.
6. **Merah hanya untuk masalah.** Pengeluaran biasa ditulis dengan `ink` dan tanda "−". `negative` hanya untuk budget terlampaui, tagihan hari ini, tenggat lewat, dan error.

## Warna

| Peran | Token | Dipakai di |
| --- | --- | --- |
| Merek (teal) | `brand` + `on-brand` | HighlightCard target, logo, bar bulan berjalan, progress |
| Aksi (teal) | `action` + `on-action` | tombol primer, checkbox selesai, tab segmented aktif, hari terpilih |
| Teal lembut | `brand-soft` + `brand-ink` | ikon stat tile, chip, avatar, tombol soft |
| Peach | `peach` + `on-peach` | HighlightCard `is-peach` (total langganan), sorotan nama di sapaan |
| Peach lembut | `peach-soft` + `peach-ink` | chip "Penting", ikon tagihan dekat, avatar pengguna |
| Oranye | `orange` + `on-orange` | FAB, tombol di kartu saldo/peach, titik notifikasi, garis bawah link |
| Slate | `inverse` + `on-inverse` / `on-inverse-muted` | sidebar, kartu saldo, bottom nav, toast |
| Status | `positive`, `negative` | pemasukan / tren naik; masalah dan error |

Oranye dan peach tidak pernah dipakai sebagai warna teks di atas putih. Logo langganan memakai inisial dengan tone teal atau peach.

## Tema terang dan gelap

Setiap token warna punya nilai untuk kedua tema; komponen tidak perlu tahu tema apa yang aktif. Tema dipasang lewat atribut `data-theme="light|dark"` di `<html>` (bawaan mengikuti `prefers-color-scheme`, bisa dipilih di Pengaturan: Terang, Gelap, Ikuti sistem).

| Token | Terang | Gelap |
| --- | --- | --- |
| `canvas` | #eef2f4 | #0f171b |
| `surface` | #ffffff | #18232a |
| `ink` / `ink-muted` | #1b262c / #5b6a72 | #edf2f4 / #9fb0b8 |
| `action` | #2f6f86 | #7cc0d8 (teal muda, teks gelap) |
| `brand` | #2f6f86 | #3a7d95 |
| `peach` | #f6d3bf | #efc2a6 |
| `orange` | #f39a3d | #f39a3d |
| `inverse` (slate) | #46606e | #22313a |

- Di tema gelap, kartu `surface` sedikit lebih terang dari `canvas`; tetap tanpa bayangan.
- Teal, peach, dan oranye hampir sama di kedua tema supaya merek tetap dikenali; yang berubah adalah latar, teks, dan `action`.
- Kartu `Themes` menampilkan dashboard yang sama di kedua tema; pakai untuk mengecek komponen baru.

## Tipografi

Tanpa serif. Dua keluarga sans:

- **Bricolage Grotesque** (Google Fonts) untuk sapaan `greeting`, judul halaman `display-sm`, dan angka `number-xl` / `number`. Tracking rapat (−0.02 sampai −0.03em), bobot 700.
- **Plus Jakarta Sans** (Google Fonts) untuk semua yang lain: `title-lg`, `title`, `body`, `body-strong`, `label`, `caption`, `overline`.
- Nama pengguna di sapaan dibungkus `.hr-hl`, sorotan peach berbentuk pill: "Selamat pagi, **Rina**".
- Format Indonesia lewat `Intl` locale `id-ID`: `Rp4.560.000`, ringkas `Rp85rb` / `Rp3,24jt`, jam `18.00`, tanggal `8 Des 2026`, hari `Sen Sel Rab Kam Jum Sab Min`.

## Ruang, bentuk, dan bayangan

- Grid 4px: `space-1` … `space-12`. Padding kartu `space-5`, jarak antar kartu `space-3` (grid bento), jarak antar blok `space-6` di desktop dan `space-4` di mobile.
- Radius besar dan lembut: kartu, nav, dan sheet `radius-lg` (28px); baris list dan item sidebar `radius-md` (18px); input `radius-sm` (12px); tombol, chip, progress, avatar, dan sorotan `radius-pill`.
- Dekorasi HighlightCard: dua cincin garis tipis di pojok kanan, dari CSS. Tanpa gradien, foto, atau ilustrasi.

## Layout

- **Desktop (≥1024px):** `Sidebar` 220px · konten utama · rail kanan 320px. Padding halaman `space-6`.
- **Tablet (768–1023px):** sidebar menyempit jadi ikon saja (72px); rail kanan turun ke bawah konten.
- **Mobile (<768px):** satu kolom, padding `space-4`, `BottomNav` slate melayang dengan FAB oranye di tengah. Sisakan 112px kosong di bawah konten.
- Urutan halaman **Hari ini**: `PageHeader` → 4 `StatTile` putih (tugas, pengeluaran, event, tagihan dekat) → `HighlightCard` target (teal) → tugas + pengeluaran; rail: saldo (inverse) → agenda → langganan jatuh tempo.
- Navigasi desktop: Hari ini, Todo, Agenda, Keuangan, Langganan, Catatan. Mobile: 4 tab + FAB; Todo dibuka dari Hari ini, Langganan dari Keuangan.

## Langganan

Setiap langganan punya nama, nominal, siklus (bulanan/tahunan), dan tanggal tagihan berikutnya. Ingatkan H-1 dan pada hari H. Pada tanggal tagihan, buat transaksi "Langganan" yang bisa dikonfirmasi dari toast. Total ditampilkan per bulan (tahunan dibagi 12) beserta perkiraan per tahun; langganan yang dijeda tidak ikut dihitung.

## Status dan interaksi

- Hover: tombol netral → `surface-sunken`; tombol primer → `action-hover`; tombol soft → fill `brand` penuh.
- Fokus keyboard: outline 2px `focus` (= `action`), offset 2px, di semua elemen interaktif.
- Disabled: opacity 45% dan `cursor: not-allowed`; tulis alasannya di hint.
- Selesai: checkbox terisi `action`, judul dicoret `ink-muted`, lalu toast "Tugas ditandai selesai · Urungkan".
- Gerak: 150ms ease-out untuk hover dan toggle, 250ms untuk sheet masuk. Matikan semua animasi saat `prefers-reduced-motion`.

## Ikon dan identitas

- Pakai [Lucide](https://lucide.dev) (bawaan shadcn/ui): 20px, stroke 1.75, `currentColor`; 14–18px di chip dan tile. Ikon di preview sistem ini digambar mendekati Lucide; di aplikasi, pakai paket Lucide aslinya.
- Ikon duduk di lingkaran 36px atau kotak 40px `radius-md` dengan `hr-tone-brand` atau `hr-tone-peach`.

### Logo

- **Simbol:** kotak teal bersudut 14/48 berisi huruf L putih yang berbelok lembut (jalur hari), dan titik oranye di kanan atas (momen "sekarang").
- **Wordmark:** "lifo" huruf kecil, Bricolage Grotesque 800, tracking −0.04em; titik huruf i diganti bulatan oranye.
- **Lockup:** simbol di kiri, jarak 0.3× tinggi simbol, tinggi wordmark ≈ 0.8× simbol. Ruang kosong di sekitar logo minimal setengah lebar simbol.
- **Varian:** di latar terang/gelap pakai simbol teal; di atas teal pakai simbol putih dengan L teal; mono (satu warna `ink`) untuk cetak dan watermark. Ukuran minimum simbol 16px, wordmark 64px lebar.
- Jangan memutar, memberi bayangan, gradien, atau mengganti warna titik oranye.
- Tidak ada emoji, ilustrasi 3D, atau foto stok di UI. Avatar memakai inisial.

## Grafik

- Komposisi kategori: `DonutChart`, maksimal 4 segmen (3 terbesar + Lainnya), total di tengah, legenda persen wajib. Urutan warna: `brand-ink`, `brand`, `peach-ink`, `line-strong`.
- Tren bulanan: `BarChart`, bulan berjalan `brand` dengan label nilai, bulan lain `line-strong`.
- Budget per kategori: `Progress` teal (`brand`); menjadi `negative` di atas 100%.
- Angka selalu tertulis sebagai teks di dekat grafik; grafik diberi `role="img"` dan `aria-label` berisi angkanya.

## Bahasa dan suara

Bahasa Indonesia santai, memakai "kamu". Kalimat pendek, tanpa tanda seru beruntun.

- Tombol diawali kata kerja: "Tambah tugas", "Catat transaksi", "Simpan".
- Sapaan mengikuti jam: "Selamat pagi, Rina".
- Penyemangat seperlunya: "Sedikit lagi, Rina." daripada "Luar biasa!!!".
- Pengingat langganan menyebut nama dan nominal: "Spotify Premium Rp54.990 ditagih hari ini".
- Empty state memberi satu langkah berikutnya: "Belum ada tugas hari ini. Tambah satu tugas kecil supaya tetap jalan."
- Toast memakai kalimat lampau yang spesifik: "Transaksi Rp18.000 dihapus".

## Aksesibilitas

- Semua pasangan teks lolos 4.5:1 di kedua tema, termasuk `on-brand` di atas teal, `on-peach` di atas peach, `on-orange` di atas oranye dan `on-inverse-muted` di atas `inverse`; `line-strong` lolos 3:1 untuk border kontrol dan bar grafik.
- Pemasukan dan pengeluaran dibedakan dengan tanda `+`/`−` sekaligus warna.
- Target sentuh minimal 40px (tombol 40px, baris list ≥56px, FAB 52–56px).
- Checkbox dan switch memakai `role="checkbox"` / `role="switch"` + `aria-checked`; sheet memakai `role="dialog"` + `aria-modal`.

## Implementasi (Next.js + Tailwind + shadcn/ui)

Token di sini dikompilasi menjadi CSS variable (`--canvas`, `--brand`, `--action`, `--space-4`, `--radius-lg`, …), dengan tema gelap di `[data-theme="dark"]`. Di Tailwind, petakan ke `theme.extend`:

```js
colors: {
  canvas: 'var(--canvas)', surface: 'var(--surface)', sunken: 'var(--surface-sunken)',
  ink: 'var(--ink)', muted: 'var(--ink-muted)', line: 'var(--line)',
  action: { DEFAULT: 'var(--action)', fg: 'var(--on-action)' },
  brand: { DEFAULT: 'var(--brand)', fg: 'var(--on-brand)', soft: 'var(--brand-soft)', ink: 'var(--brand-ink)' },
  inverse: { DEFAULT: 'var(--inverse)', fg: 'var(--on-inverse)', muted: 'var(--on-inverse-muted)' },
  peach: { DEFAULT: 'var(--peach)', fg: 'var(--on-peach)', soft: 'var(--peach-soft)', ink: 'var(--peach-ink)' },
  orange: { DEFAULT: 'var(--orange)', fg: 'var(--on-orange)' },
  positive: 'var(--positive)', negative: 'var(--negative)',
},
borderRadius: { sm: 'var(--radius-sm)', md: 'var(--radius-md)', lg: 'var(--radius-lg)' },
boxShadow: { card: 'var(--shadow-card)', pop: 'var(--shadow-pop)' },
fontFamily: { display: 'var(--font-display)', sans: 'var(--font-sans)' },
```

Komponen di sistem ini adalah kelas CSS `hr-*` di `components/bundle.css`, tanpa JavaScript. Pakai langsung, atau jadikan acuan saat menata komponen shadcn/ui (Button, Input, Switch, Sheet, Toast).
