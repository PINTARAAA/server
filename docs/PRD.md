# PRD — Aplikasi Tata Kelola Lembaga Bimbingan Belajar

## 1. Ringkasan Produk

Aplikasi ini membantu pengelolaan operasional sebuah lembaga bimbingan belajar (single lembaga), mulai dari pengelolaan akun, pendaftaran siswa oleh wali murid, verifikasi data oleh admin, hingga pencocokan siswa dengan tutor yang sesuai.

Dokumen ini berisi alur bisnis dan aturan produk. Detail teknis implementasi tidak dicakup di sini.

## 2. Aktor dan Peran

| Aktor | Sebutan internal | Tugas utama |
| --- | --- | --- |
| Pengelola | `ADMIN` | Mengelola akun, memverifikasi pendaftaran siswa, mencocokkan dan menawarkan tutor, memantau operasional |
| Tutor | `TUTOR` | Mengajar les, melengkapi profil dan ketersediaan mengajar, menerima atau menolak tawaran siswa |
| Wali Murid | `PARENT` | Mendaftarkan anak (siswa) untuk les, memantau status pendaftaran |

Siswa bukan aktor yang memiliki akun. Data siswa dikelola oleh wali murid dan diverifikasi oleh admin.

## 3. Ruang Lingkup

### Termasuk
- Pengelolaan akun dan autentikasi untuk Admin, Tutor, dan Wali Murid.
- Pendaftaran siswa oleh Wali Murid (atau dibuatkan oleh Admin).
- Verifikasi data siswa oleh Admin.
- Profil tutor: jenjang dan mata pelajaran yang diajar, ketersediaan waktu, alamat dan titik lokasi.
- Pencocokan siswa terverifikasi dengan tutor, termasuk pengiriman tawaran mengajar kepada tutor.

### Belum termasuk (untuk saat ini)
- Onboarding tutor (tutor langsung ditambahkan oleh Admin).
- OTP untuk login (semua aktor login dengan email atau nomor telepon dan password).
- Multi-lembaga.
- Pembayaran, penilaian tutor, dan laporan akademik.

## 4. Alur Akun dan Autentikasi

### 4.1 Pembuatan Akun
- **Admin**: akun admin awal sudah tersedia saat sistem pertama kali digunakan.
- **Tutor**: hanya dapat ditambahkan oleh Admin. Tutor tidak melalui proses pendaftaran mandiri atau onboarding.
- **Wali Murid**: dapat mendaftar sendiri, atau dibuatkan akunnya oleh Admin.

### 4.2 Login dan Keamanan Akun
- Semua aktor login menggunakan email atau nomor telepon dan password.
- Tidak ada verifikasi OTP untuk login.
- Wali Murid yang mendaftar sendiri dapat langsung masuk setelah pendaftaran berhasil.
- Akun dapat berstatus aktif atau ditangguhkan oleh Admin. Akun yang ditangguhkan tidak dapat menggunakan aplikasi.
- Aktor dapat keluar dari akun dan dapat meminta pengaturan ulang password melalui email.

### 4.3 Hak Akses
- **Admin** memiliki akses ke seluruh data dan fungsi pengelolaan.
- **Tutor** hanya dapat melihat dan mengubah data terkait dirinya dan siswa yang ditugaskan kepadanya.
- **Wali Murid** hanya dapat melihat dan mengubah data siswa yang terhubung dengan akunnya sendiri.

## 5. Alur Pendaftaran Siswa

1. Wali Murid mengisi formulir pendaftaran anak dengan data:
   - Biodata siswa (nama, jenis kelamin, tanggal lahir, data sekolah, jenjang/kelas, dan data identitas lain yang relevan).
   - Alamat tempat tinggal dan titik lokasi tempat les.
   - Mata pelajaran yang membutuhkan les.
   - Preferensi hari dan jam les.
2. Setelah formulir dikirim, pendaftaran berstatus **Menunggu Verifikasi (`PENDING`)**.
3. Wali Murid dapat memantau status pendaftaran melalui dashboard, termasuk alasan jika ditolak.
4. Admin meninjau pendaftaran:
   - Jika data sesuai, Admin memverifikasi pendaftaran → status **Terverifikasi (`VERIFIED`)**.
   - Jika data tidak sesuai, Admin menolak pendaftaran disertai alasan → status **Ditolak (`REJECTED`)**.
