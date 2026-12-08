# Themes

Dashboard yang sama di tema terang dan gelap, berdampingan, dengan tujuh warna inti tiap tema.

- Tema dipilih dengan `data-theme="light"` atau `data-theme="dark"` pada `<html>`; bisa juga pada satu pembungkus (seperti kartu ini) untuk pratinjau.
- Bawaan: ikuti `prefers-color-scheme`. Pengaturan menawarkan Terang, Gelap, dan Ikuti sistem; simpan pilihan di `localStorage`.
- Komponen hanya memakai token, jadi tidak ada kelas khusus tema gelap. Kalau sebuah komponen baru terlihat salah di salah satu panel ini, perbaiki tokennya, bukan komponennya.
- Teal, peach, oranye tetap; latar, teks, dan `action` berganti. Slate `inverse` menggelap di tema gelap supaya sidebar dan bottom nav tidak terlalu terang.
