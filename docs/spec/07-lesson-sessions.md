# 07 — Sesi Les, Absensi, Tagihan & Honor

**Status:** Planned
**Fase:** 5
**Rujukan PRD:** Bagian 9

## 1. Ruang Lingkup

Kontrak ini dipisahkan menjadi dua bagian:

1. **Jadwal rutin (bagian yang sekarang menjadi kontrak implementasi)**
   - Jadwal rutin mingguan berasal dari slot jadwal pendaftaran yang ditawarkan Admin dan diterima Tutor.
   - Jadwal rutin berupa pola mingguan berulang: hari, jam mulai, jam selesai, dan mapel. Tidak ada tanggal mulai, tanggal selesai, maupun tanggal occurrence.
   - Jadwal rutin tidak membuat catatan sesi (`lesson_sessions`) secara otomatis; tidak ada rolling generation.
2. **Catatan sesi, absensi, tagihan & honor (tahap berikutnya; belum diimplementasikan pada perubahan ini)**
   - Record sesi les baru dibuat saat Tutor atau Admin mengisi absensi untuk kejadian les pada tanggal tertentu.
   - Penentuan tarif dan honor berdasarkan tanggal sesi.
   - Tagihan Wali Murid dan honor Tutor dihitung hanya dari sesi `COMPLETED`; `ABSENT`/`CANCELLED` tidak ditagihkan dan tidak menghasilkan honor.
   - Pembayaran aktual belum termasuk ruang lingkup.

## 2. Data Model

### Enum

- `lesson_session_status`: `SCHEDULED`, `COMPLETED`, `ABSENT`, `CANCELLED`
  - `COMPLETED`/`ABSENT`/`CANCELLED` dipakai untuk catatan sesi hasil absensi.
  - `SCHEDULED` dipertahankan untuk kompatibilitas; tidak dibuat otomatis oleh jadwal rutin.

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

### Tabel `lesson_sessions` (tahap absensi berikutnya)

Catatan kejadian sesi les nyata; dibuat saat absensi diisi, bukan dari generate jadwal rutin.

| Kolom | Tipe | Aturan |
| --- | --- | --- |
| `id` | uuid | PK, default random |
| `assignment_id` | uuid | Not null, FK `student_assignments.id`, restrict |
| `schedule_slot_id` | uuid | Nullable, FK `lesson_schedule_slots.id`, set null; asal slot jadwal rutin |
| `session_date` | date | Not null; tanggal nyata sesi les |
| `start_time` | time | Not null; snapshot dari slot jadwal rutin |
| `status` | `lesson_session_status` | Not null |
| `recorded_by` | uuid | Nullable, FK `users.id`, set null |
| `recorded_at` | timestamptz | Nullable |
| `tariff_id` | uuid | Nullable, FK `education_level_tariffs.id`, restrict |
| `price_per_session` | integer | Nullable; snapshot tarif wali murid |
| `tutor_fee` | integer | Nullable; snapshot honor tutor |
| `session_duration_minutes` | integer | Nullable; snapshot durasi |
| `created_at` | timestamptz | Not null, default now |
| `updated_at` | timestamptz | Not null, default now |

Constraint:
- Unique `(assignment_id, session_date, start_time)`.
- Partial unique `(schedule_slot_id, session_date)` saat `schedule_slot_id` tidak null; mencegah lebih dari satu record sesi untuk slot rutin yang sama pada tanggal yang sama.
- Check konsistensi status dan snapshot:
  - Jika `status = 'COMPLETED'`: `tariff_id`, `price_per_session`, `tutor_fee`, `session_duration_minutes` wajib `NOT NULL`, `price_per_session > 0`, `tutor_fee >= 0`, `tutor_fee <= price_per_session`, `session_duration_minutes > 0`.
  - Jika `status <> 'COMPLETED'`: keempat kolom snapshot wajib `NULL`.

Index:
- `lesson_sessions_assignment_id_idx(assignment_id)`
- `lesson_sessions_schedule_slot_id_idx(schedule_slot_id)`
- `lesson_sessions_session_date_idx(session_date)`
- `lesson_sessions_status_idx(status)`

Tidak ada kolom `occurrence_date` dan tidak ada partial unique occurrence rolling; penanda slot asal cukup `schedule_slot_id` + `session_date`.

### Tabel `lesson_session_subjects` (tahap absensi berikutnya)

| Kolom | Tipe | Aturan |
| --- | --- | --- |
| `lesson_session_id` | uuid | Not null, FK `lesson_sessions.id`, cascade delete |
| `subject_id` | uuid | Not null, FK `subjects.id`, restrict |

Primary key: `(lesson_session_id, subject_id)`.
Index: `lesson_session_subjects_subject_id_idx(subject_id)`.

Validasi: mapel catatan sesi disalin dari snapshot mapel `lesson_schedule_slot_subjects` slot rutin; minimal satu mapel per catatan sesi.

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
- Perubahan/penghentian jadwal rutin dan plotting ulang slot setelah aktif belum termasuk ruang lingkup tahap ini.

