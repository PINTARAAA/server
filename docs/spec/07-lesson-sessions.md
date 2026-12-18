# 07 — Sesi Les, Absensi, Verifikasi, Tagihan & Honor

**Status:** Implemented
**Revisi SPEC 12:** Sudah diimplementasikan (snapshot `student_level_id`, verifikasi memakai snapshot, penghentian jadwal otomatis).
**Fase:** 5
**Rujukan PRD:** Bagian 9 & 10

## 1. Ruang Lingkup

1. **Jadwal rutin mingguan**
   - Jadwal rutin berasal dari slot jadwal pendaftaran yang ditawarkan Admin dan diterima Tutor.
   - Jadwal rutin berupa pola mingguan berulang: hari, jam mulai, jam selesai, dan mapel. Tidak ada tanggal mulai, tanggal selesai, maupun tanggal occurrence.
   - Jadwal rutin tidak membuat catatan sesi (`lesson_sessions`) secara otomatis.
2. **Catatan sesi, absensi, verifikasi, tagihan & honor**
   - Record sesi les baru dibuat saat Tutor atau Admin mencatat absensi dari slot jadwal rutin untuk tanggal nyata.
   - Sesi yang dilaporkan berlangsung wajib memiliki **materi** dan **tepat 1 foto dokumentasi**.
   - Sesi berstatus `PENDING_VERIFICATION` sampai **Tutor dan Wali Murid** sama-sama memverifikasi melalui aplikasi. Setelah keduanya memverifikasi, status menjadi `COMPLETED`.
   - Tagihan Wali Murid dan honor Tutor dihitung hanya dari sesi `COMPLETED`; `PENDING_VERIFICATION`/`ABSENT`/`CANCELLED` tidak ditagihkan dan tidak menghasilkan honor.
   - Pembayaran aktual belum termasuk ruang lingkup.
3. **Jadwal efektif, permohonan & perubahan jenjang**
   - Perubahan jadwal, cuti, dan berhenti les diatur di SPEC 09 (`09-permohonan.md`) melalui `schedule_slot_adjustments`; data jadwal rutin dasar (`lesson_schedule_slots`) tidak diubah.
   - Perubahan jenjang siswa oleh Admin (SPEC 12) membuat adjustment `TERMINATION` otomatis pada seluruh jadwal rutin aktif siswa efektif tanggal perubahan; absensi memakai resolusi jadwal efektif yang sama.
   - Absensi dan listing jadwal membaca jadwal efektif slot pada tanggal terkait (`resolveEffectiveSchedule`).
4. **Snapshot jenjang sesi**
   - Setiap catatan sesi menyimpan jenjang siswa saat absensi dicatat (`student_level_id`); verifikasi sesi `PENDING_VERIFICATION` memakai snapshot jenjang tersebut, bukan jenjang siswa terkini.

## 2. Data Model

### Enum

- `lesson_session_status`: `SCHEDULED`, `PENDING_VERIFICATION`, `COMPLETED`, `ABSENT`, `CANCELLED`
  - `SCHEDULED` dipertahankan untuk kompatibilitas; tidak dibuat lagi oleh alur baru.
  - `PENDING_VERIFICATION`: absensi terlaksana sudah dicatat (materi + foto) dan menunggu verifikasi kedua pihak.
  - `COMPLETED`: sudah diverifikasi Tutor dan Wali; snapshot tarif terisi dan sesi ditagihkan.
  - `ABSENT`/`CANCELLED`: tidak berlangsung; tidak ditagihkan.

### Tabel `lesson_schedules`

Satu jadwal rutin per penugasan siswa ↔ tutor. Tidak memiliki tanggal mulai/selesai.

| Kolom | Tipe | Aturan |
| --- | --- | --- |
| `id` | uuid | PK, default random |
| `assignment_id` | uuid | Not null, unique, FK `student_assignments.id`, cascade |
| `is_active` | boolean | Not null, default true |
| `created_at` | timestamptz | Not null, default now |
| `updated_at` | timestamptz | Not null, default now |

### Tabel `lesson_schedule_slots`

Satu baris mewakili satu slot jadwal rutin aktif yang berasal dari penerimaan tawaran satu slot pendaftaran.

| Kolom | Tipe | Aturan |
| --- | --- | --- |
| `id` | uuid | PK, default random |
| `schedule_id` | uuid | Not null, FK `lesson_schedules.id`, cascade |
| `registration_slot_id` | uuid | Not null, FK `registration_schedule_slots.id`, restrict |
| `accepted_offer_id` | uuid | Not null, unique, FK `tutor_offers.id`, restrict |
| `day_of_week` | smallint | Not null, 1–7; snapshot dari slot pendaftaran |
| `start_time` | time | Not null; snapshot |
| `end_time` | time | Not null; snapshot, check `end_time > start_time` |
| `is_active` | boolean | Not null, default true |
| `created_at` | timestamptz | Not null, default now |
| `updated_at` | timestamptz | Not null, default now |

