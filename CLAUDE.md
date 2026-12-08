# Lifo

Personal dashboard "all in one" (Hari ini, Todo, Agenda, Keuangan, Langganan, Catatan, Akun & Pengaturan). Bahasa UI: Indonesia, format `id-ID`.

## Baca sebelum membangun fitur

- `docs/` — PRD dan ERD (sumber kebenaran fitur dan skema). Mulai dari `docs/README.md`.
  - Spesifikasi per modul: `docs/modules/`. Skema database (24 tabel): `docs/ERD.md`; kode skema di `src/db/schema/`.
- `design-system/` — design system Lifo. Mulai dari `design-system/README.md`.
  - `tokens.json`: warna (tema terang/gelap), tipografi, spacing, radius, shadow.
  - `components/bundle.css` dan `components/<Nama>/` (README + preview.html) untuk tiap komponen.
  - Mockup acuan tata letak: `components/DashboardDesktop`, `components/DashboardMobile`, `components/Themes`.

## Keputusan yang sudah tetap

- Stack: Next.js + Tailwind + shadcn/ui, PostgreSQL. PWA.
- Login hanya Google. PIN 6 digit setiap membuka aplikasi; biometrik opsional lewat WebAuthn passkey (PIN tetap cadangan).
- Warna dan komponen mengikuti design system; jangan menambah warna atau varian komponen baru bila yang ada sudah cukup.
- Tema lewat `[data-theme="light|dark"]`.