### Pencatatan Sesi dan Absensi (tahap berikutnya)

- Record sesi les tidak dibuat otomatis dari jadwal rutin. Record sesi baru dibuat ketika Tutor atau Admin mencatat absensi untuk suatu kejadian les pada tanggal nyata.
- Saat absensi dicatat untuk sebuah `lesson_schedule_slots` pada `session_date`:
  - sistem membuat `lesson_sessions` dengan `assignment_id` milik slot, `schedule_slot_id`, `session_date`, `start_time` snapshot slot, status kehadiran yang dipilih, dan menyalin mapel slot ke `lesson_session_subjects`;
  - tidak boleh membuat record kedua untuk `(schedule_slot_id, session_date)` yang sama (`409`);
  - `session_date` tidak boleh di masa depan untuk status `COMPLETED`/`ABSENT` (`409`); `CANCELLED` boleh untuk tanggal mendatang bila diperlukan.
- Status sesi dan efeknya:

| Status | Tagihan Wali Murid | Honor Tutor | Snapshot harga/fee |
| --- | --- | --- | --- |
| `SCHEDULED` | Tidak | Tidak | Tidak ada |
| `COMPLETED` | Ya | Ya | Diisi |
| `ABSENT` | Tidak | Tidak | Tidak ada |
| `CANCELLED` | Tidak | Tidak | Tidak ada |

- Saat status menjadi `COMPLETED`:
  1. Tentukan jenjang siswa dari `assignment -> registration -> student -> grade -> level`.
  2. Cari tarif yang berlaku pada `session_date` di `education_level_tariffs`: `effective_from <= session_date`, urut `effective_from desc`, ambil satu.
  3. Jika tarif tidak ditemukan → `409`; sesi tidak boleh disimpan sebagai `COMPLETED`.
  4. Simpan snapshot: `tariff_id`, `price_per_session`, `tutor_fee`, `session_duration_minutes`; isi `recorded_by = current user`, `recorded_at = now`.
- Saat status menjadi `ABSENT` atau `CANCELLED`: kosongkan seluruh kolom snapshot; isi `recorded_by` dan `recorded_at`.
- Pencatatan yang menyusul tetap menentukan tarif berdasarkan `session_date`, bukan `recorded_at`.
- Mengubah `COMPLETED` menjadi non-`COMPLETED` menghapus snapshot sehingga sesi tidak lagi dihitung.
- Menetapkan status yang sama tidak mengubah snapshot maupun waktu pencatatan.
- Sesi terminal hanya dapat dikoreksi Admin.
- Perubahan tarif master setelah sesi `COMPLETED` tidak mengubah snapshot sesi tersebut.

### Tagihan dan Honor

- Tagihan Wali Murid per sesi = `price_per_session` snapshot.
- Honor tutor per sesi = `tutor_fee` snapshot.
- Fee lembaga per sesi = `price_per_session - tutor_fee`.
- Hanya sesi `COMPLETED` yang masuk laporan tagihan dan honor.
- Laporan dikelompokkan berdasarkan rentang `session_date`.

### Hak Akses

- `ADMIN`: melihat seluruh jadwal rutin dan catatan sesi, mencatat/mengoreksi kehadiran, melihat seluruh laporan.
- `TUTOR`: hanya jadwal rutin dan catatan sesi dari `student_assignments` miliknya; dapat mencatat kehadiran untuk slot miliknya.
- `PARENT`: hanya dapat melihat catatan sesi dan tagihan anaknya sendiri (read-only).
- Akses data milik pihak lain → `403`/`404` (konsisten dengan modul lain).

## 4. Endpoint

### Kontrak tahap sekarang: jadwal rutin

#### `GET /assignments/:assignmentId/schedule`

- Akses: `ADMIN`, `TUTOR` (hanya jika assignment miliknya).
- Perilaku: membaca jadwal rutin aktif milik assignment. Tidak membuat/menghapus sesi apa pun.
- Response `200`: `LessonSchedule` (memuat `isActive` dan `slots` dengan `dayOfWeek`, `startTime`, `endTime`, `subjects`) atau `null` bila belum ada jadwal.
- Error: `403`, `404`.

Tidak ada endpoint untuk membuat/mengganti/menghapus jadwal rutin secara manual; satu-satunya jalur pembentukan jadwal rutin adalah `POST /offers/:id/accept` pada modul Pencocokan & Tawaran.

#### `GET /schedules`

- Akses: `ADMIN` (semua), `TUTOR` (assignment miliknya), `PARENT` (siswa miliknya).
- Perilaku: membaca seluruh slot jadwal rutin aktif mingguan, tanpa membuat/mengubah sesi.
- Query: `page`, `limit`, `search`, `dayOfWeek`, `studentId`, `tutorId`.
- Response `200`: envelope paginasi berisi item slot (`id`, `scheduleId`, `assignmentId`, `registrationId`, `registrationSlotId`, `dayOfWeek`, `startTime`, `endTime`, `subjects`, `student`, `tutor`, `isActive`).