5. Wali Murid dapat memperbaiki data yang ditolak dan mengajukan ulang; pengajuan ulang kembali berstatus `PENDING` untuk ditinjau Admin.
6. Siswa berstatus `VERIFIED` masuk ke tahap pencocokan tutor.

Catatan:
- Siswa yang dibuatkan langsung oleh Admin (misalnya untuk kebutuhan internal) dapat langsung berstatus `VERIFIED`.
- Setiap siswa untuk saat ini hanya terhubung dengan satu akun Wali Murid.
- Satu akun Wali Murid dapat mendaftarkan lebih dari satu anak.
- Data siswa yang sudah `VERIFIED` hanya dapat diubah oleh Admin, kecuali perubahan tertentu yang diizinkan kemudian.

## 6. Profil Tutor

Setiap tutor memiliki profil yang mencakup:
- Data diri singkat.
- Alamat dan titik lokasi tempat tinggal atau lokasi mengajar.
- Jenjang/kelas yang mampu diajar.
- Mata pelajaran yang mampu diajar.
- Ketersediaan waktu mengajar (hari dan jam).

Tutor dapat memperbarui data profilnya sendiri; Admin dapat melihat dan mengelola seluruh profil tutor.

## 7. Alur Pencocokan Tutor

1. Sistem mencari kandidat tutor untuk siswa berstatus `VERIFIED` berdasarkan:
   - Kecocokan mata pelajaran yang dibutuhkan siswa.
   - Kecocokan jenjang/kelas siswa.
   - Ketersediaan waktu tutor yang sesuai dengan preferensi hari dan jam siswa.
   - Jarak antara lokasi tutor dan lokasi siswa.
2. Admin meninjau kandidat tutor yang dihasilkan sistem.
3. Admin mengirimkan **tawaran** kepada salah satu tutor untuk mengambil siswa tersebut.
4. Tutor merespons tawaran:
   - **Menerima**: siswa ditugaskan kepada tutor tersebut.
   - **Menolak**: tawaran ditutup, dan Admin perlu mencari kandidat tutor lain.
5. Proses penawaran dapat diulang untuk tutor lain hingga siswa mendapatkan tutor.

## 8. Status dan Istilah

| Istilah | Status | Arti |
| --- | --- | --- |
| Akun | Aktif | Akun dapat menggunakan aplikasi |
| Akun | Ditangguhkan | Akun tidak dapat menggunakan aplikasi |
| Pendaftaran Siswa | `PENDING` | Menunggu verifikasi Admin |
| Pendaftaran Siswa | `VERIFIED` | Data siswa sudah diverifikasi dan siap dicocokkan dengan tutor |
| Pendaftaran Siswa | `REJECTED` | Pendaftaran ditolak Admin dengan alasan; dapat diajukan ulang |
| Tawaran Tutor | Menunggu | Tawaran telah dikirim, belum direspons tutor |
| Tawaran Tutor | Diterima | Tutor bersedia mengambil siswa; siswa ditugaskan |
| Tawaran Tutor | Ditolak | Tutor menolak; Admin mencari kandidat lain |

## 9. Aturan Bisnis

- Akun Tutor hanya dibuat oleh Admin.
- Wali Murid dapat mendaftar secara mandiri atau dibuatkan oleh Admin.
- Satu Wali Murid dapat memiliki banyak siswa; satu siswa hanya terhubung dengan satu Wali Murid.
- Siswa harus berstatus `VERIFIED` sebelum dapat dicocokkan dengan tutor.
- Pencocokan tutor mempertimbangkan bidang ajar, jenjang, ketersediaan waktu, dan jarak.
- Penugasan tutor hanya terjadi setelah tutor menerima tawaran dari Admin.
- Jika tutor menolak, tawaran selesai dan Admin perlu menawarkan kepada tutor lain.
- Data siswa dan Wali Murid bersifat pribadi; akses dibatasi sesuai peran.

## 10. Roadmap Fase

| Fase | Cakupan |
| --- | --- |
| Fase 1 | Autentikasi dan pengelolaan akun (Admin, Tutor, Wali Murid) |
| Fase 2 | Pendaftaran siswa oleh Wali Murid dan verifikasi oleh Admin |
| Fase 3 | Profil tutor: jenjang, mata pelajaran, ketersediaan waktu, alamat dan lokasi |
| Fase 4 | Pencocokan tutor dan alur tawaran tutor |