Constraint: unique `(schedule_id, day_of_week, start_time)`.
Index:
- `lesson_schedule_slots_schedule_id_idx(schedule_id)`
- `lesson_schedule_slots_registration_slot_id_idx(registration_slot_id)`

Aturan:
- Satu `accepted_offer_id` hanya menghasilkan satu jadwal rutin slot.
- Slot hanya dibuat melalui penerimaan tawaran (modul Pencocokan & Tawaran); tidak ada tanggal atau kolom occurrence.
- `day_of_week`, `start_time`, `end_time`, dan mapel disalin sebagai snapshot saat penerimaan tawaran; perubahan data pendaftaran setelahnya tidak mengubah jadwal rutin aktif.

### Tabel `lesson_schedule_slot_subjects`

Snapshot mapel untuk satu slot jadwal rutin.

| Kolom | Tipe | Aturan |
| --- | --- | --- |
| `schedule_slot_id` | uuid | Not null, FK `lesson_schedule_slots.id`, cascade |
| `subject_id` | uuid | Not null, FK `subjects.id`, restrict |

Primary key: `(schedule_slot_id, subject_id)`.
Index: `lesson_schedule_slot_subjects_subject_id_idx(subject_id)`.

### Tabel `lesson_sessions`

Catatan kejadian sesi les nyata; dibuat saat absensi diisi dari slot jadwal rutin.

| Kolom | Tipe | Aturan |
| --- | --- | --- |
| `id` | uuid | PK, default random |
| `assignment_id` | uuid | Not null, FK `student_assignments.id`, restrict |
| `schedule_slot_id` | uuid | Nullable, FK `lesson_schedule_slots.id`, set null; asal slot jadwal rutin |
| `schedule_adjustment_id` | uuid | Nullable, FK `schedule_slot_adjustments.id`, set null; adjustment jadwal efektif yang dipakai saat absensi (null bila memakai pola asal) |
| `student_level_id` | uuid | Not null, FK `education_levels.id`, restrict; snapshot jenjang siswa saat absensi dicatat |
| `session_date` | date | Not null; tanggal nyata sesi les |
| `start_time` | time | Not null; snapshot dari jam efektif slot jadwal rutin (atau adjustment) |
| `end_time` | time | Nullable; snapshot dari jam efektif slot jadwal rutin (atau adjustment) |
| `status` | `lesson_session_status` | Not null |
| `material` | text | Nullable; wajib untuk `PENDING_VERIFICATION`/`COMPLETED` |
| `photo_key` | text | Nullable; key object storage foto dokumentasi |
| `photo_mime_type` | text | Nullable; `image/jpeg`, `image/png`, atau `image/webp` |
| `photo_size_bytes` | integer | Nullable; ukuran file foto |
| `recorded_by` | uuid | Nullable, FK `users.id`, set null |
| `recorded_at` | timestamptz | Nullable |
| `tutor_verified_by` | uuid | Nullable, FK `users.id`, set null |
| `tutor_verified_at` | timestamptz | Nullable |
| `parent_verified_by` | uuid | Nullable, FK `users.id`, set null |
| `parent_verified_at` | timestamptz | Nullable |
| `parent_rating` | smallint | Nullable; rating Wali 1–5 |
| `parent_rating_comment` | varchar(500) | Nullable; pesan rating, hanya boleh ada jika `parent_rating` terisi |
| `parent_rated_at` | timestamptz | Nullable; waktu rating pertama dibuat |
| `parent_rating_updated_at` | timestamptz | Nullable; waktu edit rating |
| `parent_rating_edit_count` | smallint | Not null, default 0; maksimal 1 (check 0–1) |
| `tariff_id` | uuid | Nullable, FK `education_level_tariffs.id`, restrict |
| `price_per_session` | integer | Nullable; snapshot tarif wali murid |
| `tutor_fee` | integer | Nullable; snapshot honor tutor |
| `session_duration_minutes` | integer | Nullable; snapshot durasi |
| `created_at` | timestamptz | Not null, default now |
| `updated_at` | timestamptz | Not null, default now |

Constraint:
- Unique `(assignment_id, session_date, start_time)`.
- Partial unique `(schedule_slot_id, session_date)` saat `schedule_slot_id` tidak null; mencegah lebih dari satu record sesi untuk slot rutin yang sama pada tanggal yang sama.
- Check snapshot tarif:
  - Jika `status = 'COMPLETED'`: `tariff_id`, `price_per_session`, `tutor_fee`, `session_duration_minutes` wajib `NOT NULL`, `price_per_session > 0`, `tutor_fee >= 0`, `tutor_fee <= price_per_session`, `session_duration_minutes > 0`.
  - Jika `status <> 'COMPLETED'`: keempat kolom snapshot wajib `NULL`.
