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
- Penerbitan invoice bulanan untuk Wali Murid dan penerbitan rekap honor bulanan untuk Tutor secara terpisah, termasuk pencatatan status pembayaran oleh Admin.

### Belum termasuk (untuk saat ini)
- Onboarding tutor (tutor langsung ditambahkan oleh Admin).
- OTP untuk login (semua aktor login dengan email atau nomor telepon dan password).
- Multi-lembaga.
- Pembayaran mandiri Wali Murid melalui payment gateway, penilaian tutor, dan laporan akademik.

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
   - **Jadwal les rutin mingguan**: daftar slot jadwal yang berulang setiap minggu. Setiap slot berisi **hari**, **jam mulai**, dan **mata pelajaran** yang akan ditempuh pada hari tersebut. Satu slot dapat mencakup lebih dari satu mata pelajaran.
   - **Jam selesai setiap slot dihitung otomatis** dari durasi sesi jenjang pendidikan siswa (lihat bagian 8.3); Wali Murid tidak mengisi jam selesai.
   - Jumlah slot jadwal mingguan menjadi frekuensi les siswa (`sessionsPerWeek`), sehingga tidak diisi terpisah.
   - Contoh jadwal:
     | Hari | Jam | Mata Pelajaran |
     | --- | --- | --- |
     | Senin | 16:00–17:30 | Kimia, Fisika |
     | Rabu | 16:00–17:30 | Matematika, Biologi |
     | Jumat | 16:00–17:30 | Ekonomi |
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
- `sessionsPerWeek` adalah jumlah slot jadwal rutin mingguan yang diisi Wali Murid saat pendaftaran. Satu slot dapat mencakup lebih dari satu mata pelajaran. Slot jadwal ini menjadi dasar plotting tutor per sesi pada modul pencocokan dan menjadi jadwal rutin setelah tawaran tutor diterima.
- Slot jadwal siswa tidak boleh saling bentrok waktu pada hari yang sama, dan seluruh mata pelajaran pada tiap slot harus tersedia untuk jenjang siswa.

## 6. Profil Tutor

Setiap tutor memiliki profil yang mencakup:
- Data diri singkat.
- Alamat dan titik lokasi tempat tinggal atau lokasi mengajar.
- Jenjang/kelas yang mampu diajar.
- Mata pelajaran yang mampu diajar.
- Ketersediaan waktu mengajar (hari dan jam).

Tutor dapat memperbarui data profilnya sendiri; Admin dapat melihat dan mengelola seluruh profil tutor.

## 7. Alur Pencocokan Tutor

1. Setiap slot jadwal rutin mingguan pada siswa berstatus `VERIFIED` dicocokkan secara terpisah. Untuk setiap slot, sistem menampilkan kandidat tutor berdasarkan:
   - Kecocokan mata pelajaran yang tercantum pada slot tersebut dengan kemampuan tutor untuk jenjang siswa.
   - Kecocokan jenjang/kelas siswa.
   - Ketersediaan waktu tutor yang beririsan dengan hari dan rentang jam slot tersebut.
   - Jarak antara lokasi tutor dan lokasi siswa.
2. Admin meninjau kandidat tutor untuk tiap slot. Admin boleh memplot slot ke tutor aktif mana pun meskipun tutor tersebut tidak memenuhi seluruh kriteria kecocokan.
3. Admin **memplot** setiap slot jadwal mingguan ke satu tutor, lalu mengirimkan **tawaran untuk slot tersebut** kepada tutor yang dipilih. Satu tawaran hanya berlaku untuk satu slot jadwal.
4. Tutor merespons tawaran untuk slot tersebut:
   - **Menerima**: slot jadwal tersebut menjadi jadwal rutin aktif yang ditugaskan kepada tutor tersebut. Jika tutor sudah memiliki penugasan untuk siswa yang sama, slot ditambahkan ke penugasan tersebut; jika belum, dibuat penugasan baru.
   - **Menolak**: tawaran slot ditutup, slot kembali belum terplot, dan Admin dapat memplot slot tersebut ke tutor lain tanpa mengganggu slot lain.
