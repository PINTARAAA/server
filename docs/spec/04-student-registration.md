# 04 — Pendaftaran Siswa

**Status:** Implemented
**Revisi SPEC 12:** Sudah diimplementasikan (data siswa mandiri, mode Anak Terdaftar/Anak Baru, `student_id` non-unik, PATCH hanya jadwal, resubmit tervalidasi).
**Fase:** 2
**Rujukan PRD:** Bagian 5

## 1. Ruang Lingkup

- Wali Murid mendaftarkan anak melalui formulir pendaftaran dengan mode **Anak Terdaftar** (memilih siswa yang sudah ada) atau **Anak Baru** (membuat profil siswa + pendaftaran dalam satu transaksi).
- Admin dapat membuatkan pendaftaran langsung (langsung `VERIFIED`).
- Verifikasi dan penolakan pendaftaran oleh Admin; perbaikan dan pengajuan ulang pendaftaran yang ditolak.
- Profil siswa dikelola mandiri melalui modul Data Siswa (SPEC 12): Wali Murid mengelola profil anaknya, Admin mengelola seluruh siswa.
- Akses data dibatasi: Wali Murid hanya melihat siswa miliknya.

### Keputusan terkait pendaftaran

- Wali Murid menentukan **jadwal les rutin mingguan** langsung pada formulir pendaftaran. Setiap slot jadwal berisi **hari**, **jam mulai**, dan **daftar mata pelajaran** yang ditempuh pada slot tersebut.
- Satu slot jadwal dapat memuat lebih dari satu mata pelajaran. Mata pelajaran disimpan **per slot**, bukan sebagai daftar terpisah di level pendaftaran.
- Jam selesai setiap slot (`endTime`) **tidak diisi Wali Murid**; backend menghitungnya dari `startTime + sessionDurationMinutes` tarif jenjang siswa yang berlaku saat pendaftaran dibuat/diubah. Wali Murid hanya mengirim `startTime`.
- `sessionsPerWeek` adalah **jumlah slot jadwal rutin mingguan** (1–7) dan diturunkan dari jumlah slot; bukan input terpisah. Jika `scheduleSlots` berisi N slot, `sessionsPerWeek = N`.
- Slot jadwal siswa tidak boleh saling bentrok waktu pada hari yang sama. Rentang waktu slot adalah `[startTime, endTime)`.
- Slot jadwal yang tersimpan disalin menjadi jadwal rutin ketika tutor menerima tawaran untuk slot tersebut (lihat modul Pencocokan & Tawaran dan Sesi Les).
- Kenaikan kelas atau pergantian semester dalam jenjang yang sama **tidak memerlukan daftar ulang atau pendaftaran baru** dan tidak menghentikan jadwal aktif. Perubahan data siswa termasuk `gradeId` dilakukan melalui `PATCH /students/:id` (SPEC 12); status pendaftaran tetap `VERIFIED`.
- Perubahan jenjang (jenjang berbeda, misalnya SD → SMP): Wali Murid hanya boleh selama siswa belum memiliki pendaftaran `VERIFIED`; setelah ada les aktif hanya Admin yang dapat melakukannya, dengan validasi slot, peringatan dampak, dan penghentian otomatis seluruh jadwal rutin aktif siswa (SPEC 12).
- Setelah `VERIFIED`, Wali Murid tidak dapat mengubah jadwal pendaftaran. Perubahan jadwal rutin aktif melalui mekanisme permohonan. Profil siswa non-jenjang tetap dapat diubah Wali Murid melalui menu Anak Saya (SPEC 12).
- Jadwal rutin tidak memiliki tanggal mulai atau tanggal selesai; tanggal les nyata baru muncul saat absensi dicatat pada modul Sesi Les.

### Di luar ruang lingkup saat ini

- CRUD profil siswa mandiri dan aturan perubahan jenjang siswa (diatur di SPEC 12).
- Profil tutor (riwayat pendidikan, prestasi, pengalaman), matching/plotting dan tawaran tutor per slot, penghentian dan pembuatan ulang penugasan, pencatatan sesi les, serta validasi bentrok jadwal aktif antar-tutor.