- Check konten absensi:
  - Jika `status IN ('PENDING_VERIFICATION', 'COMPLETED')`: `material` tidak null dan tidak kosong, `photo_key`, `photo_mime_type`, `photo_size_bytes` tidak null, serta `photo_size_bytes > 0`.
- Check verifikasi penyelesaian:
  - Jika `status = 'COMPLETED'`: `tutor_verified_at` dan `parent_verified_at` wajib tidak null.
- Check rating:
  - `parent_rating` null atau 1–5.
  - `parent_rating_comment` hanya boleh terisi jika `parent_rating` terisi.
  - `parent_rating_edit_count` antara 0 dan 1.

Index:
- `lesson_sessions_assignment_id_idx(assignment_id)`
- `lesson_sessions_schedule_slot_id_idx(schedule_slot_id)`
- `lesson_sessions_schedule_adjustment_id_idx(schedule_adjustment_id)`
- `lesson_sessions_student_level_id_idx(student_level_id)`
- `lesson_sessions_session_date_idx(session_date)`
- `lesson_sessions_status_idx(status)`

Tidak ada kolom `occurrence_date` dan tidak ada partial unique occurrence rolling; penanda slot asal cukup `schedule_slot_id` + `session_date`.

### Tabel `lesson_session_subjects`

| Kolom | Tipe | Aturan |
| --- | --- | --- |
| `lesson_session_id` | uuid | Not null, FK `lesson_sessions.id`, cascade delete |
| `subject_id` | uuid | Not null, FK `subjects.id`, restrict |

Primary key: `(lesson_session_id, subject_id)`.
Index: `lesson_session_subjects_subject_id_idx(subject_id)`.

Validasi: mapel catatan sesi disalin dari snapshot mapel `lesson_schedule_slot_subjects` slot rutin; slot wajib memiliki minimal satu mapel.

Aturan turunan:

- `institution_fee = price_per_session - tutor_fee` dihitung saat laporan, tidak disimpan.
- Satu catatan sesi les = satu kali les; durasi mengikuti snapshot `session_duration_minutes` dari tarif yang berlaku pada `session_date`.
- Satu catatan sesi selalu terikat pada satu `student_assignment` (satu tutor).

## 3. Aturan Bisnis

### Jadwal Rutin

- Jadwal rutin dibuat hanya dari penerimaan tawaran slot oleh Tutor (modul Pencocokan & Tawaran).
- Saat tawaran pertama seorang tutor untuk suatu pendaftaran diterima: buat `student_assignments` untuk `(registration_id, tutor_id)`, buat `lesson_schedules` untuk assignment tersebut, lalu buat `lesson_schedule_slots` dari slot pendaftaran.
- Saat tutor yang sama menerima tawaran slot lain untuk pendaftaran yang sama: pakai assignment dan `lesson_schedules` yang sudah ada, lalu tambahkan `lesson_schedule_slots` baru.
- Saat tutor berbeda menerima slot lain: buat assignment dan `lesson_schedules` baru untuk tutor tersebut.
- Slot jadwal rutin menyalin `day_of_week`, `start_time`, `end_time`, dan mapel dari slot pendaftaran sebagai snapshot.
- Jadwal rutin tidak memiliki tanggal mulai, tanggal selesai, atau tanggal occurrence; tidak ada materialisasi `lesson_sessions`.
- Penerimaan tawaran menolak bentrok waktu aktual dengan slot jadwal rutin aktif lain milik tutor yang sama atau siswa yang sama (`409`).
- Perubahan jadwal, cuti, dan penghentian slot setelah aktif diatur melalui permohonan di SPEC 09. Permohonan tidak mengubah baris `lesson_schedule_slots`; efeknya disimpan sebagai `schedule_slot_adjustments` yang dibaca saat resolusi jadwal efektif.
- Plotting ulang slot setelah tutor berhenti mengajar diatur di SPEC 06 dan SPEC 09 (accepted offer ditandai `superseded`).

### Pencatatan Sesi dan Absensi

- Record sesi les tidak dibuat otomatis dari jadwal rutin. Record sesi baru dibuat ketika Tutor atau Admin mencatat absensi untuk sebuah `lesson_schedule_slots` pada `session_date`.
- Tidak ada endpoint pembuatan sesi manual di luar slot jadwal rutin dan tidak ada penjadwalan ulang sesi.
- Validasi saat absensi dicatat:
  - Slot harus ada, aktif, dan jadwal rutinnya aktif.
  - Tutor hanya boleh mencatat absensi untuk slot miliknya sendiri; Admin boleh untuk semua slot.
  - Tanggal sesi tidak boleh di masa depan untuk `PRESENT`/`ABSENT`; `CANCELLED` boleh untuk tanggal mendatang.
  - Resolusi jadwal efektif (`resolveEffectiveSchedule` di SPEC 09) untuk `session_date`:
    - jika tanggal berada dalam adjustment `LEAVE` atau `TERMINATION` yang aktif → absensi ditolak `409`;
    - jika tanggal berada dalam adjustment perubahan jadwal (`TEMPORARY_CHANGE`/`PERMANENT_CHANGE`) → hari dan jam efektif memakai `new_day_of_week`/`new_start_time`/`new_end_time`; hari dari `session_date` harus sesuai hari efektif;
    - jika tidak ada adjustment → hari dan jam efektif memakai pola asal slot.
  - Hari dari `session_date` harus sesuai hari efektif slot. Jika tidak sesuai → `400`.
  - Tidak boleh membuat record kedua untuk `(schedule_slot_id, session_date)` yang sama (`409`).
