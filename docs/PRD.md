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
- Master data pembelajaran: jenjang, kelas, mata pelajaran, dan keterkaitan mata pelajaran dengan jenjang.
- Pengelolaan tarif les per jenjang dan riwayat perubahannya.
- Pencatatan sesi les dan absensi, termasuk perhitungan tagihan wali murid dan honor tutor.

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
   - Mata pelajaran yang membutuhkan les (dari daftar yang tersedia untuk jenjang siswa).
   - Frekuensi les (jumlah sesi per minggu) serta preferensi hari dan jam les.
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
- Kenaikan kelas atau pergantian semester tidak memerlukan daftar ulang atau pendaftaran baru. Admin memperbarui data siswa (termasuk jenjang/kelas) dan status pendaftaran tetap `VERIFIED`.
- Setelah `VERIFIED`, Wali Murid tidak dapat mengubah data siswa. Mekanisme permohonan perubahan jadwal oleh Wali Murid belum termasuk ruang lingkup saat ini.
- `sessionsPerWeek` adalah total sesi per siswa per minggu. Satu sesi les dapat mencakup lebih dari satu mata pelajaran; rincian penjadwalan dibahas pada modul pencocokan dan sesi les.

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

## 8. Master Data Pembelajaran dan Tarif

### 8.1 Jenjang dan Kelas
- Jenjang yang dikelola: TK, SD, SMP, dan SMA.
- Setiap jenjang memiliki daftar kelas yang berlaku (misalnya TK A, TK B, Kelas 1–6, Kelas 7–9, dan Kelas 10–12).
- Siswa terdaftar pada satu jenjang dan satu kelas yang sesuai dengan jenjang tersebut.

### 8.2 Mata Pelajaran
- Admin mengelola daftar mata pelajaran.
- Satu mata pelajaran dapat terkait ke satu atau lebih jenjang. Sebagai contoh, Matematika dapat tersedia untuk SD, SMP, dan SMA, sedangkan Fisika dapat tersedia untuk SMP dan SMA.
- Wali Murid memilih mata pelajaran yang membutuhkan les dari daftar yang tersedia untuk jenjang siswa.

### 8.3 Tarif Les
Untuk saat ini setiap jenjang memiliki satu paket tarif, dengan durasi 1 sesi les selama 90 menit.

| Jenjang | Tarif Wali Murid per Sesi | Honor Tutor per Sesi | Fee Lembaga per Sesi |
| --- | --- | --- | --- |
| TK | Rp35.000 | Rp25.000 | Rp10.000 |
| SD | Rp35.000 | Rp25.000 | Rp10.000 |
| SMP | Rp40.000 | Rp30.000 | Rp10.000 |
| SMA | Rp50.000 | Rp40.000 | Rp10.000 |

Ketentuan tarif:
- Tarif tidak dibedakan berdasarkan mata pelajaran; tarif ditentukan oleh jenjang siswa.
- Fee lembaga merupakan selisih antara tarif wali murid dan honor tutor.
- Admin dapat mengubah tarif dengan menetapkan tanggal mulai berlaku tarif baru.
- Perubahan tarif berlaku untuk semua siswa, baik siswa lama maupun siswa baru, pada sesi les yang belum terlaksana sejak tanggal mulai berlaku.
- Sesi les yang sudah terlaksana tetap menggunakan tarif dan honor tutor yang berlaku pada tanggal sesi tersebut.

## 9. Alur Sesi Les dan Absensi

1. Wali Murid menentukan frekuensi les saat pendaftaran, yaitu jumlah sesi per minggu (misalnya 4 sesi per minggu). Satu sesi sama dengan satu kali les selama 90 menit.
2. Setelah tutor ditugaskan, sesi les berjalan sesuai jadwal yang disepakati.
3. Setiap sesi les dicatat dengan tanggal sesi, siswa, tutor, dan status kehadiran.
4. Tutor mencatat status sesi pada hari yang sama; pencatatan dapat menyusul apabila diperlukan.
5. Status sesi:
   - **Terjadwal**: sesi telah dijadwalkan dan belum berlangsung atau belum dicatat hasilnya.
   - **Terlaksana**: sesi les berlangsung.
   - **Tidak Hadir**: siswa tidak hadir dan sesi tidak berlangsung.
   - **Dibatalkan**: sesi dibatalkan dan tidak berlangsung.
