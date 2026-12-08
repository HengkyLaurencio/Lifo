# Agenda

Week strip tujuh hari ditambah timeline event, untuk rail desktop dan layar Agenda mobile.

- Week strip: `.hr-week` berisi 7 `button.hr-day`; hari terpilih `aria-current="date"` (fill `action`), hari yang punya event diberi `has-event` (titik `brand-ink`).
- Timeline: `.hr-timeline` > `.hr-event` (jam, titik, judul, meta). Warna titik lewat `--dot` sesuai modul asal: `brand-ink` event biasa, `peach-ink` kerja/tugas, `brand-ink` keuangan, `peach-ink` pribadi.
- Event yang sedang berlangsung: `is-now` (titik terisi). Format jam `09.00`, durasi "45 mnt" / "2 jam".