- Permintaan absensi berupa `multipart/form-data` dengan field `sessionDate`, `status` (`PRESENT | ABSENT | CANCELLED`), `material`, dan `photo`.
- Saat `status = PRESENT`:
  - `material` wajib diisi (trim tidak kosong).
  - Wajib tepat satu `photo` dengan tipe `image/jpeg`, `image/png`, atau `image/webp`, ukuran maksimal 5 MB.
  - Sistem membuat `lesson_sessions` berstatus `PENDING_VERIFICATION`, menyalin `start_time`/`end_time` dari jadwal efektif, mengisi `schedule_adjustment_id` bila memakai adjustment (null bila pola asal), menyimpan `student_level_id` dari jenjang siswa saat absensi dicatat, menyalin mapel slot ke `lesson_session_subjects`, menyimpan materi, dan mengunggah foto ke storage (key `lesson-sessions/<sessionId>/<uuid>.<ext>`).
  - Jika pelaku adalah Tutor, `tutor_verified_by`/`tutor_verified_at` diisi saat itu juga, dan setelah transaksi sukses sistem mengirim email notifikasi verifikasi ke Wali Murid pemilik siswa (dilewati jika email kosong). Jika pelaku adalah Admin, verifikasi Tutor tetap kosong dan email tidak dikirim.
  - Jika transaksi database gagal setelah upload, file foto dihapus kembali.
- Saat `status = ABSENT` atau `CANCELLED`:
  - Status langsung disimpan sebagai `ABSENT`/`CANCELLED`, tanpa materi, foto, maupun snapshot tarif.
  - Tidak memerlukan verifikasi kedua pihak.
- Status sesi dan efeknya:

| Status | Tagihan Wali Murid | Honor Tutor | Snapshot harga/fee | Materi & Foto |
| --- | --- | --- | --- | --- |
| `SCHEDULED` (lama) | Tidak | Tidak | Tidak ada | Tidak wajib |
| `PENDING_VERIFICATION` | Tidak | Tidak | Tidak ada | Wajib |
| `COMPLETED` | Ya | Ya | Diisi | Wajib |
| `ABSENT` | Tidak | Tidak | Tidak ada | Tidak wajib |
| `CANCELLED` | Tidak | Tidak | Tidak ada | Tidak wajib |

### Verifikasi Sesi

- Sesi `PENDING_VERIFICATION` diverifikasi melalui aplikasi oleh dua pihak:
  - **Tutor** pemilik assignment (`POST /sessions/:id/verify` sebagai `TUTOR`) mengisi `tutor_verified_by`/`tutor_verified_at`.
  - **Wali Murid** pemilik siswa (`POST /sessions/:id/verify` sebagai `PARENT`) mengisi `parent_verified_by`/`parent_verified_at`.
- Verifikasi bersifat idempoten: jika pihak tersebut sudah terverifikasi, permintaan mengembalikan data sesi tanpa mengubah apa pun.
- Verifikasi hanya diizinkan saat status `PENDING_VERIFICATION`; status lain ditolak (`409`).
- Saat verifikasi kedua pihak sudah lengkap:
  1. Ambil jenjang dari kolom snapshot `lesson_sessions.student_level_id` (bukan jenjang siswa saat ini).
  2. Cari tarif yang berlaku pada `session_date` untuk jenjang snapshot tersebut (`effective_from <= session_date`, urut `effective_from desc`, ambil satu).
  3. Jika tarif tidak ditemukan → `409`; perubahan dibatalkan dan sesi tetap `PENDING_VERIFICATION`.
  4. Simpan snapshot `tariff_id`, `price_per_session`, `tutor_fee`, `session_duration_minutes` dan ubah status menjadi `COMPLETED`.