5. Proses plotting dan penawaran diulang per slot sampai seluruh slot jadwal mingguan siswa mendapatkan tutor.
6. Satu siswa dapat memiliki tutor berbeda untuk slot jadwal yang berbeda, dan satu tutor dapat memegang lebih dari satu slot untuk siswa yang sama.
7. Jadwal rutin yang terbentuk tidak memiliki tanggal mulai maupun tanggal selesai dan belum membuat catatan sesi les. Catatan sesi les baru dibuat saat absensi diisi (lihat bagian 9).

## 8. Master Data Pembelajaran dan Tarif

### 8.1 Jenjang dan Kelas
- Jenjang yang dikelola: TK, SD, SMP, dan SMA.
- Setiap jenjang memiliki daftar kelas yang berlaku (misalnya TK A, TK B, Kelas 1–6, Kelas 7–9, dan Kelas 10–12).
- Siswa terdaftar pada satu jenjang dan satu kelas yang sesuai dengan jenjang tersebut.

### 8.2 Mata Pelajaran
- Admin mengelola daftar mata pelajaran.
- Satu mata pelajaran dapat terkait ke satu atau lebih jenjang. Sebagai contoh, Matematika dapat tersedia untuk SD, SMP, dan SMA, sedangkan Fisika dapat tersedia untuk SMP dan SMA.
- Wali Murid memilih mata pelajaran per slot jadwal les dari daftar yang tersedia untuk jenjang siswa; satu slot dapat memuat lebih dari satu mata pelajaran.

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
- Durasi sesi pada tarif jenjang (`sessionDurationMinutes`, default 90 menit) dipakai untuk menghitung jam selesai slot jadwal rutin siswa saat pendaftaran.
- Fee lembaga merupakan selisih antara tarif wali murid dan honor tutor.
- Admin dapat mengubah tarif dengan menetapkan tanggal mulai berlaku tarif baru.
- Perubahan tarif berlaku untuk semua siswa, baik siswa lama maupun siswa baru, pada sesi les yang belum terlaksana sejak tanggal mulai berlaku.
- Sesi les yang sudah terlaksana tetap menggunakan tarif dan honor tutor yang berlaku pada tanggal sesi tersebut.

## 9. Alur Sesi Les dan Absensi

1. Wali Murid menentukan jadwal les rutin mingguan saat pendaftaran: setiap slot berisi hari, jam mulai, mapel, dan jam selesai yang dihitung dari durasi jenjang siswa. Jumlah slot menjadi frekuensi sesi per minggu.
2. Setelah Admin memplot slot ke tutor dan tutor menerima tawaran slot tersebut, slot menjadi **jadwal rutin aktif**. Jadwal rutin bersifat berulang mingguan, tanpa tanggal mulai, tanpa tanggal selesai, dan bukan catatan sesi les.
3. **Catatan sesi les tidak dibuat otomatis dari jadwal rutin.** Record sesi les baru dibuat ketika Tutor atau Admin mengisi absensi dari slot jadwal rutin untuk kejadian les pada tanggal tertentu. Tidak ada pembuatan sesi manual di luar slot jadwal rutin.
4. Saat absensi dicatat, record sesi les menyimpan tanggal sesi nyata, jam mulai/selesai dari slot jadwal rutin, siswa, tutor, mapel sesuai slot jadwal rutin, dan hasil kehadiran.
5. Untuk sesi yang dilaporkan berlangsung, Tutor atau Admin wajib mengisi **materi** dan **1 foto dokumentasi**. Rincian ini disimpan bersama catatan sesi.
6. Tutor mencatat status sesi pada hari yang sama; pencatatan dapat menyusul apabila diperlukan.
7. Status sesi:
   - **Menunggu Verifikasi**: sesi dilaporkan berlangsung dengan materi dan foto; menunggu verifikasi Tutor dan Wali Murid.
   - **Terlaksana**: sesi telah diverifikasi kedua belah pihak; ditagihkan dan menghasilkan honor.
   - **Tidak Hadir**: siswa tidak hadir dan sesi tidak berlangsung.
   - **Dibatalkan**: sesi dibatalkan dan tidak berlangsung.
   - **Terjadwal**: status lama yang dipertahankan untuk kompatibilitas; tidak dibuat lagi.
