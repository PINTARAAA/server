# PRD — Aplikasi Tata Kelola Lembaga Bimbingan Belajar

## 1. Ringkasan Produk

Aplikasi ini membantu pengelolaan operasional sebuah lembaga bimbingan belajar (single lembaga), mulai dari pengelolaan akun, pendaftaran siswa oleh wali murid, verifikasi data oleh admin, pencocokan siswa dengan tutor yang sesuai, pencatatan sesi les dan tagihan, hingga permohonan perubahan jadwal, cuti, dan berhenti les beserta jejak aktivitasnya.

Dokumen ini berisi alur bisnis dan aturan produk. Detail teknis implementasi tidak dicakup di sini.

## 2. Aktor dan Peran

| Aktor | Sebutan internal | Tugas utama |
| --- | --- | --- |
| Pengelola | `ADMIN` | Mengelola akun, mengelola seluruh data siswa, memverifikasi pendaftaran siswa, mencocokkan dan menawarkan tutor, memutuskan permohonan berhenti les, mencabut perubahan yang belum berlaku, memantau operasional dan activity log |
| Tutor | `TUTOR` | Mengajar les, melengkapi profil dan ketersediaan mengajar, menerima atau menolak tawaran siswa, mengajukan dan merespons permohonan jadwal/cuti, mengajukan berhenti mengajar |
| Wali Murid | `PARENT` | Mengelola profil anak (menu Anak Saya), mendaftarkan anak untuk les dengan memilih anak terdaftar atau membuat anak baru, memantau status pendaftaran, mengajukan dan merespons permohonan jadwal/cuti, mengajukan berhenti les |

Siswa bukan aktor yang memiliki akun. Data siswa merupakan master mandiri di luar pendaftaran; Wali Murid mengelola profil anaknya, sedangkan Admin mengelola seluruh data siswa dan memverifikasi pendaftaran.

## 3. Ruang Lingkup

### Termasuk
- Pengelolaan akun dan autentikasi untuk Admin, Tutor, dan Wali Murid.
- Pengelolaan data siswa secara mandiri (menu Anak Saya untuk Wali Murid dan Data Siswa untuk Admin).
- Pendaftaran siswa oleh Wali Murid (atau dibuatkan oleh Admin), dengan pilihan memilih siswa yang sudah terdaftar atau membuat siswa baru.
- Verifikasi pendaftaran siswa oleh Admin.
- Profil tutor: jenjang dan mata pelajaran yang diajar, ketersediaan waktu, alamat dan titik lokasi.
- Pencocokan siswa terverifikasi dengan tutor, termasuk pengiriman tawaran mengajar kepada tutor.
- Master data pembelajaran: jenjang, kelas, mata pelajaran, dan keterkaitan mata pelajaran dengan jenjang.
- Pengelolaan tarif les per jenjang dan riwayat perubahannya.
- Pencatatan sesi les dan absensi, termasuk perhitungan tagihan wali murid dan honor tutor.
- Penerbitan invoice bulanan untuk Wali Murid dan penerbitan rekap honor bulanan untuk Tutor secara terpisah, termasuk pencatatan status pembayaran oleh Admin (tunai) dan pembayaran mandiri Wali Murid melalui payment gateway Midtrans.
- Permohonan per slot jadwal rutin: perubahan jadwal (sementara/permanen), cuti les, perpendekan/pembatalan cuti, dan berhenti les/berhenti mengajar, termasuk negosiasi/counter-offer antar pihak.
- Activity log append-only untuk seluruh pengajuan, respons, penolakan, negosiasi, persetujuan, penerapan efek, dan pencabutan permohonan.
- Notifikasi WhatsApp transaksional untuk event invoice, verifikasi absensi, dan pengingat sesi les.
- Pengingat sesi les sebelum sesi dimulai kepada Wali Murid dan Tutor melalui notifikasi in-app, email, dan WhatsApp.

### Belum termasuk (untuk saat ini)
- Onboarding tutor (tutor langsung ditambahkan oleh Admin).
- OTP untuk login (semua aktor login dengan email atau nomor telepon dan password).
- Multi-lembaga.
- Penilaian tutor dan laporan akademik.
- Perubahan mata pelajaran atau penggantian tutor melalui permohonan; perubahan mapel/tutor tetap melalui alur terpisah.
- Notifikasi push untuk permohonan; notifikasi WhatsApp untuk permohonan jadwal/cuti/berhenti dan tawaran tutor belum termasuk. Informasi permohonan tersedia in-app dan melalui email.
- Balasan pesan WhatsApp masuk, chatbot, dan broadcast WhatsApp.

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
- **Wali Murid** hanya dapat melihat dan mengubah data siswa yang terhubung dengan akunnya sendiri; perubahan jenjang siswa yang sudah memiliki pendaftaran `VERIFIED` hanya dapat dilakukan Admin.
- Akses permohonan dan activity log mengikuti kepemilikan siswa/slot: Admin melihat semua, Wali Murid hanya siswa miliknya, Tutor hanya siswa pada penugasan miliknya.

## 5. Alur Data Siswa dan Pendaftaran Siswa

### 5.1 Data Siswa