6. Penentuan tarif mengikuti tanggal sesi, bukan tanggal pencatatan absensi. Pencatatan absensi yang menyusul tetap menggunakan tarif yang berlaku pada tanggal sesi tersebut.
7. Hanya sesi berstatus **Terlaksana** yang menghasilkan tagihan untuk Wali Murid dan honor untuk Tutor.
8. Sesi berstatus **Tidak Hadir** atau **Dibatalkan** tidak ditagihkan kepada Wali Murid dan tidak menghasilkan honor untuk Tutor.
9. Perhitungan tagihan dan honor pada tahap ini menghasilkan data rincian untuk keperluan operasional; proses pembayaran aktual belum termasuk dalam ruang lingkup.

## 10. Status dan Istilah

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
| Sesi Les | Terjadwal | Sesi telah dijadwalkan dan belum berlangsung |
| Sesi Les | Terlaksana | Sesi berlangsung; ditagihkan kepada Wali Murid dan menghasilkan honor Tutor |
| Sesi Les | Tidak Hadir | Siswa tidak hadir; tidak ditagihkan dan tidak menghasilkan honor Tutor |
| Sesi Les | Dibatalkan | Sesi dibatalkan; tidak ditagihkan dan tidak menghasilkan honor Tutor |

## 11. Aturan Bisnis

- Akun Tutor hanya dibuat oleh Admin.
- Wali Murid dapat mendaftar secara mandiri atau dibuatkan oleh Admin.
- Satu Wali Murid dapat memiliki banyak siswa; satu siswa hanya terhubung dengan satu Wali Murid.
- Kenaikan kelas atau pergantian semester tidak memerlukan daftar ulang atau pendaftaran baru; data siswa diperbarui oleh Admin.
- Siswa harus berstatus `VERIFIED` sebelum dapat dicocokkan dengan tutor.
- Pencocokan tutor mempertimbangkan bidang ajar, jenjang, ketersediaan waktu, dan jarak.
- Penugasan tutor hanya terjadi setelah tutor menerima tawaran dari Admin.
- Jika tutor menolak, tawaran selesai dan Admin perlu menawarkan kepada tutor lain.
- Data siswa dan Wali Murid bersifat pribadi; akses dibatasi sesuai peran.
- Satu mata pelajaran dapat terkait ke beberapa jenjang; Wali Murid hanya dapat memilih mata pelajaran yang tersedia untuk jenjang siswa.
- Tarif les ditentukan oleh jenjang siswa dan tidak dibedakan per mata pelajaran.
- Perubahan tarif berlaku untuk semua siswa pada sesi yang belum terlaksana sejak tanggal mulai berlaku; sesi yang sudah terlaksana tetap memakai tarif lama.
- Satu sesi les berdurasi 90 menit; satu sesi sama dengan satu kali les.
- Hanya sesi les berstatus Terlaksana yang ditagihkan kepada Wali Murid dan menghasilkan honor Tutor.
- Sesi les yang Tidak Hadir atau Dibatalkan tidak ditagihkan dan tidak menghasilkan honor Tutor.
- Penentuan tarif dan honor tutor mengikuti tanggal sesi les, termasuk untuk absensi yang dicatat menyusul.

## 12. Roadmap Fase

| Fase | Cakupan |
| --- | --- |
| Fase 1 | Autentikasi dan pengelolaan akun (Admin, Tutor, Wali Murid) |
| Fase 2 | Pendaftaran siswa oleh Wali Murid dan verifikasi oleh Admin |
| Fase 3 | Profil tutor: jenjang, mata pelajaran, ketersediaan waktu, alamat dan lokasi |
| Fase 4 | Pencocokan tutor dan alur tawaran tutor |
| Fase 5 | Master data pembelajaran dan tarif, pencatatan sesi les dan absensi, perhitungan tagihan dan honor |