## 2. Data Model

### Enum

- `student_gender`: `MALE`, `FEMALE`
- `registration_status`: `PENDING`, `VERIFIED`, `REJECTED`

### Tabel `students`

| Kolom | Tipe | Aturan |
| --- | --- | --- |
| `id` | uuid | PK, default random |
| `parent_id` | uuid | Not null, FK `users.id`, restrict; wajib user role `PARENT` |
| `name` | varchar(120) | Not null |
| `gender` | `student_gender` | Not null |
| `birth_date` | date | Not null |
| `school_name` | varchar(160) | Not null |
| `grade_id` | uuid | Not null, FK `grades.id`, restrict; menentukan jenjang siswa |
| `address` | text | Not null |
| `latitude` | numeric(9,6) | Not null, check -90..90 |
| `longitude` | numeric(9,6) | Not null, check -180..180 |
| `identity_notes` | text | Nullable; data identitas tambahan yang relevan |
| `created_at` | timestamptz | Not null, default now |
| `updated_at` | timestamptz | Not null, default now |

Index: `students_parent_id_idx(parent_id)`, `students_grade_id_idx(grade_id)`.

Aturan: satu siswa terhubung ke satu akun Wali Murid; satu Wali Murid dapat memiliki banyak siswa. CRUD profil siswa diatur di SPEC 12.

### Tabel `student_registrations`

| Kolom | Tipe | Aturan |
| --- | --- | --- |
| `id` | uuid | PK, default random |
| `student_id` | uuid | Not null, FK `students.id`, restrict; **tidak unique** (satu siswa dapat memiliki banyak pendaftaran) |
| `status` | `registration_status` | Not null, default `PENDING` |
| `sessions_per_week` | smallint | Not null, check 1–7; derived = jumlah `registration_schedule_slots`, disimpan agar list/detail konsisten |
| `rejection_reason` | text | Nullable; wajib diisi saat `REJECTED`, dihapus saat resubmit |
| `reviewed_by` | uuid | Nullable, FK `users.id`, set null |
| `reviewed_at` | timestamptz | Nullable |
| `submitted_at` | timestamptz | Not null, default now |
| `created_at` | timestamptz | Not null, default now |
| `updated_at` | timestamptz | Not null, default now |

Index: `student_registrations_status_idx(status)`, `student_registrations_student_id_idx(student_id)`.

Satu siswa dapat memiliki banyak baris pendaftaran sebagai riwayat. Pengajuan ulang (`resubmit`) tetap mengubah baris pendaftaran yang sama, bukan membuat baris baru.

### Tabel `registration_schedule_slots`

Jadwal les rutin mingguan yang diminta Wali Murid. Satu baris mewakili satu slot jadwal mingguan.

| Kolom | Tipe | Aturan |
| --- | --- | --- |
| `id` | uuid | PK, default random |
| `registration_id` | uuid | Not null, FK `student_registrations.id`, cascade delete |
| `day_of_week` | smallint | Not null, check 1–7 (1 = Senin, 7 = Minggu) |
| `start_time` | time | Not null |
| `end_time` | time | Not null, check `end_time > start_time`; dihitung backend = `start_time + durasi tarif jenjang` |
| `created_at` | timestamptz | Not null, default now |
| `updated_at` | timestamptz | Not null, default now |

Index:
- `registration_schedule_slots_registration_id_idx(registration_id)`
- `registration_schedule_slots_registration_day_idx(registration_id, day_of_week)`

Aturan: aplikasi menolak slot yang rentang waktunya overlap dengan slot lain pada pendaftaran dan hari yang sama. Tabel `registration_subjects` lama dihapus; mapel pendaftaran adalah gabungan mapel dari seluruh slot. `end_time` dihitung ulang saat jenjang siswa berubah melalui `PATCH /students/:id` (SPEC 12).

### Tabel `registration_schedule_slot_subjects`

| Kolom | Tipe | Aturan |
| --- | --- | --- |
| `slot_id` | uuid | Not null, FK `registration_schedule_slots.id`, cascade delete |
| `subject_id` | uuid | Not null, FK `subjects.id`, restrict |

