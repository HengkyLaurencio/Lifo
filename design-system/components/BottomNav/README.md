# BottomNav

Navigasi mobile: kartu `radius-lg` 72px melayang di bawah, empat tujuan plus FAB "Tambah" di tengah.

- Isi tetap: Hari ini, Agenda, (FAB), Keuangan, Catatan. Todo dibuka dari Hari ini.
- Bar berwarna `inverse` (tetap gelap di kedua tema), FAB oranye `orange`. Tujuan aktif: `aria-current="page"`, label putih `on-inverse` dan ikon di lingkaran putih (bukan hanya beda warna). Label selalu tampil, jangan ikon saja.
- Beri jarak `space-4` dari tepi layar dan tambah `env(safe-area-inset-bottom)`.