- Penentuan tarif mengikuti `session_date` dan snapshot jenjang sesi, bukan `recorded_at`, waktu verifikasi, maupun jenjang siswa terkini.
- Perubahan jenjang siswa setelah absensi dicatat tidak mengubah `student_level_id`; sesi `PENDING_VERIFICATION` tetap diverifikasi dengan jenjang lama. Sesi `COMPLETED` memakai snapshot tarif/honor yang sudah tersimpan.
- Perubahan tarif master setelah sesi `COMPLETED` tidak mengubah snapshot sesi tersebut.
- Admin tidak memverifikasi atas nama pihak mana pun. Admin dapat mengoreksi absensi melalui `PATCH /sessions/:id/attendance`:
  - Status tujuan `COMPLETED` hanya boleh jika kedua verifikasi sudah terisi dan materi/foto ada; snapshot tarif dihitung ulang sesuai `session_date` dan `student_level_id` snapshot sesi.
  - Status tujuan `PENDING_VERIFICATION` memerlukan materi/foto yang ada; snapshot tarif dikosongkan dan verifikasi kedua pihak direset.
  - Status tujuan `ABSENT`/`CANCELLED` mengosongkan snapshot tarif dan verifikasi (materi/foto lama tetap disimpan sebagai jejak audit).
  - `recorded_by`/`recorded_at` diperbarui ke Admin yang melakukan koreksi.
  - Reset verifikasi juga mengosongkan rating Wali (`parent_rating`, `parent_rating_comment`, `parent_rated_at`, `parent_rating_updated_at`, dan `parent_rating_edit_count = 0`).

### Rating Sesi oleh Wali

- Rating bersifat opsional: Wali dapat memverifikasi sesi tanpa memberi rating.
- Rating berupa bintang 1–5 dan pesan opsional maksimal 500 karakter; pesan hanya boleh dikirim bersama rating.
- Rating dapat diisi saat verifikasi (`POST /sessions/:id/verify`) atau setelah verifikasi melalui `PATCH /sessions/:id/rating` dalam **7 hari sejak `parent_verified_at`**.
- Rating dapat diubah **maksimal 1 kali** dalam **7 hari sejak `parent_rated_at`** (rating pertama dibuat).
- Jika rating diubah, `parent_rating_updated_at` diisi dan `parent_rating_edit_count` menjadi 1; upaya edit berikutnya atau di luar jendela waktu ditolak `409`.
- Rating terlihat oleh `ADMIN`, `TUTOR` pemilik assignment, dan `PARENT` pemilik siswa pada detail sesi.
- Rating mengikuti sesi; reset verifikasi oleh Admin mengosongkan rating.

### Foto Dokumentasi dan Storage

- Foto disimpan di object storage melalui abstraksi `StorageService` dengan dua driver:
  - `STORAGE_DRIVER=local`: file disimpan di `STORAGE_DIR` (default `./storage`).
  - `STORAGE_DRIVER=s3`: file disimpan di bucket S3 atau S3-compatible (MinIO/R2) memakai `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_FORCE_PATH_STYLE`.
- Database hanya menyimpan `photo_key`, `photo_mime_type`, `photo_size_bytes`; tidak menyimpan file atau base64.
- Foto tidak disajikan sebagai URL publik. Akses hanya melalui `GET /sessions/:id/photo` dengan autentikasi dan pengecekan kepemilikan yang sama dengan detail sesi; response berupa stream dengan `Content-Type` sesuai dan `Cache-Control: private`.

### Tagihan dan Honor

- Tagihan Wali Murid per sesi = `price_per_session` snapshot.
- Honor tutor per sesi = `tutor_fee` snapshot.
- Fee lembaga per sesi = `price_per_session - tutor_fee`.
- Hanya sesi `COMPLETED` yang masuk laporan tagihan dan honor.
- Laporan dikelompokkan berdasarkan rentang `session_date`.

### Hak Akses

- `ADMIN`: melihat seluruh jadwal rutin dan catatan sesi, mencatat absensi untuk semua slot, mengoreksi kehadiran, melihat seluruh laporan dan foto.
- `TUTOR`: hanya jadwal rutin dan catatan sesi dari `student_assignments` miliknya; dapat mencatat absensi untuk slot miliknya, memverifikasi sesi sebagai Tutor, melihat foto sesi miliknya.
- `PARENT`: hanya dapat melihat catatan sesi, foto, dan tagihan anaknya sendiri (read-only), serta memverifikasi sesi sebagai Wali Murid.
- Akses data milik pihak lain → `403`/`404` (konsisten dengan modul lain).

## 4. Endpoint

### Jadwal rutin

#### `GET /assignments/:assignmentId/schedule`

- Akses: `ADMIN`, `TUTOR` (hanya jika assignment miliknya).
- Perilaku: membaca jadwal rutin aktif milik assignment. Tidak membuat/menghapus sesi apa pun. Setiap slot menyertakan adjustment `ACTIVE` (upcoming/berjalan) dan status efektif slot.
- Response `200`: `LessonSchedule` (memuat `isActive` dan `slots` dengan `dayOfWeek`, `startTime`, `endTime`, `subjects`, `adjustments`, `effectiveState`) atau `null` bila belum ada jadwal.
- Error: `403`, `404`.

Tidak ada endpoint untuk membuat/mengganti/menghapus jadwal rutin secara manual; satu-satunya jalur pembentukan jadwal rutin adalah `POST /offers/:id/accept` pada modul Pencocokan & Tawaran.

#### `GET /schedules`

