# Pusbikes Now & Future

Aplikasi polling untuk satu acara dengan tiga tampilan yang tersinkron.

## Jalankan di laptop

1. Instal Node.js 22 atau versi lebih baru.
2. Ekstrak paket, lalu buka **Jalankan-Polling.cmd** di Windows. Dari terminal, perintah yang sama adalah `node server.js`.
3. Buka [Panel moderator](http://127.0.0.1:4178/?view=moderator) pada laptop yang menjalankan aplikasi.
4. Buka **Layar utama** dari panel moderator dan pindahkan tab ke proyektor. Klik **Layar penuh**.
5. Sambungkan HP ke Wi-Fi yang sama. Scan QR pada layar utama menggunakan satu HP untuk memeriksa akses sebelum acara. Jaringan tamu harus mengizinkan komunikasi antardevice ke laptop pada port 4178.

Gunakan alamat 127.0.0.1 untuk mengakses moderator langsung dari laptop. Data lokal tersimpan di folder `.data` dan akan tetap ada setelah server dimatikan. Jalankan satu server per folder data. Tutup terminal jika acara selesai.

## Urutan saat acara

1. Polling pembuka otomatis terbuka. Peserta menjawab **Suasana kerja**, **Faktor utama**, dan **Usulan peserta** di satu formulir dan mengirimnya sekali.
2. Klik **Tutup polling** lalu **Tampilkan hasil**. Layar menampilkan distribusi jawaban, persentase, dan jumlah usulan. Usulan mentah hanya muncul di panel moderator.
3. Masukkan ringkasan usulan pada **Bahan sharing session** dan pilih **Sharing session**. Bahas bersama Kepala Pusbikes.
4. Simpan dua sampai lima pilihan pada **Pilihan voting prioritas**. Pilih **Voting prioritas**, buka polling, tutup, lalu tampilkan hasil.

Setiap browser bisa memberi satu jawaban per pertanyaan. Aplikasi tidak meminta nama atau akun peserta. Usulan mentah hanya tampil di panel moderator. Tombol reset menghapus respons, ringkasan, dan opsi prioritas untuk memulai sesi baru.

## Pasang di Vercel atau Netlify

1. Jalankan `supabase.sql` di SQL Editor pada proyek Supabase yang disiapkan untuk acara. Vercel atau Netlify menjalankan aplikasi, sementara Supabase menyimpan respons agar semua perangkat memakai sesi yang sama.
2. Masukkan kode ke repositori Git dan impor sebagai proyek baru. Pilih preset **Other** di Vercel. Di Netlify, gunakan konfigurasi `netlify.toml` yang disertakan. Aplikasi menggunakan Node.js 22+ tanpa dependensi npm atau langkah build.
3. Tambahkan variabel server `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (legacy service role JWT), dan `MODERATOR_KEY` (kunci acak minimal 16 karakter). Simpan kunci hanya pada pengaturan environment server.
4. Setelah deploy, buka URL aplikasi di laptop kemudian pilih **Moderator**. Layar utama akan membuat QR dengan URL situs yang sedang dibuka. Uji polling menggunakan browser laptop dan satu HP sebelum acara.

Satu database dengan tabel ini menyimpan satu sesi. Gunakan proyek database terpisah untuk uji coba dan acara apabila kedua aplikasi dijalankan bersamaan.