- Data siswa disimpan **independen dari pendaftaran**. Satu siswa dapat memiliki lebih dari satu pendaftaran les sepanjang waktu, dan setiap pendaftaran tercatat sebagai riwayat siswa.
- Wali Murid memiliki menu **Anak Saya** untuk melihat daftar anak, riwayat pendaftaran, dan mengelola profil anaknya. Admin memiliki menu **Data Siswa** untuk melihat dan mengelola seluruh siswa.
- Wali Murid dapat membuat profil anak lebih dahulu (tanpa pendaftaran), lalu memilih anak tersebut saat membuat pendaftaran. Admin juga dapat menambahkan siswa untuk Wali Murid tertentu.
- Profil siswa memuat biodata (nama, jenis kelamin, tanggal lahir, sekolah, jenjang/kelas, catatan identitas), alamat, dan titik lokasi.
- Wali Murid dapat mengubah field profil non-jenjang anaknya kapan saja, termasuk setelah anak memiliki pendaftaran `VERIFIED`.
- Kenaikan kelas dalam jenjang yang sama (misalnya Kelas 7 → Kelas 8, sama-sama SMP) dapat dilakukan Wali Murid maupun Admin secara langsung dan tidak menghentikan jadwal les aktif.
- Perubahan **jenjang** (misalnya SD → SMP) oleh Wali Murid hanya boleh dilakukan selama anak belum memiliki pendaftaran `VERIFIED`. Setelah anak memiliki les aktif, perubahan jenjang hanya dapat dilakukan Admin (lihat 5.3).

### 5.2 Pendaftaran Siswa

1. Wali Murid membuka form pendaftaran dan memilih salah satu mode:
   - **Anak Terdaftar**: memilih anak yang profilnya sudah ada. Biodata anak tidak diisi ulang. Admin dapat memilih siswa yang sudah terdaftar sesuai wali muridnya.
   - **Anak Baru**: mengisi biodata anak sekaligus jadwal les. Sistem menyimpan profil siswa dan pendaftaran dalam satu transaksi.
2. Pada kedua mode, Wali Murid menentukan **jadwal les rutin mingguan**:
   - Setiap slot berisi **hari**, **jam mulai**, dan **mata pelajaran** yang akan ditempuh pada hari tersebut. Satu slot dapat mencakup lebih dari satu mata pelajaran.
   - **Jam selesai setiap slot dihitung otomatis** dari durasi sesi jenjang pendidikan siswa (lihat bagian 8.3); Wali Murid tidak mengisi jam selesai.
   - Jumlah slot jadwal mingguan menjadi frekuensi les siswa (`sessionsPerWeek`), sehingga tidak diisi terpisah.
   - Contoh jadwal:
     | Hari | Jam | Mata Pelajaran |
     | --- | --- | --- |
     | Senin | 16:00–17:30 | Kimia, Fisika |
     | Rabu | 16:00–17:30 | Matematika, Biologi |
     | Jumat | 16:00–17:30 | Ekonomi |
3. Setelah formulir dikirim, pendaftaran berstatus **Menunggu Verifikasi (`PENDING`)**.
4. Wali Murid dapat memantau status pendaftaran melalui dashboard, termasuk alasan jika ditolak.
5. Admin meninjau pendaftaran:
   - Jika data sesuai, Admin memverifikasi pendaftaran → status **Terverifikasi (`VERIFIED`)**.
   - Jika data tidak sesuai, Admin menolak pendaftaran disertai alasan → status **Ditolak (`REJECTED`)**.
6. Wali Murid dapat memperbaiki jadwal pendaftaran yang ditolak dan mengajukan ulang; pengajuan ulang kembali berstatus `PENDING` untuk ditinjau Admin.
7. Siswa berstatus `VERIFIED` masuk ke tahap pencocokan tutor.

Catatan:
- Siswa yang dibuatkan langsung oleh Admin (misalnya untuk kebutuhan internal) dapat langsung berstatus `VERIFIED`.
- Setiap siswa terhubung dengan satu akun Wali Murid. Satu akun Wali Murid dapat memiliki banyak siswa; satu siswa dapat memiliki banyak pendaftaran.
- Setelah pendaftaran `VERIFIED`, Wali Murid tidak dapat mengubah jadwal pendaftaran. Perubahan jadwal rutin aktif dilakukan melalui mekanisme permohonan (bagian 10). Wali Murid tetap dapat mengubah profil non-jenjang anaknya.
- `sessionsPerWeek` adalah jumlah slot jadwal rutin mingguan yang diisi saat pendaftaran. Satu slot dapat mencakup lebih dari satu mata pelajaran. Slot jadwal ini menjadi dasar plotting tutor per sesi pada modul pencocokan dan menjadi jadwal rutin setelah tawaran tutor diterima.
- Slot jadwal siswa tidak boleh saling bentrok waktu pada hari yang sama, dan seluruh mata pelajaran pada tiap slot harus tersedia untuk jenjang siswa.

### 5.3 Perubahan Jenjang Siswa

- Perubahan jenjang yang dimaksud adalah perubahan `gradeId` ke kelas pada jenjang pendidikan berbeda (misalnya SD → SMP). Kenaikan kelas dalam jenjang yang sama tidak termasuk.
- Sebelum Admin mengubah jenjang siswa, sistem menampilkan **peringatan dampak** berisi jumlah jadwal rutin aktif siswa yang akan dihentikan, tawaran tutor pending yang akan dibatalkan, dan permohonan pending yang akan ditutup.
- Setelah Admin mengonfirmasi, sistem dalam satu transaksi:
  - menghentikan **seluruh jadwal rutin aktif** milik siswa (lintas semua pendaftaran `VERIFIED`) efektif tanggal perubahan; riwayat jadwal dan sesi tetap tersimpan dan absensi sejak tanggal tersebut diblokir;
  - menandai tawaran tutor yang sudah diterima sebagai digantikan (`superseded`) sehingga Admin dapat memplot tutor baru untuk jenjang baru melalui alur pencocokan;
  - membatalkan tawaran tutor pending pada slot siswa;
  - menutup permohonan pending pada jadwal yang dihentikan;
  - memvalidasi mapel setiap slot pendaftaran masih tersedia untuk jenjang baru dan menghitung ulang jam selesai slot;
  - memperbarui data jenjang siswa;
  - mencatat seluruh perubahan di activity log.