Primary key: `(slot_id, subject_id)`.
Index: `registration_schedule_slot_subjects_subject_id_idx(subject_id)`.

## 3. Aturan Bisnis

### Pembuatan

- Endpoint create menerima **tepat salah satu**:
  - `studentId` — mode **Anak Terdaftar**;
  - `student` — mode **Anak Baru** (objek biodata siswa).
  - Keduanya dikirim atau keduanya kosong → `400`.
- Wali Murid (`PARENT`):
  - Membuat pendaftaran untuk dirinya sendiri; `parent_id` selalu diambil dari user yang login.
  - Mode `studentId`: siswa harus ada dan `students.parent_id = user.id`; siswa milik Wali Murid lain → `404`.
  - Mode `student`: profil siswa baru dibuat dengan `parent_id = user.id`.
- Admin (`ADMIN`):
  - Mode `student`: wajib menyertakan `parentId` user role `PARENT` yang aktif; `parentId` tidak ada → `404`, bukan `PARENT`/tidak aktif → `400`.
  - Mode `studentId`: boleh memilih siswa mana pun; bila `parentId` dikirim harus sama dengan `student.parent_id` (mismatch → `400`), bila tidak dikirim wali mengikuti data siswa.
- Mode **Anak Terdaftar**: tidak membuat baris `students` baru; validasi dan insert pendaftaran saja. Satu siswa boleh memiliki banyak pendaftaran; tidak ada penolakan duplikasi pendaftaran.
- Mode **Anak Baru**: dalam satu transaksi insert `students`, `student_registrations`, `registration_schedule_slots`, dan `registration_schedule_slot_subjects`.
- Status: pendaftaran oleh `PARENT` selalu `PENDING`; oleh `ADMIN` langsung `VERIFIED` (`reviewed_by = admin`, `reviewed_at = now`).
- Data validasi:
  - `gradeId` harus ada; jenjang diambil dari `grades.level_id` (pada mode existing diambil dari siswa terpilih).
  - `scheduleSlots`: minimal 1 dan maksimal 7 slot; `dayOfWeek` 1–7; `startTime` wajib berformat `HH:mm`.
  - Setiap slot memiliki `subjectIds`: minimal 1 UUID unik, mapel harus ada, aktif, dan berpasangan dengan jenjang siswa di `subject_levels`.
  - Tidak ada `endTime` di request. Backend me-resolve tarif jenjang yang berlaku pada tanggal berjalan (`effective_from <= CURRENT_DATE`, urut `effective_from desc`) untuk mengambil `sessionDurationMinutes`; `endTime = startTime + sessionDurationMinutes`. Tarif jenjang tidak ditemukan → gagal validasi. Slot yang melewati 24:00 atau overlap dengan slot lain pada hari yang sama → `400`.
  - `sessionsPerWeek` tidak dikirim di request; nilai disimpan = jumlah `scheduleSlots` (valid 1–7).
  - Koordinat lokasi wajib dalam batas valid.

### Status dan Transisi

| Dari | Aksi | Ke | Aktor |
| --- | --- | --- | --- |
| — | Buat oleh Admin | `VERIFIED` | `ADMIN` |
| — | Buat oleh Wali Murid | `PENDING` | `PARENT` |
| `REJECTED` | Ubah data lalu resubmit | `PENDING` | `PARENT` (pemilik) / `ADMIN` |
| `PENDING` | Verifikasi | `VERIFIED` | `ADMIN` |
| `PENDING` | Tolak dengan alasan | `REJECTED` | `ADMIN` |

Aturan transisi:

- `verify` dan `reject` hanya berlaku untuk status `PENDING`; selain itu → `409`.
- `reject` wajib menyertakan `reason`; `rejection_reason` disimpan, `reviewed_by` dan `reviewed_at` diisi.
- `resubmit` hanya berlaku untuk status `REJECTED`; status menjadi `PENDING`, `rejection_reason` menjadi `NULL`, `reviewed_by` dan `reviewed_at` menjadi `NULL`, `submitted_at` diperbarui. Saat resubmit, validasi ulang mapel–jenjang seluruh slot terhadap jenjang siswa saat ini, tarif aktif, `endTime`, overlap, dan batas 24:00; bila tidak valid → `400`/`409` dan status tetap `REJECTED`.
- `PATCH` oleh Wali Murid hanya diizinkan saat status `PENDING` atau `REJECTED`. `PATCH` oleh Admin diizinkan pada semua status.
- Setelah `VERIFIED`, Wali Murid tidak dapat mengubah jadwal pendaftaran; Admin masih dapat mengubah jadwal pendaftaran.
- `PATCH /registrations/:id` hanya menerima `scheduleSlots` (opsional); biodata siswa tidak diubah melalui endpoint ini. Perubahan profil siswa termasuk `gradeId` melalui `PATCH /students/:id` (SPEC 12).
- Jika `scheduleSlots` dikirim, validasi mapel–jenjang setiap slot dilakukan ulang terhadap jenjang siswa saat ini dan `endTime` seluruh slot final dihitung ulang menggunakan durasi tarif jenjang terbaru; bila ada slot yang overlap atau mapel tidak tersedia → `400`.
- `scheduleSlots` yang dikirim pada `PATCH` menggantikan seluruh slot lama beserta relasi mapelnya; `sessionsPerWeek` dihitung ulang.
- Data pendaftaran yang ditolak tetap dapat diedit; `PATCH` tidak otomatis mengubah status.

### Kenaikan kelas / ganti semester & perubahan jenjang

- Kenaikan kelas dalam jenjang yang sama tidak memerlukan pendaftaran ulang/baru dan tidak menghentikan jadwal rutin aktif.
- Perubahan profil siswa termasuk `gradeId` dilakukan melalui `PATCH /students/:id` (SPEC 12), bukan melalui `PATCH /registrations/:id`. Status pendaftaran, `reviewed_by`, dan `reviewed_at` tidak berubah.
- Jika `gradeId` berubah ke jenjang berbeda:
  - seluruh pendaftaran `PENDING`/`VERIFIED` siswa divalidasi ulang: mapel tiap slot harus tersedia untuk jenjang baru, `endTime` dihitung ulang sesuai durasi jenjang baru, dan slot tidak boleh overlap/melewati 24:00 (SPEC 12);
  - oleh Wali Murid hanya diizinkan bila siswa belum memiliki pendaftaran `VERIFIED`;
  - oleh Admin, seluruh jadwal rutin aktif siswa otomatis dihentikan efektif tanggal perubahan (adjustment `TERMINATION`), accepted offer ditandai `superseded`, tawaran pending dibatalkan, dan permohonan pending pada slot terdampak dibatalkan.
- Sesi `COMPLETED` sebelum perubahan tidak berubah; sesi `PENDING_VERIFICATION` tetap diverifikasi memakai snapshot jenjang sesi (SPEC 07/12).

### Hak Akses

- `PARENT`: hanya data miliknya sendiri (`students.parent_id = user.id`), membaca semua status, mengubah pendaftaran saat `PENDING`/`REJECTED`, dan resubmit. CRUD profil anak diatur SPEC 12.
- `ADMIN`: seluruh data dan seluruh aksi.
- `TUTOR`: tidak memiliki akses pada modul ini.
- Akses `PARENT` ke data milik orang lain → `403` atau `404` (implementasi wajib konsisten; rekomendasi `404` untuk menghindari kebocoran keberadaan data).

## 4. Endpoint

### `POST /registrations`