- Akses: `ADMIN` (semua), `TUTOR` (assignment miliknya), `PARENT` (siswa miliknya).
- Perilaku: membaca seluruh slot jadwal rutin aktif mingguan, tanpa membuat/mengubah sesi. Slot menyertakan adjustment `ACTIVE` dan status efektif pada tanggal hari ini; slot dengan adjustment `TERMINATION` yang sudah berlaku tidak ditampilkan sebagai aktif efektif.
- Query: `page`, `limit`, `search`, `dayOfWeek`, `studentId`, `tutorId`.
- Response `200`: envelope paginasi berisi item slot (`id`, `scheduleId`, `assignmentId`, `registrationId`, `registrationSlotId`, `dayOfWeek`, `startTime`, `endTime`, `subjects`, `student`, `tutor`, `isActive`, `adjustments`, `effectiveState`).

### Catatan sesi, absensi, verifikasi, dan laporan

#### `POST /schedule-slots/:scheduleSlotId/attendance`

- Akses: `ADMIN`, `TUTOR` pemilik assignment slot.
- Body: `multipart/form-data` dengan `sessionDate` (`YYYY-MM-DD`), `status` (`PRESENT | ABSENT | CANCELLED`), `material` (wajib untuk `PRESENT`), `photo` (wajib 1 file untuk `PRESENT`, maks 5 MB, JPEG/PNG/WebP).
- Perilaku: membuat record `lesson_sessions` untuk slot rutin pada tanggal tersebut beserta snapshot mapel, snapshot jam efektif, dan snapshot jenjang siswa (`student_level_id` diambil dari `student -> grade -> level` saat absensi dicatat); untuk `PRESENT` menyimpan materi + foto, memberi status `PENDING_VERIFICATION`, dan mengisi verifikasi Tutor bila pelaku Tutor.
- Response `201`: `LessonSession`.
- Error: `400`, `403`, `404`, `409` (slot nonaktif, tanggal terblokir cuti/berhenti, hari tidak sesuai jadwal efektif, duplikat slot+tanggal, tanggal tidak valid, atau data bentrok).

#### `GET /sessions`

- Akses: `ADMIN`, `TUTOR`, `PARENT` (dibatasi kepemilikan).
- Query: paginasi standar + `assignmentId`, `status`, `dateFrom`, `dateTo`, `studentId`.
- `TUTOR` terfilter assignment miliknya; `PARENT` terfilter siswa miliknya.
- Urutan default: `session_date desc`, `start_time desc`.
- Response `200`: daftar ringkas catatan sesi + paginasi standar.

#### `GET /sessions/:id`

- Akses: `ADMIN`, tutor pemilik assignment, `PARENT` pemilik siswa.
- Response `200`: `LessonSession` lengkap dengan `institutionFee` (null untuk non-`COMPLETED`), materi, status foto (`hasPhoto`), dan status verifikasi kedua pihak.
- Error: `400`, `403`/`404`.

#### `GET /sessions/:id/photo`

- Akses: sama dengan `GET /sessions/:id`.
- Perilaku: mengalirkan file foto dokumentasi dari storage (lokal atau S3).
- Response `200`: stream biner dengan `Content-Type` foto dan `Cache-Control: private, max-age=300`.
- Error: `403`, `404` (sesi atau foto tidak ditemukan).

#### `POST /sessions/:id/verify`

- Akses: `TUTOR` pemilik assignment, `PARENT` pemilik siswa.
- Body (opsional): `{ "rating"?: 1..5, "comment"?: string (maks 500) }`. Komentar tanpa rating ditolak `400`.
- Perilaku: mencatat verifikasi pihak sesuai role; jika Wali mengirim rating, rating dan komentar disimpan bersamaan (`parent_rated_at` diisi, `parent_rating_edit_count = 0`); jika kedua verifikasi sudah lengkap, mengubah status menjadi `COMPLETED` dan menyimpan snapshot tarif sesuai `session_date`.
- Response `200`: `LessonSession`.
- Error: `400` (rating/pesan tidak valid), `403`, `404`, `409` (sesi bukan `PENDING_VERIFICATION` atau tarif tidak ditemukan).

#### `PATCH /sessions/:id/rating`

- Akses: `PARENT` pemilik siswa.
- Body: `{ "rating": 1..5, "comment"?: string (maks 500) }`.
- Perilaku: mengisi rating pertama (dalam 7 hari sejak verifikasi Wali) atau mengubah rating yang sudah ada (maksimal 1 kali, dalam 7 hari sejak `parent_rated_at`).
- Response `200`: `LessonSession`.
- Error: `400`, `403`, `404`, `409` (sesi belum diverifikasi, jendela waktu lewat, atau kuota edit habis).

#### `PATCH /sessions/:id/attendance`