- Jika validasi jenjang atau slot gagal (mapel tidak tersedia, slot overlap, atau melewati 24:00), seluruh perubahan dibatalkan dan jadwal tidak dihentikan.
- Sesi sebelum tanggal perubahan tetap sah. Sesi `PENDING_VERIFICATION` diverifikasi memakai snapshot jenjang saat sesi dicatat, bukan jenjang siswa yang baru; sesi `Terlaksana` tetap memakai snapshot tarif dan honor semula.
- Setelah perubahan jenjang berhasil, Admin memplot ulang tutor untuk jenjang baru melalui alur pencocokan dan tawaran (bagian 7).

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
8. Jika seorang Tutor berhenti mengajar pada suatu slot melalui permohonan berhenti (bagian 10), slot tersebut ditutup efektif pada tanggal yang disetujui Admin dan Admin dapat memplot tutor pengganti untuk slot pendaftaran yang sama melalui kembali alur pencocokan dan tawaran.
9. Jika Admin mengubah jenjang siswa (bagian 5.3), seluruh jadwal rutin aktif siswa dihentikan otomatis efektif tanggal perubahan; accepted offer ditandai digantikan, tawaran pending dibatalkan, dan Admin dapat memplot ulang tutor untuk jenjang baru.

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
4. Saat absensi dicatat, record sesi les menyimpan tanggal sesi nyata, jam mulai/selesai dari slot jadwal rutin, siswa, tutor, mapel sesuai slot jadwal rutin, jenjang siswa saat absensi dicatat (snapshot jenjang), dan hasil kehadiran.
5. Untuk sesi yang dilaporkan berlangsung, Tutor atau Admin wajib mengisi **materi** dan **1 foto dokumentasi**. Rincian ini disimpan bersama catatan sesi.
6. Tutor mencatat status sesi pada hari yang sama; pencatatan dapat menyusul apabila diperlukan.
7. Status sesi:
   - **Menunggu Verifikasi**: sesi dilaporkan berlangsung dengan materi dan foto; menunggu verifikasi Tutor dan Wali Murid.
   - **Terlaksana**: sesi telah diverifikasi kedua belah pihak; ditagihkan dan menghasilkan honor.
   - **Tidak Hadir**: siswa tidak hadir dan sesi tidak berlangsung.
   - **Dibatalkan**: sesi dibatalkan dan tidak berlangsung.
   - **Terjadwal**: status lama yang dipertahankan untuk kompatibilitas; tidak dibuat lagi.
8. Sesi yang dilaporkan berlangsung baru menjadi **Terlaksana** setelah **Tutor dan Wali Murid sama-sama memverifikasi** melalui aplikasi. Pengisian absensi oleh Tutor sekaligus menjadi verifikasi Tutor; pengisian oleh Admin tidak otomatis menjadi verifikasi Tutor.
9. Penentuan tarif mengikuti tanggal sesi dan snapshot jenjang sesi (jenjang siswa saat absensi dicatat), bukan jenjang siswa terkini, tanggal pencatatan absensi, maupun tanggal verifikasi. Snapshot tarif diisi saat sesi menjadi Terlaksana.
10. Hanya sesi berstatus **Terlaksana** yang menghasilkan tagihan untuk Wali Murid dan honor untuk Tutor.
11. Sesi berstatus **Menunggu Verifikasi**, **Tidak Hadir**, atau **Dibatalkan** tidak ditagihkan kepada Wali Murid dan tidak menghasilkan honor untuk Tutor.
12. Admin menerbitkan invoice bulanan secara manual, biasanya sekitar tanggal 25 ke atas: semua sesi **Terlaksana** yang belum pernah ditagihkan dikelompokkan menjadi invoice per Wali Murid. Jatuh tempo default adalah hari terakhir bulan saat invoice diterbitkan dan dapat diatur Admin saat penerbitan. Sesi yang baru terverifikasi setelah periode berjalan (termasuk sesi setelah cutoff) ikut ditagihkan pada penerbitan berikutnya.
13. Admin menerbitkan rekap honor Tutor secara terpisah dan manual, biasanya tanggal 1–2 bulan berikutnya. Rekap honor hanya memuat sesi **Terlaksana** yang sudah ditagihkan ke Wali Murid dan belum pernah dibayarkan ke Tutor; sesi yang invoicenya terbit belakangan ikut rekap honor pada penerbitan berikutnya.
14. Invoice memuat rincian sesi per siswa (tanggal, mapel, durasi, nominal) dan dapat dilihat Wali Murid melalui aplikasi; rekap honor dapat dilihat Tutor melalui aplikasi.
15. Invoice Wali Murid dapat dilunasi dengan dua metode: tunai yang dicatat oleh Admin, atau pembayaran mandiri Wali Murid melalui payment gateway Midtrans yang statusnya dikonfirmasi otomatis lewat webhook. Rekap honor Tutor tetap dicatat pelunasannya oleh Admin. Sesi yang sudah ditagihkan atau sudah dibayarkan honornya tidak dapat dikoreksi absensinya.
16. Permohonan perubahan jadwal, cuti, dan berhenti les diatur di bagian 10. Penghentian jadwal otomatis akibat perubahan jenjang siswa (bagian 5.3) juga memblokir absensi sejak tanggal perubahan. Pada tanggal yang diblokir cuti atau berhenti aktif, absensi tidak dapat dicatat; pada perubahan jadwal yang berlaku, absensi mengikuti hari dan jam efektif hasil permohonan. Sesi sebelum tanggal blokir dan invoice/honor yang sudah terbentuk tidak berubah.