- Akses: `PARENT`, `ADMIN`.
- Body memilih tepat salah satu mode:
  - **Anak Terdaftar**:
    ```json
    {
      "parentId": "uuid (opsional ADMIN; jika dikirim harus sama dengan parent_id siswa)",
      "studentId": "uuid",
      "scheduleSlots": [
        { "dayOfWeek": 1, "startTime": "16:00", "subjectIds": ["uuid-kimia", "uuid-fisika"] },
        { "dayOfWeek": 3, "startTime": "16:00", "subjectIds": ["uuid-matematika", "uuid-biologi"] },
        { "dayOfWeek": 5, "startTime": "16:00", "subjectIds": ["uuid-ekonomi"] }
      ]
    }
    ```
  - **Anak Baru**:
    ```json
    {
      "parentId": "uuid (wajib untuk ADMIN, diabaikan untuk PARENT)",
      "student": {
        "name": "string 2-120",
        "gender": "MALE | FEMALE",
        "birthDate": "YYYY-MM-DD",
        "schoolName": "string maks 160",
        "gradeId": "uuid",
        "address": "string",
        "latitude": 0,
        "longitude": 0,
        "identityNotes": "string opsional"
      },
      "scheduleSlots": [
        { "dayOfWeek": 1, "startTime": "16:00", "subjectIds": ["uuid-kimia", "uuid-fisika"] },
        { "dayOfWeek": 3, "startTime": "16:00", "subjectIds": ["uuid-matematika", "uuid-biologi"] },
        { "dayOfWeek": 5, "startTime": "16:00", "subjectIds": ["uuid-ekonomi"] }
      ]
    }
    ```
- Perilaku:
  - Mode `studentId`: validasi kepemilikan/akses siswa; insert `student_registrations`, `registration_schedule_slots` (dengan `endTime` hasil hitung durasi jenjang siswa), dan `registration_schedule_slot_subjects` dalam transaksi. Tidak insert `students`.
  - Mode `student`: dalam transaksi, insert `students`, `student_registrations`, `registration_schedule_slots`, dan `registration_schedule_slot_subjects`.
  - `sessions_per_week = scheduleSlots.length`.
- Response `201`: detail pendaftaran (lihat bagian 5).
- Error: `400` validasi (termasuk kedua/ketiadaan `studentId` dan `student`, mapel tidak tersedia untuk jenjang siswa, slot overlap, `parentId` bukan user `PARENT` aktif, atau `parentId` tidak cocok dengan pemilik siswa); `403` role tidak diizinkan; `404` grade/subject/siswa/parent tidak ada atau siswa bukan milik Wali Murid; `409` tarif jenjang untuk tanggal berjalan belum tersedia atau data duplikat.

### `GET /registrations`

- Akses: `PARENT`, `ADMIN`.
- Query: paginasi standar + `status` (opsional), `search` (nama siswa), `gradeId` (opsional).
  - `sortBy` yang diizinkan: `createdAt`, `submittedAt`, `updatedAt`, `status`; default `createdAt desc`.
- `PARENT` otomatis terfilter `parent_id = user.id`.
- Urutan default: `created_at desc`.
- Response `200`: envelope paginasi dengan daftar `RegistrationSummary` (lihat bagian 5).

### `GET /registrations/:id`

- Akses: `PARENT` (pemilik), `ADMIN`.
- Response `200`: detail pendaftaran lengkap dengan data siswa, mapel, dan slot jadwal.
- Error: `400`, `403`/`404`.

### `PATCH /registrations/:id`

- Akses: `PARENT` (pemilik, status `PENDING`/`REJECTED`), `ADMIN` (semua status).
- Body: `{ "scheduleSlots"?: [...] }` (format slot sama dengan create; biodata siswa tidak diterima di endpoint ini).
- Perilaku: update `scheduleSlots`; jika dikirim, menggantikan seluruh slot dan mapel per slot lama. `sessionsPerWeek` dihitung ulang dari jumlah slot final; `endTime` seluruh slot final dihitung ulang dari durasi tarif jenjang siswa saat ini. Validasi mapel–jenjang dan overlap dijalankan ulang.
- Perubahan profil siswa termasuk `gradeId` dilakukan melalui `PATCH /students/:id` (SPEC 12).
- Response `200`: detail pendaftaran terbaru.
- Error: `400`, `403`, `404`, `409` perubahan tidak diizinkan pada status saat ini atau tarif jenjang belum tersedia.

### `POST /registrations/:id/resubmit`