- Akses: `ADMIN` saja.
- Body: `{ "status": "PENDING_VERIFICATION | COMPLETED | ABSENT | CANCELLED" }`.
- Perilaku: koreksi absensi sesuai aturan transisi Admin di bagian 3.
- Response `200`: `LessonSession`.
- Error: `400`, `403`, `404`, `409` (butuh verifikasi kedua pihak, materi/foto tidak ada, atau tarif tidak ditemukan).

#### `GET /reports/student-billing`

- Akses: `ADMIN`.
- Query: `from` (wajib), `to` (wajib, `>= from`), opsional `parentId`, `studentId`; `page`, `limit`.
- Perilaku: agregasi sesi `COMPLETED` dengan `session_date` antara `from` dan `to` (inklusif), dikelompokkan per siswa.
- Response `200`: `{ from, to, data: [{ studentId, studentName, parentId, parentName, sessionCount, totalAmount, totalInstitutionFee }], total, page, limit, totalPages }`.

#### `GET /reports/tutor-honor`

- Akses: `ADMIN`, `TUTOR` (hanya miliknya).
- Query: `from`, `to`, opsional `tutorId` (hanya Admin), `page`, `limit`.
- Perilaku: agregasi sesi `COMPLETED` dikelompokkan per tutor.
- Response `200`: `{ from, to, data: [{ tutorId, tutorName, sessionCount, totalTutorFee }], total, page, limit, totalPages }`.

#### `GET /reports/my-billing`

- Akses: `PARENT`.
- Query: `from`, `to`, opsional `studentId` (harus anak sendiri); `page`, `limit`.
- Perilaku: agregasi sesi `COMPLETED` untuk siswa milik Wali Murid yang login, dikelompokkan per siswa.
- Response `200`: bentuk sama dengan `GET /reports/student-billing` tanpa `totalInstitutionFee`.

## 5. Bentuk Response

### Jadwal rutin

```ts
LessonSchedule {
  id: string;
  assignmentId: string;
  isActive: boolean;
  slots: Array<{
    id: string;
    registrationSlotId: string;
    dayOfWeek: number;
    startTime: string;
    endTime: string;
    subjects: Array<{ id: string; name: string }>;
    adjustments: ScheduleSlotAdjustment[]; // lihat SPEC 09
    effectiveState:
      | 'ACTIVE'
      | 'CHANGED'
      | 'ON_LEAVE'
      | 'STOPPED'
      | 'UPCOMING_CHANGE'
      | 'UPCOMING_LEAVE'
      | 'UPCOMING_TERMINATION';
  }>;
  createdAt: string;
  updatedAt: string;
}
```

### Catatan sesi

```ts
LessonSession {
  id: string;
  assignmentId: string;
  scheduleSlotId: string | null;
  scheduleAdjustmentId: string | null;
  studentId: string;
  studentName: string;
  tutorId: string;
  tutorName: string;
  sessionDate: string;
  startTime: string;
  endTime: string | null;
  status:
    | 'SCHEDULED'
    | 'PENDING_VERIFICATION'
    | 'COMPLETED'
    | 'ABSENT'
    | 'CANCELLED';
  material: string | null;
  hasPhoto: boolean;
  subjects: Array<{ id: string; name: string }>;
  recordedBy: string | null;
  recordedAt: string | null;
  tutorVerifiedBy: string | null;
  tutorVerifiedAt: string | null;
  parentVerifiedBy: string | null;
  parentVerifiedAt: string | null;
  parentRating: number | null;
  parentRatingComment: string | null;
  parentRatedAt: string | null;
  parentRatingUpdatedAt: string | null;
  parentRatingEditCount: number;
  tariffId: string | null;
  pricePerSession: number | null;
  tutorFee: number | null;
  institutionFee: number | null;
  sessionDurationMinutes: number | null;
  createdAt: string;
  updatedAt: string;
}
```

## 6. Dampak dari Modul Lain

- Slot jadwal rutin berasal dari `registration_schedule_slots` dan `registration_schedule_slot_subjects` (modul Pendaftaran Siswa).
- Penerimaan tawaran per slot pada modul Pencocokan & Tawaran membuat/menambah `lesson_schedules` dan `lesson_schedule_slots`; tidak membuat `lesson_sessions`.
- Tarif master dari `education_level_tariffs`: `session_duration_minutes` jenjang dipakai menghitung `end_time` slot pendaftaran; snapshot tarif berdasarkan `session_date` dan `lesson_sessions.student_level_id` dipakai saat sesi menjadi `COMPLETED`.
- Perubahan jenjang siswa (SPEC 12) menghentikan seluruh jadwal rutin aktif siswa melalui adjustment `TERMINATION` otomatis; sesi yang sudah tercatat tetap memakai snapshot jenjangnya masing-masing.
- Satu pendaftaran dapat memiliki beberapa assignment tutor; setiap assignment memiliki jadwal rutin sendiri dan dapat memiliki beberapa slot mingguan.
- Mapel catatan sesi berasal dari snapshot mapel slot jadwal rutin, bukan dari daftar mapel terpisah di pendaftaran.
- Foto dokumentasi memakai infrastruktur storage (`STORAGE_DRIVER=local|s3`); modul sesi bergantung pada `StorageModule`.
- Modul Permohonan (SPEC 09) menulis `schedule_slot_adjustments`, `lesson_requests`, dan `activity_logs`; modul sesi membaca adjustment untuk resolusi jadwal efektif dan mengisi `lesson_sessions.schedule_adjustment_id`.
- Persetujuan `TERMINATION` oleh Tutor dapat menandai accepted offer `superseded` (SPEC 06/09); slot lama tetap ada tetapi terblokir oleh adjustment `TERMINATION`.
- Perubahan jenjang siswa oleh Admin (SPEC 12) membuat adjustment `TERMINATION` `source = STUDENT_LEVEL_CHANGE` dan menandai accepted offer `superseded`; tawaran `PENDING` terkait dibatalkan (`CANCELLED`).