## 10. Alur Permohonan Perubahan Jadwal, Cuti, dan Berhenti Les

### 10.1 Prinsip Umum
- Semua permohonan menargetkan **tepat satu slot jadwal rutin** (`lesson_schedule_slots`). Untuk beberapa slot, ajukan beberapa permohonan terpisah.
- Jenis permohonan:

| Jenis | Pemohon | Pemutus | Keterangan |
| --- | --- | --- | --- |
| Perubahan jadwal | Wali Murid / Tutor | Pihak lawan (Wali ↔ Tutor) | Ganti hari dan/atau jam; sementara atau permanen |
| Cuti les | Wali Murid / Tutor | Pihak lawan | Rentang tanggal mulai dan tanggal akhir |
| Perpendekan/pembatalan cuti | Wali Murid / Tutor | Pihak lawan | Permohonan lanjutan atas cuti yang sudah disetujui |
| Berhenti les / Berhenti mengajar | Wali Murid / Tutor | Admin | Wali = Berhenti Les; Tutor = Berhenti Mengajar |
- Selain permohonan, **perubahan jenjang siswa oleh Admin** (bagian 5.3) membuat penghentian otomatis (`TERMINATION`) pada seluruh jadwal rutin aktif siswa efektif tanggal perubahan, tanpa permohonan; accepted offer ditandai digantikan dan tawaran pending dibatalkan.
- Pihak lawan dapat **setuju**, **tolak dengan catatan wajib**, atau memberi **opsi lain (counter-offer)** berupa hari/jam atau tanggal alternatif. Penerima counter-offer dapat setuju, tolak dengan catatan, atau menawar lagi; tidak ada batas jumlah babak negosiasi.
- Maksimal **satu permohonan pending per slot**. Permohonan pending yang tanggal mulai/efektifnya sudah terlewati otomatis berstatus **Kedaluwarsa (`EXPIRED`)**.
- Permohonan tanggal tidak boleh mundur (minimal hari ini, waktu server/UTC). Pada hari-H permohonan masih dapat diproses; mulai hari berikutnya kedaluwarsa.
- Permohonan tidak boleh mengenai tanggal yang sudah memiliki sesi berstatus **Menunggu Verifikasi** atau **Terlaksana**. Sesi berstatus `SCHEDULED` (lama), **Tidak Hadir**, atau **Dibatalkan** tidak menghalangi.
- Efek yang sudah disetujui pada slot yang sama tidak boleh saling beririsan tanggal. Pengecualian: persetujuan berhenti dapat membatalkan/memangkas efek lain, dan perubahan cuti mengubah cuti asal.
- Bentrok jadwal dengan slot lain milik siswa/tutor yang sama atau di luar ketersediaan tutor **hanya menjadi peringatan** dan tidak memblokir pengajuan maupun persetujuan.
- Perubahan mata pelajaran dan penggantian tutor bukan bagian dari permohonan ini.

### 10.2 Perubahan Jadwal
- Hanya mengubah **hari** dan **jam mulai**; jam selesai dihitung otomatis dari durasi slot asal. Hari dan jam baru yang sama persis dengan jadwal saat ini ditolak.
- **Sementara (`TEMPORARY`)**: pemohon mengisi tanggal mulai dan tanggal selesai. Dalam rentang tersebut, pola baru (hari/jam baru) berlaku penuh dan hari lama tidak berlaku; di luar rentang jadwal kembali normal.
- **Permanen (`PERMANENT`)**: pemohon mengisi tanggal mulai berlaku; sejak tanggal tersebut pola baru berlaku seterusnya dan pola lama tidak berlaku lagi.
- Saat disetujui, sistem mencatat penyesuaian jadwal (adjustment) pada slot; jadwal dasar tidak dihapus sehingga riwayat sesi lama tetap utuh.
- Perubahan disetujui otomatis ketika pihak lawan setuju (atau menerima counter-offer), tanpa approval Admin.
- Admin dapat **mencabut** perubahan yang sudah disetujui tetapi **belum mulai** (tanggal mulai masih setelah hari ini) dengan catatan wajib; pencabutan tercatat di activity log. Perubahan yang sudah mulai tidak dapat dicabut.

### 10.3 Cuti Les
- Cuti diberikan untuk satu slot pada rentang **tanggal mulai s.d. tanggal akhir** (inklusif).
- Selama cuti, absensi slot tersebut ditolak; tidak ada sesi, tagihan, maupun honor. Cuti tidak membuat sesi pengganti; setelah tanggal akhir, jadwal normal berjalan otomatis.
- **Perpendekan cuti (`SHORTEN`)**: tanggal akhir baru harus lebih awal dari tanggal akhir cuti saat ini; jika cuti belum mulai, tanggal akhir baru tidak boleh sebelum tanggal mulai cuti; jika cuti sedang berjalan, tanggal akhir baru tidak boleh sebelum hari ini.
- **Pembatalan cuti (`CANCEL`)**: jika cuti belum mulai, cuti dibatalkan sepenuhnya; jika cuti sedang berjalan, cuti berakhir pada hari sebelum persetujuan pembatalan sehingga jadwal normal kembali hari ini.
- Perubahan cuti tidak membuat cuti baru dan tidak dapat dicabut Admin. Perpanjangan cuti tidak disediakan; buat permohonan cuti baru untuk rentang berikutnya.
- Cuti yang sudah disetujui tetapi belum mulai dapat dicabut Admin dengan catatan wajib.