- Akses: `PARENT` (pemilik), `ADMIN`.
- Body: tidak ada.
- Syarat: status `REJECTED`.
- Perilaku: validasi ulang mapel–jenjang seluruh slot terhadap jenjang siswa saat ini, tarif aktif, `endTime`, overlap, dan batas 24:00. Bila valid, set status menjadi `PENDING`; bila gagal, `400`/`409` dan status tetap `REJECTED`.
- Response `200`: detail pendaftaran dengan status `PENDING`.
- Error: `404`, `409` status bukan `REJECTED` atau tarif belum tersedia; `400` slot/mapel tidak valid untuk jenjang saat ini.

### `POST /registrations/:id/verify`

- Akses: `ADMIN`.
- Syarat: status `PENDING`.
- Perilaku: set `status = VERIFIED`, `reviewed_by = current user`, `reviewed_at = now`.
- Response `200`: detail pendaftaran.
- Error: `404`, `409` status bukan `PENDING`.

### `POST /registrations/:id/reject`

- Akses: `ADMIN`.
- Body: `reason` (string wajib, 1–1000 karakter).
- Syarat: status `PENDING`.
- Perilaku: set `status = REJECTED`, `rejection_reason = reason`, `reviewed_by = current user`, `reviewed_at = now`.
- Response `200`: detail pendaftaran.
- Error: `400`, `404`, `409`.

## 5. Bentuk Response

### `RegistrationSummary` (item list)

```ts
RegistrationSummary {
  id: string;
  status: 'PENDING' | 'VERIFIED' | 'REJECTED';
  workflowStatus: 'PENDING_VERIFICATION' | 'TUTOR_OFFERING' | 'COMPLETED' | 'REJECTED';
  sessionsPerWeek: number;
  studentId: string;
  studentName: string;
  gradeId: string;
  gradeName: string;
  levelId: string;
  levelCode: string;
  levelName: string;
  parentId: string;
  parentName: string;
  submittedAt: string;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
}
```

### `RegistrationDetail`

```ts
RegistrationDetail {
  id: string;
  status: 'PENDING' | 'VERIFIED' | 'REJECTED';
  workflowStatus: 'PENDING_VERIFICATION' | 'TUTOR_OFFERING' | 'COMPLETED' | 'REJECTED';
  sessionsPerWeek: number;
  rejectionReason: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
  submittedAt: string;
  createdAt: string;
  updatedAt: string;
  parent: {
    id: string;
    name: string;
    email: string | null;
    phone: string | null;
  };
  student: {
    id: string;
    parentId: string;
    name: string;
    gender: 'MALE' | 'FEMALE';
    birthDate: string;
    schoolName: string;
    gradeId: string;
    grade: { id: string; name: string; levelId: string; levelCode: string; levelName: string };
    address: string;
    latitude: number;
    longitude: number;
    identityNotes: string | null;
  };
  scheduleSlots: Array<{
    id: string;
    dayOfWeek: number;
    startTime: string;
    endTime: string;
    subjects: Array<{ id: string; code: string; name: string }>;
    tutor: { id: string; name: string } | null;
  }>;
}
```

Tidak ada field `subjects` di level atas pendaftaran; daftar mapel siswa diturunkan dari gabungan `scheduleSlots[].subjects`.

Catatan status: `status` adalah status verifikasi; `workflowStatus` diturunkan dari status verifikasi dan jumlah slot yang sudah memiliki jadwal rutin aktif (`COMPLETED` bila semua slot sudah diplot, `TUTOR_OFFERING` bila `VERIFIED` tetapi belum semua slot diplot). `scheduleSlots[].tutor` hanya terisi untuk tutor yang sudah aktif menerima slot tersebut.

## 6. Dampak ke Modul Lain