## 7. Test yang Disyaratkan

- Accept tawaran slot pertama membuat assignment, `lesson_schedules`, satu `lesson_schedule_slots` snapshot, dan mapel slot; tidak membuat `lesson_sessions`.
- Accept tawaran slot kedua untuk tutor yang sama memakai assignment dan `lesson_schedules` yang sama serta menambah satu slot rutin.
- Accept tawaran untuk tutor berbeda membuat assignment dan jadwal rutin terpisah.
- Slot rutin memiliki hari, jam mulai, jam selesai, mapel snapshot; tidak ada kolom/tanggal occurrence yang dibuat.
- Penolakan tawaran tidak mengubah assignment/jadwal rutin dan slot dapat diplot ulang.
- `GET /assignments/:assignmentId/schedule` hanya membaca jadwal rutin; akses tutor dibatasi pada assignment miliknya.
- Absensi dari slot membuat sesi `PENDING_VERIFICATION` dengan snapshot mapel, materi, foto, dan verifikasi Tutor bila pelaku Tutor; submit oleh Admin tidak otomatis memverifikasi Tutor.
- Absensi `PRESENT` oleh Tutor mengirim email verifikasi ke Wali Murid berisi data sesi dan link detail; absensi `ABSENT`/`CANCELLED` dan submit oleh Admin tidak mengirim email; Wali tanpa email dilewati.
- Absensi `PRESENT` tanpa materi, tanpa foto, tipe foto tidak diizinkan, atau ukuran berlebih ditolak (`400`).
- Absensi slot nonaktif, duplikat slot+tanggal, tanggal masa depan (`PRESENT`/`ABSENT`), atau tanggal yang tidak sesuai hari slot ditolak (`400`/`409`).
- Absensi `ABSENT`/`CANCELLED` disimpan tanpa materi/foto/snapshot tarif dan tidak memerlukan verifikasi; `student_level_id` tetap diisi dari jenjang siswa saat absensi dicatat.
- Verifikasi Tutor dan Wali (dalam urutan apa pun) mengubah sesi menjadi `COMPLETED` dengan snapshot tarif sesuai `session_date` dan `student_level_id` sesi; jika tarif tidak ditemukan → `409`.
- Sesi `PENDING_VERIFICATION` yang dibuat sebelum perubahan jenjang siswa tetap diverifikasi memakai snapshot jenjang lama (`student_level_id`); sesi `COMPLETED` sebelum perubahan tidak berubah.
- Snapshot jenjang sesi tidak berubah saat jenjang siswa diubah melalui SPEC 12.
- Verifikasi hanya untuk pemilik sesi; bukan pemilik → `403`; sesi non-pending → `409`.
- Mengubah `COMPLETED` menjadi `ABSENT`/`CANCELLED` (koreksi Admin) menghapus snapshot dan verifikasi serta mengeluarkan sesi dari laporan.
- Admin tidak dapat menetapkan `COMPLETED` sebelum kedua pihak memverifikasi.
- Foto hanya dapat diakses pemilik sesi/Admin melalui endpoint terautentikasi; driver local dan S3 sama-sama menyimpan `photo_key` dan menyajikan stream.
- Laporan hanya menghitung sesi `COMPLETED` dan rentang tanggal inklusif; akses tutor/wali dibatasi data miliknya.
- Absensi pada tanggal cuti/berhenti aktif ditolak `409`; absensi pada perubahan jadwal sementara memakai hari/jam baru di dalam rentang dan kembali ke pola asal setelah rentang; absensi pada perubahan permanen memakai pola baru seterusnya.
- Absensi yang memakai adjustment mengisi `schedule_adjustment_id`; sesi pola asal mengisi null.
- Listing jadwal menampilkan adjustment aktif dan status efektif sesuai tanggal; slot terterminasi tidak tampil sebagai aktif efektif.
- Sesi sebelum tanggal efektif berhenti tetap sah dan dapat diverifikasi/ditagihkan; sesi sejak tanggal efektif tidak dapat dibuat.