### 10.4 Berhenti Les / Berhenti Mengajar
- Diajukan per slot oleh Wali Murid (**Berhenti Les**) atau Tutor (**Berhenti Mengajar**) dengan tanggal efektif pilihan pemohon.
- **Wajib persetujuan Admin** (setuju/tolak dengan catatan wajib); pihak lawan hanya diberi tahu dan tidak perlu menyetujui.
- Sejak tanggal efektif, slot terblokir permanen dan tidak dapat dipakai absensi. Sesi sebelum tanggal efektif tetap sah: yang sudah Terlaksana tetap ditagihkan/dibayar honornya; yang masih Menunggu Verifikasi tetap dapat diverifikasi.
- Saat berhenti disetujui, penyesuaian aktif lain pada slot yang sama yang mulai pada/setelah tanggal efektif dibatalkan; penyesuaian yang melintasi tanggal efektif dipangkas sampai sehari sebelum tanggal efektif. Semua perubahan adjustment tercatat di activity log.
- Berhenti oleh **Tutor**: tawaran tutor yang sudah diterima untuk slot tersebut ditandai digantikan (`superseded`) sehingga Admin dapat memplot dan mengirim tawaran tutor pengganti untuk slot pendaftaran yang sama melalui alur pencocokan; slot lama tetap tertutup.
- Berhenti oleh **Wali Murid**: tawaran tutor tidak ditandai digantikan; slot berhenti dan tidak ditawarkan ulang.
- **Penghentian otomatis karena perubahan jenjang siswa oleh Admin**: seluruh jadwal rutin aktif siswa mendapat adjustment `TERMINATION` efektif tanggal perubahan; accepted offer ditandai digantikan, tawaran pending dibatalkan, permohonan pending pada slot terdampak dibatalkan, dan penyesuaian aktif lain ditangani seperti persetujuan berhenti. Setelah itu Admin dapat memplot ulang tutor untuk jenjang baru.
- Berhenti yang sudah disetujui tidak dapat dibatalkan pada tahap ini.

### 10.5 Persetujuan, Negosiasi, dan Penolakan
- Permohonan perubahan jadwal, cuti, dan perubahan cuti: status awal **Menunggu Respons**; pemohon tidak dapat menyetujui permohonannya sendiri.
- Permohonan berhenti: status awal **Menunggu Admin**; hanya Admin yang dapat menyetujui atau menolak.
- **Penolakan** oleh pihak lawan maupun Admin wajib disertai catatan/alasan. Penolakan tercatat di permohonan dan activity log.
- **Counter-offer** untuk perubahan jadwal dapat mengubah mode/tanggal/hari/jam; untuk cuti/perubahan cuti dapat mengubah tanggal. Counter-offer wajib lolos validasi yang sama dengan pengajuan. Counter-offer tidak tersedia untuk berhenti.
- Pemohon dapat **membatalkan** permohonannya selama masih pending (catatan opsional).
- Semua keputusan dan perubahan diverifikasi ulang terhadap aturan tanggal, bentrok adjustment, sesi yang sudah ada, status tutor/pendaftaran, dan target cuti sebelum diterapkan.
- Jika Tutor sudah ditangguhkan atau pendaftaran tidak lagi `VERIFIED`, permohonan tidak dapat dibuat/diproses.
- Permohonan baru pada slot yang sudah memiliki berhenti aktif hanya boleh untuk rentang yang seluruhnya berakhir sebelum tanggal efektif berhenti.

### 10.6 Activity Log
- Semua kejadian berikut dicatat sebagai activity log append-only: pengajuan, counter-offer (beserta terms lama/baru), persetujuan, penolakan (beserta catatan), pembatalan, kedaluwarsa, persetujuan/penolakan Admin, pencabutan Admin, penerapan adjustment, perubahan/pembatalan adjustment, penggantian accepted offer tutor (`superseded`), pembatalan tawaran pending, serta perubahan data siswa dan jenjang siswa.
- Activity log menyimpan pelaku, peran, waktu, aksi, entitas terkait (permohonan/slot/siswa), ringkasan, catatan, dan metadata sebelum/sesudah.
- Activity log tidak dapat diubah atau dihapus.
- Visibilitas: Admin melihat semua; Wali Murid hanya aktivitas siswa miliknya; Tutor hanya aktivitas slot pada penugasan miliknya.

## 11. Otomasi dan Pengingat Terjadwal

### 11.1 Prinsip Umum
- Sistem menjalankan pekerjaan terjadwal secara otomatis di server tanpa perlu dipicu manual melalui endpoint.
- Pekerjaan terjadwal bersifat idempotent: dijalankan ulang atau bersamaan pada beberapa instance server tidak boleh menggandakan data atau pengingat.
- Kegagalan satu pekerjaan tidak menghentikan pekerjaan terjadwal lain.
- Semua perhitungan tanggal dan waktu untuk otomasi menggunakan UTC, konsisten dengan aturan permohonan dan invoice, kecuali penentuan waktu pengingat sesi les yang memakai zona waktu lembaga (default `Asia/Jakarta`).
- Pada Fase 7, pekerjaan terjadwal mencatat pengingat sebagai event siap kirim; pengiriman email dan notifikasi in-app dikerjakan pada Fase 8 (notifikasi).