8. Sesi yang dilaporkan berlangsung baru menjadi **Terlaksana** setelah **Tutor dan Wali Murid sama-sama memverifikasi** melalui aplikasi. Pengisian absensi oleh Tutor sekaligus menjadi verifikasi Tutor; pengisian oleh Admin tidak otomatis menjadi verifikasi Tutor.
9. Penentuan tarif mengikuti tanggal sesi, bukan tanggal pencatatan absensi maupun tanggal verifikasi. Snapshot tarif diisi saat sesi menjadi Terlaksana.
10. Hanya sesi berstatus **Terlaksana** yang menghasilkan tagihan untuk Wali Murid dan honor untuk Tutor.
11. Sesi berstatus **Menunggu Verifikasi**, **Tidak Hadir**, atau **Dibatalkan** tidak ditagihkan kepada Wali Murid dan tidak menghasilkan honor untuk Tutor.
12. Admin menerbitkan invoice bulanan secara manual, biasanya sekitar tanggal 25 ke atas: semua sesi **Terlaksana** yang belum pernah ditagihkan dikelompokkan menjadi invoice per Wali Murid. Jatuh tempo default adalah hari terakhir bulan saat invoice diterbitkan dan dapat diatur Admin saat penerbitan. Sesi yang baru terverifikasi setelah periode berjalan (termasuk sesi setelah cutoff) ikut ditagihkan pada penerbitan berikutnya.
13. Admin menerbitkan rekap honor Tutor secara terpisah dan manual, biasanya tanggal 1–2 bulan berikutnya. Rekap honor hanya memuat sesi **Terlaksana** yang sudah ditagihkan ke Wali Murid dan belum pernah dibayarkan ke Tutor; sesi yang invoicenya terbit belakangan ikut rekap honor pada penerbitan berikutnya.
14. Invoice memuat rincian sesi per siswa (tanggal, mapel, durasi, nominal) dan dapat dilihat Wali Murid melalui aplikasi; rekap honor dapat dilihat Tutor melalui aplikasi.
15. Pembayaran hanya dicatat oleh Admin dengan menandai invoice atau rekap honor sebagai lunas; pembayaran mandiri oleh Wali Murid dan integrasi payment gateway belum termasuk ruang lingkup. Sesi yang sudah ditagihkan atau sudah dibayarkan honornya tidak dapat dikoreksi absensinya.

## 10. Status dan Istilah

| Istilah | Status | Arti |
| --- | --- | --- |
| Akun | Aktif | Akun dapat menggunakan aplikasi |
| Akun | Ditangguhkan | Akun tidak dapat menggunakan aplikasi |
| Pendaftaran Siswa | `PENDING` | Menunggu verifikasi Admin |
| Pendaftaran Siswa | `VERIFIED` | Data siswa sudah diverifikasi dan siap dicocokkan dengan tutor |
| Pendaftaran Siswa | `REJECTED` | Pendaftaran ditolak Admin dengan alasan; dapat diajukan ulang |
| Tawaran Tutor | Menunggu | Tawaran untuk satu slot jadwal telah dikirim, belum direspons tutor |
| Tawaran Tutor | Diterima | Tutor bersedia mengambil slot jadwal; slot menjadi jadwal rutin aktif untuk tutor tersebut |
| Tawaran Tutor | Ditolak | Tutor menolak slot jadwal; Admin dapat memplot slot tersebut ke tutor lain |
| Jadwal Rutin | Aktif | Pola slot mingguan (hari, jam, mapel) yang sudah diterima tutor; berulang tanpa tanggal selesai |
| Jadwal Rutin | Nonaktif | Pola slot mingguan yang dihentikan |
| Sesi Les | Terjadwal | Status lama untuk kompatibilitas; tidak dibuat lagi |
| Sesi Les | Menunggu Verifikasi | Sesi dilaporkan berlangsung dengan materi dan foto; menunggu verifikasi Tutor dan Wali Murid |
| Sesi Les | Terlaksana | Sesi telah diverifikasi Tutor dan Wali Murid; ditagihkan kepada Wali Murid dan menghasilkan honor Tutor |
| Sesi Les | Tidak Hadir | Siswa tidak hadir; tidak ditagihkan dan tidak menghasilkan honor Tutor |
| Sesi Les | Dibatalkan | Sesi dibatalkan; tidak ditagihkan dan tidak menghasilkan honor Tutor |