- Setiap slot `scheduleSlots` siswa `VERIFIED` menjadi unit kerja modul Pencocokan & Tawaran Tutor: kandidat tutor dihitung per slot berdasarkan mapel slot, hari/rentang jam slot, dan jarak; Admin memplot slot ke tutor dan mengirim tawaran per slot.
- Slot yang diterima tutor menjadi sumber jadwal rutin pada modul Sesi Les; `dayOfWeek`, `startTime`, `endTime`, dan mapel slot disalin sebagai snapshot jadwal rutin.
- Data jenjang siswa (`grade -> level`) dipakai untuk mencocokkan `tutor_subjects`, menghitung `endTime` slot dari durasi tarif jenjang, dan me-resolve tarif pada catatan sesi les baru. Catatan sesi menyimpan snapshot jenjang saat absensi dicatat (SPEC 07/12); sesi `PENDING_VERIFICATION` dan `COMPLETED` memakai snapshot jenjang tersebut, sehingga perubahan jenjang setelahnya tidak mengubah sesi lama.
- Perubahan jenjang oleh Admin menghentikan seluruh jadwal rutin aktif siswa dan membatalkan tawaran pending/tawaran accepted lama (SPEC 12); Admin memplot ulang tutor melalui modul Pencocokan & Tawaran.
- Profil siswa independen dikelola melalui modul Data Siswa (SPEC 12).
- Data lokasi siswa dipakai untuk perhitungan jarak tutor.

## 7. Test yang Disyaratkan

- Register oleh PARENT menghasilkan `PENDING`; oleh ADMIN menghasilkan `VERIFIED`.
- Validasi mapel per slot harus sesuai jenjang siswa.
- `endTime` slot dihitung otomatis dari `startTime + sessionDurationMinutes` tarif jenjang; client tidak mengirim `endTime`.
- `sessionsPerWeek` sama dengan jumlah slot jadwal; slot overlap pada hari yang sama ditolak.
- Transisi status valid dan penolakan transisi tidak valid (`409`).
- PARENT tidak dapat mengakses/mengubah data milik Wali Murid lain.
- PARENT tidak dapat mengubah pendaftaran `VERIFIED`.
- Mode `studentId` tidak membuat `students` baru; siswa yang sama dapat memiliki banyak pendaftaran.
- Mode `student` membuat siswa + pendaftaran dalam satu transaksi; kegagalan validasi membatalkan semuanya.
- Ketiadaan/kelebihan `studentId` dan `student` ditolak `400`; Wali Murid tidak dapat memilih siswa milik Wali Murid lain (`404`).
- ADMIN memilih siswa existing tanpa `parentId`; `parentId` yang tidak cocok dengan pemilik siswa ditolak `400`.
- `PATCH /registrations/:id` hanya mengubah `scheduleSlots`; biodata siswa dan `gradeId` diubah lewat `PATCH /students/:id` (SPEC 12).
- Kenaikan kelas dalam jenjang sama tidak menghentikan jadwal; perubahan jenjang oleh Admin menghentikan seluruh jadwal rutin aktif dan membatalkan tawaran/permohonan terkait (SPEC 12).
- Resubmit membersihkan alasan penolakan dan kembali `PENDING`; resubmit memvalidasi ulang mapel/slot terhadap jenjang siswa saat ini.
- Filter list `status`, `gradeId`, `search`, serta pembatasan data `PARENT`.

## 8. File Implementasi

- `src/infrastructure/database/schema/enums.ts`
- `src/infrastructure/database/schema/student-registration.ts`
- `src/infrastructure/database/schema/index.ts`
- `src/infrastructure/database/migrations/0003_yellow_enchantress.sql`
- `src/app.module.ts`
- `src/modules/registrations/registrations.module.ts`
- `src/modules/registrations/registrations.controller.ts`
- `src/modules/registrations/registrations.service.ts`
- `src/modules/registrations/registrations.spec.ts`
- `src/modules/registrations/dto/create-registration.dto.ts`
- `src/modules/registrations/dto/update-registration.dto.ts`
- `src/modules/registrations/dto/list-registrations-query.dto.ts`
- `src/modules/registrations/dto/reject-registration.dto.ts`
- `src/modules/registrations/dto/registration-response.dto.ts`

Catatan implementasi:

- Format jam request/response memakai `HH:mm`; nilai `time` dari database dinormalisasi ke `HH:mm`.
- `parentId` untuk `ADMIN`: user tidak ditemukan → `404`; ditemukan tetapi bukan `PARENT`/`ACTIVE` → `400`.
- Implementasi lama yang memisahkan `registration_subjects` dan slot tanpa mapel perlu diganti mengikuti kontrak ini (mapel disimpan per `registration_schedule_slots` dan `endTime` dihitung dari durasi tarif jenjang).