### 11.2 Kedaluwarsa Otomatis Permohonan
- Permohonan pending yang melewati tanggal mulai/efektifnya diubah otomatis menjadi **Kedaluwarsa (`EXPIRED`)** oleh sistem, mengikuti aturan kedaluwarsa pada bagian 10.
- Kedaluwarsa otomatis dicatat di activity log dengan pelaku sistem (`SYSTEM`) dan tidak mengirim email.
- Pemeriksaan kedaluwarsa saat permohonan dibaca melalui aplikasi tetap dipertahankan sebagai pengaman tambahan.

### 11.3 Pengingat Permohonan Belum Direspons
- Bila **24 jam** sejak pengajuan atau counter-offer terakhir belum ada respons, sistem menyiapkan pengingat untuk responder aktif.
- Untuk perubahan jadwal, cuti, dan perubahan cuti, responder aktif adalah pihak lawan sesuai posisi negosiasi terakhir. Untuk berhenti les/berhenti mengajar, responder aktif adalah Admin.
- Setiap counter-offer memulai ulang hitungan 24 jam dan membuka tahap pengingat baru.
- Pengingat hanya dibuat satu kali per tahap untuk setiap penerima; tidak ada pengingat berulang selama belum ada counter-offer.
- Pengingat hanya ditujukan kepada akun berstatus aktif; akun ditangguhkan dilewati.

### 11.4 Pengingat Invoice Belum Dibayar
- Invoice berstatus terbit dan belum dibayar menghasilkan pengingat untuk Wali Murid pada **H-3** dan **H-1** sebelum jatuh tempo.
- Setelah jatuh tempo lewat, sistem menyiapkan pengingat untuk Wali Murid dan rekap untuk seluruh Admin aktif.
- Setiap tahap pengingat hanya dibuat satu kali per penerima; invoice yang sudah lunas tidak menghasilkan pengingat.
- Invoice yang jatuh temponya sebelum fitur pengingat diaktifkan tidak diproses mundur agar tidak membanjiri penerima.

### 11.5 Pengingat Sesi Les
- Sistem mengirim pengingat kepada **Wali Murid dan Tutor aktif** sesuai jadwal rutin aktif, dengan lead time default **60 menit sebelum sesi les dimulai** (dapat dikonfigurasi).
- Karena catatan sesi les baru dibuat saat absensi dicatat, kejadian les yang akan datang dihitung dari jadwal rutin aktif dengan mempertimbangkan penyesuaian jadwal aktif (perubahan sementara/permanen) serta pemblokiran cuti dan berhenti les.
- Pengingat tidak dibuat untuk slot/jadwal nonaktif, tanggal yang diblokir cuti atau berhenti, penerima berstatus ditangguhkan, atau tanggal yang sudah memiliki catatan sesi les.
- Setiap kejadian les diingatkan satu kali untuk setiap penerima; pengingat dikirim melalui notifikasi in-app, email, dan WhatsApp.
- Jam jadwal les mengikuti zona waktu lembaga (default `Asia/Jakarta`); pengingat tiba sekitar 55–60 menit sebelum sesi dimulai.

## 12. Status dan Istilah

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
| Tawaran Tutor | Dibatalkan (`CANCELLED`) | Tawaran pending dibatalkan sistem, misalnya karena perubahan jenjang siswa |
| Jadwal Rutin | Aktif | Pola slot mingguan (hari, jam, mapel) yang sudah diterima tutor; berulang tanpa tanggal selesai |
| Jadwal Rutin | Nonaktif | Pola slot mingguan yang dihentikan, termasuk otomatis karena perubahan jenjang siswa |
| Sesi Les | Terjadwal | Status lama untuk kompatibilitas; tidak dibuat lagi |
| Sesi Les | Menunggu Verifikasi | Sesi dilaporkan berlangsung dengan materi dan foto; menunggu verifikasi Tutor dan Wali Murid |
| Sesi Les | Terlaksana | Sesi telah diverifikasi Tutor dan Wali Murid; ditagihkan kepada Wali Murid dan menghasilkan honor Tutor |
| Sesi Les | Tidak Hadir | Siswa tidak hadir; tidak ditagihkan dan tidak menghasilkan honor Tutor |
| Sesi Les | Dibatalkan | Sesi dibatalkan; tidak ditagihkan dan tidak menghasilkan honor Tutor |
| Permohonan | Menunggu Respons (`PENDING_RESPONSE`) | Menunggu keputusan pihak lawan; dapat disetujui, ditolak, atau diberi counter-offer |
| Permohonan | Menunggu Admin (`PENDING_ADMIN`) | Permohonan berhenti menunggu keputusan Admin |
| Permohonan | Disetujui (`APPROVED`) | Permohonan disetujui dan efek jadwal/cuti/berhenti diterapkan sesuai tanggal efektif |
| Permohonan | Ditolak (`REJECTED`) | Permohonan ditolak dengan catatan wajib; tidak ada efek |
| Permohonan | Dibatalkan (`CANCELLED`) | Dibatalkan pemohon saat pending atau dicabut Admin sebelum mulai; tidak ada efek |
| Permohonan | Kedaluwarsa (`EXPIRED`) | Permohonan pending terlewati tanggal mulai/efektifnya tanpa keputusan |
| Penyesuaian Jadwal | Aktif (`ACTIVE`) | Adjustment perubahan jadwal/cuti/berhenti yang berlaku pada rentang tanggalnya |
| Penyesuaian Jadwal | Dibatalkan (`CANCELLED`) | Adjustment dibatalkan sebelum berlaku (pencabutan Admin, pembatalan cuti, atau digantikan berhenti) |
| Cuti | Berlaku | Tanggal sesi berada dalam rentang adjustment cuti aktif; absensi diblokir |
| Berhenti | Berlaku | Tanggal sesi pada/setelah tanggal efektif adjustment berhenti; absensi diblokir |
| Pengingat | Outbox Pengingat | Catatan event pengingat yang sudah dibuat sistem dan siap dikirim pada fase notifikasi |
| Pengingat Permohonan | Pengingat 24 Jam | Pengingat untuk responder aktif atas permohonan pending yang belum direspons 24 jam sejak proposal terakhir |
| Pengingat Invoice | H-3 / H-1 / Terlambat | Tahap pengingat invoice belum dibayar sebelum dan sesudah jatuh tempo |
| Pengingat Sesi Les | Pengingat 60 Menit | Pengingat yang dikirim kepada Wali Murid dan Tutor sebelum sesi les dimulai sesuai lead time yang dikonfigurasi |
| Notifikasi WhatsApp | Aktif | Kanal notifikasi tambahan melalui gateway WhatsApp untuk event invoice, verifikasi absensi, dan pengingat sesi les |