### Tahap berikutnya: catatan sesi, absensi, dan laporan (belum diimplementasikan)

#### `POST /schedule-slots/:scheduleSlotId/attendance`

- Akses: `ADMIN`, `TUTOR` pemilik assignment slot.
- Body: `{ "sessionDate": "YYYY-MM-DD", "status": "COMPLETED | ABSENT | CANCELLED" }`.
- Perilaku: membuat record `lesson_sessions` untuk slot rutin pada tanggal tersebut beserta snapshot mapel dan snapshot tarif (jika `COMPLETED`) sesuai aturan bagian 3; mengisi `recorded_by`/`recorded_at`.
- Response `201`: `LessonSession`.
- Error: `400`, `403`, `404`, `409` slot sudah tercatat pada tanggal itu, tarif tidak ditemukan, atau tanggal tidak valid.

#### `GET /sessions`

- Akses: `ADMIN`, `TUTOR`, `PARENT` (dibatasi kepemilikan).
- Query: paginasi standar + `assignmentId`, `status`, `dateFrom`, `dateTo`, `studentId`.
- `TUTOR` terfilter assignment miliknya; `PARENT` terfilter siswa miliknya.
- Urutan default: `session_date desc`, `start_time desc`.
- Response `200`: daftar ringkas catatan sesi + paginasi standar.

#### `GET /sessions/:id`

- Akses: `ADMIN`, tutor pemilik assignment, `PARENT` pemilik siswa.
- Response `200`: `LessonSession` lengkap dengan `institutionFee` (null untuk non-`COMPLETED`).
- Error: `400`, `403`/`404`.

#### `PATCH /sessions/:id/attendance`

- Akses: `ADMIN`; `TUTOR` pemilik assignment untuk koreksi sesuai aturan transisi.
- Body: `{ "status": "COMPLETED | ABSENT | CANCELLED" }`.
- Perilaku: sesuai aturan transisi dan snapshot di bagian 3.
- Response `200`: `LessonSession`.
- Error: `400`; `403`; `404`; `409` tarif tidak ditemukan atau status terminal diubah oleh tutor.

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
  }>;
  createdAt: string;
  updatedAt: string;
}
```

### Catatan sesi (tahap berikutnya)

```ts
LessonSession {
  id: string;
  assignmentId: string;
  scheduleSlotId: string | null;
  studentId: string;
  studentName: string;
  tutorId: string;
  tutorName: string;
  sessionDate: string;
  startTime: string;
  status: 'SCHEDULED' | 'COMPLETED' | 'ABSENT' | 'CANCELLED';
  subjects: Array<{ id: string; name: string }>;
  recordedBy: string | null;
  recordedAt: string | null;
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
- Tarif master dari `education_level_tariffs`: `session_duration_minutes` jenjang dipakai menghitung `end_time` slot pendaftaran; snapshot tarif berdasarkan `session_date` dipakai saat absensi `COMPLETED`.
- Satu pendaftaran dapat memiliki beberapa assignment tutor; setiap assignment memiliki jadwal rutin sendiri dan dapat memiliki beberapa slot mingguan.
- Mapel catatan sesi berasal dari snapshot mapel slot jadwal rutin, bukan dari daftar mapel terpisah di pendaftaran.

## 7. Test yang Disyaratkan

Kontrak tahap sekarang:

- Accept tawaran slot pertama membuat assignment, `lesson_schedules`, satu `lesson_schedule_slots` snapshot, dan mapel slot; tidak membuat `lesson_sessions`.
- Accept tawaran slot kedua untuk tutor yang sama memakai assignment dan `lesson_schedules` yang sama serta menambah satu slot rutin.
- Accept tawaran slot untuk tutor berbeda membuat assignment dan jadwal rutin terpisah.
- Slot rutin memiliki hari, jam mulai, jam selesai, mapel snapshot; tidak ada kolom/tanggal occurrence yang dibuat.
- Penolakan tawaran tidak mengubah assignment/jadwal rutin dan slot dapat diplot ulang.
- `GET /assignments/:assignmentId/schedule` hanya membaca jadwal rutin; akses tutor dibatasi pada assignment miliknya.

Tahap absensi berikutnya:

- Record sesi baru dibuat saat absensi; tidak ada record sesi sebelum absensi diisi.
- Sesi `COMPLETED` menyimpan snapshot tarif sesuai `session_date`; pencatatan menyusul tetap memakai tarif pada `session_date`.
- `ABSENT`/`CANCELLED` tidak memiliki snapshot dan tidak muncul di laporan.
- Mengubah `COMPLETED` menjadi `ABSENT` menghapus snapshot dan mengeluarkan sesi dari laporan.
- Laporan hanya menghitung sesi `COMPLETED` dan rentang tanggal inklusif; akses tutor/wali dibatasi data miliknya.
- Sesi tanpa tarif berlaku gagal disimpan sebagai `COMPLETED` (`409`).
- Catatan sesi pada slot dan tanggal yang sama ditolak (`409`).