## 11. Aturan Bisnis

- Akun Tutor hanya dibuat oleh Admin.
- Wali Murid dapat mendaftar secara mandiri atau dibuatkan oleh Admin.
- Satu Wali Murid dapat memiliki banyak siswa; satu siswa hanya terhubung dengan satu Wali Murid.
- Kenaikan kelas atau pergantian semester tidak memerlukan daftar ulang atau pendaftaran baru; data siswa diperbarui oleh Admin.
- Siswa harus berstatus `VERIFIED` sebelum dapat dicocokkan dengan tutor.
- Pencocokan tutor dilakukan per slot jadwal rutin mingguan siswa dan mempertimbangkan mapel slot, jenjang, ketersediaan waktu pada hari/rentang jam slot, dan jarak.
- Admin memplot satu slot jadwal ke satu tutor dan mengirim tawaran per slot. Admin boleh memplot slot ke tutor aktif yang tidak memenuhi kriteria kecocokan.
- Penugasan tutor hanya terjadi setelah tutor menerima tawaran untuk slot jadwal tersebut.
- Jika tutor menolak, tawaran slot selesai dan Admin perlu memplot slot tersebut kepada tutor lain; slot lain tidak terpengaruh.
- Satu siswa dapat memiliki tutor berbeda per slot jadwal; satu tutor dapat memegang lebih dari satu slot untuk siswa yang sama melalui satu penugasan siswa ↔ tutor.
- Jadwal rutin bersifat berulang mingguan, tidak memiliki tanggal mulai maupun tanggal selesai, dan tidak membuat catatan sesi les secara otomatis.
- Catatan sesi les baru dibuat saat absensi diisi dari slot jadwal rutin untuk kejadian les pada tanggal tertentu.
- Sesi yang dilaporkan berlangsung wajib memiliki materi dan tepat satu foto dokumentasi; sesi baru berstatus Terlaksana setelah diverifikasi Tutor dan Wali Murid melalui aplikasi.
- Data siswa, Wali Murid, dan foto dokumentasi sesi bersifat pribadi; akses dibatasi sesuai peran.
- Satu mata pelajaran dapat terkait ke beberapa jenjang; Wali Murid hanya dapat memilih mata pelajaran yang tersedia untuk jenjang siswa.
- Tarif les ditentukan oleh jenjang siswa dan tidak dibedakan per mata pelajaran.
- Durasi sesi les mengikuti durasi tarif jenjang siswa (default 90 menit); jam selesai slot jadwal pendaftaran dihitung otomatis dari durasi tersebut.
- Perubahan tarif berlaku untuk semua siswa pada sesi yang belum terlaksana sejak tanggal mulai berlaku; sesi yang sudah terlaksana tetap memakai tarif lama.
- Satu sesi les sama dengan satu kali les.
- Hanya catatan sesi les berstatus Terlaksana yang ditagihkan kepada Wali Murid dan menghasilkan honor Tutor.
- Catatan sesi les yang Menunggu Verifikasi, Tidak Hadir, atau Dibatalkan tidak ditagihkan dan tidak menghasilkan honor Tutor.
- Penentuan tarif dan honor tutor mengikuti tanggal sesi les, termasuk untuk absensi yang dicatat menyusul; snapshot tarif diisi saat sesi menjadi Terlaksana.
- Foto dokumentasi disimpan di storage (lokal atau S3) dan diakses melalui endpoint terautentikasi.

## 12. Roadmap Fase

| Fase | Cakupan |
| --- | --- |
| Fase 1 | Autentikasi dan pengelolaan akun (Admin, Tutor, Wali Murid) |
| Fase 2 | Pendaftaran siswa oleh Wali Murid dan verifikasi oleh Admin |
| Fase 3 | Profil tutor: jenjang, mata pelajaran, ketersediaan waktu, alamat dan lokasi |
| Fase 4 | Pencocokan tutor dan alur tawaran tutor |
| Fase 5 | Master data pembelajaran dan tarif, pencatatan sesi les dan absensi, perhitungan tagihan dan honor, penerbitan invoice bulanan dan rekap honor |