## 13. Aturan Bisnis

- Akun Tutor hanya dibuat oleh Admin.
- Wali Murid dapat mendaftar secara mandiri atau dibuatkan oleh Admin.
- Satu Wali Murid dapat memiliki banyak siswa; satu siswa hanya terhubung dengan satu Wali Murid. Data siswa independen dari pendaftaran; satu siswa dapat memiliki banyak pendaftaran sepanjang waktu.
- Wali Murid dapat mengelola profil anaknya melalui menu Anak Saya; field non-jenjang dan kenaikan kelas dalam jenjang yang sama dapat diubah kapan saja. Perubahan jenjang ke jenjang berbeda setelah siswa memiliki pendaftaran `VERIFIED` hanya dapat dilakukan Admin.
- Form pendaftaran menyediakan pilihan Anak Terdaftar (memilih siswa yang sudah ada) atau Anak Baru (membuat profil siswa + pendaftaran dalam satu transaksi).
- Kenaikan kelas atau pergantian semester dalam jenjang yang sama tidak memerlukan daftar ulang atau pendaftaran baru dan tidak menghentikan jadwal aktif.
- Sebelum Admin mengubah jenjang siswa, sistem menampilkan peringatan dampak; saat dikonfirmasi, seluruh jadwal rutin aktif siswa dihentikan otomatis efektif tanggal perubahan, accepted offer ditandai digantikan, tawaran pending dibatalkan, dan permohonan pending pada slot terdampak ditutup. Riwayat jadwal dan sesi tetap tersimpan.
- Perubahan jenjang gagal dan dibatalkan seluruhnya jika mapel slot tidak tersedia untuk jenjang baru atau slot menjadi tidak valid (overlap/melewati 24:00).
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
- Penentuan tarif dan honor tutor mengikuti tanggal sesi les dan snapshot jenjang sesi saat absensi dicatat, termasuk untuk absensi yang dicatat menyusul; snapshot tarif diisi saat sesi menjadi Terlaksana.
- Foto dokumentasi disimpan di storage (lokal atau S3) dan diakses melalui endpoint terautentikasi.
- Setiap permohonan hanya menargetkan satu slot jadwal rutin; maksimal satu permohonan pending per slot.
- Perubahan jadwal hanya mengubah hari dan jam; sementara memakai rentang tanggal, permanen berlaku sejak tanggal mulai seterusnya.
- Perubahan jadwal dan cuti diputuskan oleh pihak lawan (Wali ↔ Tutor) melalui setuju, tolak dengan catatan wajib, atau counter-offer; berhenti les/berhenti mengajar diputuskan Admin.
- Cuti dan berhenti tidak membuat sesi pengganti; selama tanggal diblokir tidak ada absensi, tagihan, maupun honor baru.
- Permohonan tidak boleh mengenai tanggal yang sudah memiliki sesi Menunggu Verifikasi atau Terlaksana, dan tanggal mulai tidak boleh mundur.
- Permohonan pending yang terlewati tanggal mulai/efektifnya otomatis kedaluwarsa; Admin dapat mencabut perubahan/cuti yang disetujui tetapi belum mulai dengan catatan wajib.
- Konflik waktu dengan slot lain atau ketersediaan tutor hanya menjadi peringatan dan tidak menghalangi permohonan.
- Berhenti oleh Tutor menandai tawaran tutor yang diterima sebagai digantikan sehingga slot dapat diplot ulang ke tutor pengganti; berhenti oleh Wali Murid tidak memplot ulang slot.
- Perubahan jenjang siswa oleh Admin menghentikan seluruh jadwal rutin aktif siswa otomatis (adjustment berhenti efektif tanggal perubahan), menandai accepted offer digantikan, membatalkan tawaran pending, dan menutup permohonan pending pada slot terdampak; Admin kemudian memplot ulang tutor untuk jenjang baru.
- Setiap catatan sesi les menyimpan snapshot jenjang siswa saat absensi dicatat; verifikasi sesi Menunggu Verifikasi memakai snapshot jenjang tersebut dan sesi Terlaksana memakai snapshot tarif/honor.
- Semua pengajuan, respons, penolakan (dengan catatan), negosiasi, persetujuan, penerapan efek, pencabutan, dan penggantian tawaran tutor dicatat dalam activity log append-only yang tidak dapat diubah atau dihapus.
- Permohonan pending yang terlewati tanggal mulai/efektifnya juga kedaluwarsa otomatis melalui pekerjaan terjadwal di server, tanpa menunggu permohonan dibuka; activity log mencatat pelaku `SYSTEM`.
- Sistem menyiapkan pengingat untuk permohonan pending yang belum direspons 24 jam setelah pengajuan/counter-offer terakhir; hitungan dimulai ulang saat counter-offer.
- Sistem menyiapkan pengingat invoice belum dibayar pada H-3 dan H-1 sebelum jatuh tempo untuk Wali Murid, serta setelah jatuh tempo untuk Wali Murid dan rekap Admin; invoice lunas dikecualikan.
- Sistem mengirim pengingat sesi les kepada Wali Murid dan Tutor aktif kira-kira 60 menit sebelum sesi dimulai berdasarkan jadwal rutin efektif; kejadian yang diblokir cuti/berhenti atau sudah memiliki catatan sesi tidak diingatkan.
- Notifikasi WhatsApp dikirim untuk event invoice (Wali Murid), verifikasi absensi hanya kepada Wali Murid setelah Tutor mencatat absensi yang membutuhkan verifikasi, dan pengingat sesi les kepada Wali Murid dan Tutor.
- Notifikasi WhatsApp tidak dikirim kepada Admin, untuk tawaran tutor, maupun untuk permohonan perubahan jadwal/cuti/berhenti; kegagalan pengiriman WhatsApp tidak menggagalkan aksi utama dan tidak mengubah response API.
- Seluruh otomasi dan pengingat bersifat idempotent dan memakai tanggal UTC, kecuali penentuan waktu pengingat sesi les yang memakai zona waktu lembaga (default `Asia/Jakarta`); pengiriman email dan notifikasi in-app dilakukan pada fase notifikasi, dan notifikasi WhatsApp pada Fase 9.

## 14. Roadmap Fase

| Fase | Cakupan |
| --- | --- |
| Fase 1 | Autentikasi dan pengelolaan akun (Admin, Tutor, Wali Murid) |
| Fase 2 | Pengelolaan data siswa mandiri (Anak Saya/Data Siswa), pendaftaran siswa oleh Wali Murid (Anak Terdaftar/Anak Baru) dan verifikasi oleh Admin |
| Fase 3 | Profil tutor: jenjang, mata pelajaran, ketersediaan waktu, alamat dan lokasi |
| Fase 4 | Pencocokan tutor dan alur tawaran tutor |
| Fase 5 | Master data pembelajaran dan tarif, pencatatan sesi les dan absensi, perhitungan tagihan dan honor, penerbitan invoice bulanan dan rekap honor |
| Fase 6 | Permohonan perubahan jadwal, cuti, berhenti les/berhenti mengajar, negosiasi/counter-offer, plotting ulang tutor, dan activity log |
| Fase 7 | Otomasi terjadwal: scheduler server, kedaluwarsa otomatis permohonan, deteksi pengingat permohonan dan invoice ke outbox |
| Fase 8 | Notifikasi: pengiriman email dan notifikasi in-app untuk event pengingat |
| Fase 9 | Notifikasi WhatsApp transaksional melalui gateway WAHA untuk event invoice, verifikasi absensi, dan pengingat sesi les |
| Fase 10 | Pengingat sesi les 60 menit sebelum sesi mulai kepada Wali Murid dan Tutor (in-app, email, WhatsApp) |

## 15. Notifikasi WhatsApp

### 15.1 Prinsip Umum
- WhatsApp adalah kanal notifikasi tambahan; pengiriman in-app dan email yang sudah ada tetap berjalan.
- Hanya untuk notifikasi transaksional; tidak untuk broadcast, marketing, balasan pesan masuk, atau chatbot.
- Penerima WhatsApp hanya Wali Murid dan Tutor; Admin tidak menerima notifikasi WhatsApp.
- Pengiriman membutuhkan nomor telepon yang valid; nomor tidak valid atau tidak tersedia dilewati tanpa menggagalkan aksi utama.
- Kegagalan pengiriman WhatsApp dicatat untuk operasional dan tidak mengubah hasil aksi maupun response API; tidak ada retry otomatis pada fase ini.
- Pengingat dikirim satu kali per notifikasi yang baru dibuat dan mengikuti mekanisme idempotensi notifikasi.
- Isi pesan ringkas, berbahasa Indonesia, memuat informasi yang diperlukan saja, dan menyertakan tautan ke dashboard.

### 15.2 Event yang Dikirim ke WhatsApp

| Kategori | Event | Penerima |
| --- | --- | --- |
| Invoice | Invoice diterbitkan, mendekati jatuh tempo, lewat jatuh tempo, dan invoice lunas | Wali Murid |
| Absensi | Verifikasi absensi setelah Tutor mencatat absensi yang membutuhkan verifikasi | Wali Murid |
| Sesi les | Pengingat sesi les sebelum sesi dimulai | Wali Murid dan Tutor |

### 15.3 Event yang Tidak Dikirim ke WhatsApp
- Tawaran tutor (`TUTOR_OFFER`).
- Seluruh notifikasi permohonan perubahan jadwal, cuti, perubahan cuti, dan berhenti les, termasuk pengingat permohonan.
- Seluruh notifikasi yang ditujukan kepada Admin.
- Email reset password dan notifikasi non-transaksional lainnya.

### 15.4 Operasional
- Gateway WhatsApp dijalankan sebagai layanan terpisah (WAHA) dan dapat dinonaktifkan tanpa memengaruhi notifikasi in-app maupun email.
- Konfigurasi teknis, batas waktu, normalisasi nomor, dan pengujian diatur pada SPEC 13.
