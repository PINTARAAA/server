# Plan — Implementasi Backend Pendaftaran Siswa

**Modul:** `04-student-registration`
**Fase:** 2
**Rujukan:** `../PRD.md` §5 dan §12, `../spec/04-student-registration.md`

## 1. Alur Utama

1. Wali Murid login sebagai `PARENT`.
2. Wali Murid mengisi formulir melalui `POST /registrations` → pendaftaran tersimpan dengan status `PENDING`.
3. Wali Murid memantau lewat `GET /registrations` dan `GET /registrations/:id`.
4. Jika `REJECTED`, Wali Murid memperbaiki data dengan `PATCH /registrations/:id`, lalu `POST /registrations/:id/resubmit` → kembali `PENDING`.
5. Admin memverifikasi (`verify`) atau menolak (`reject`) pendaftaran.
6. Admin juga dapat membuat pendaftaran langsung untuk Wali Murid tertentu → langsung `VERIFIED`.
7. Setelah `VERIFIED`, Wali Murid tidak dapat mengubah data; perubahan data siswa termasuk kenaikan kelas dilakukan Admin melalui `PATCH /registrations/:id` tanpa membuat pendaftaran baru.

## 2. Struktur Database

### File yang ditambah/diubah

- `src/infrastructure/database/schema/enums.ts`
  - Tambah `studentGenderEnum`: `MALE`, `FEMALE`
  - Tambah `registrationStatusEnum`: `PENDING`, `VERIFIED`, `REJECTED`
- `src/infrastructure/database/schema/student-registration.ts` (baru)
  - Definisi tabel `students`, `studentRegistrations`, `registrationSubjects`, `registrationScheduleSlots`
- `src/infrastructure/database/schema/index.ts`
  - Export schema baru
- Migrasi baru dibuat via `bun run db:generate`, bukan edit SQL manual.

### Tabel `students`

- `id` UUID PK default random
- `parent_id` UUID → `users.id`, not null, `onDelete: restrict`
- `name` varchar(120) not null
- `gender` enum `student_gender` not null
- `birth_date` date not null
- `school_name` varchar(160) not null
- `grade_id` UUID → `grades.id`, not null, `onDelete: restrict`
- `address` text not null
- `latitude` numeric(9,6) not null, check `-90..90`
- `longitude` numeric(9,6) not null, check `-180..180`
- `identity_notes` text nullable
- `created_at`, `updated_at` timestamptz not null default now

Index: `(parent_id)`, `(grade_id)`.

### Tabel `student_registrations`

- `id` UUID PK
- `student_id` UUID unique → `students.id`, not null, `onDelete: restrict`
- `status` enum `registration_status` default `PENDING`
- `sessions_per_week` smallint not null, check `1..7`
- `rejection_reason` text nullable
- `reviewed_by` UUID nullable → `users.id`, `onDelete: set null`
- `reviewed_at` timestamptz nullable
- `submitted_at` timestamptz not null default now
- `created_at`, `updated_at` timestamptz not null default now

Index: `(status)`.

### Tabel `registration_subjects`

- `registration_id` UUID → `student_registrations.id`, `onDelete: cascade`
- `subject_id` UUID → `subjects.id`, `onDelete: restrict`
- Primary key: `(registration_id, subject_id)`

### Tabel `registration_schedule_slots`

- `id` UUID PK
- `registration_id` UUID → `student_registrations.id`, `onDelete: cascade`
- `day_of_week` smallint not null, check `1..7`
- `start_time` time not null
- `end_time` time not null, check `end_time > start_time`

Index: `(registration_id)`.

Catatan: kolom `numeric` Drizzle dikembalikan sebagai string, sehingga saat mapping response perlu dikonversi ke `number`.

## 3. Struktur Modul

```text
src/modules/registrations/
  registrations.module.ts
  registrations.controller.ts
  registrations.service.ts
  dto/
    create-registration.dto.ts
    update-registration.dto.ts
    list-registrations-query.dto.ts
    reject-registration.dto.ts
    registration-response.dto.ts
  registrations.spec.ts
```

Daftarkan `RegistrationsModule` di `src/app.module.ts`.

## 4. Endpoint

Semua endpoint membutuhkan access token valid. `TUTOR` mendapat `403`.

| Method | Path | Akses | Fungsi |
| --- | --- | --- | --- |
| `POST` | `/registrations` | `PARENT`, `ADMIN` | Buat pendaftaran siswa |
| `GET` | `/registrations` | `PARENT`, `ADMIN` | List pendaftaran |
| `GET` | `/registrations/:id` | `PARENT` pemilik, `ADMIN` | Detail pendaftaran |
| `PATCH` | `/registrations/:id` | `PARENT` pemilik saat `PENDING`/`REJECTED`; `ADMIN` semua status | Ubah data siswa/mapel/jadwal |
| `POST` | `/registrations/:id/resubmit` | `PARENT` pemilik, `ADMIN` | Ajukan ulang pendaftaran `REJECTED` |
| `POST` | `/registrations/:id/verify` | `ADMIN` | Verifikasi `PENDING` → `VERIFIED` |
| `POST` | `/registrations/:id/reject` | `ADMIN` | Tolak `PENDING` → `REJECTED` |

### `POST /registrations`

Body utama:

```json
{
  "parentId": "uuid (wajib untuk ADMIN, diabaikan untuk PARENT)",
  "student": {
    "name": "Budi",
    "gender": "MALE",
    "birthDate": "2012-05-10",
    "schoolName": "SMPN 1",
    "gradeId": "uuid",
    "address": "Jl. ...",
    "latitude": -7.123456,
    "longitude": 110.123456,
    "identityNotes": "opsional"
  },
  "sessionsPerWeek": 4,
  "subjects": ["uuid-mapel-1", "uuid-mapel-2"],
  "scheduleSlots": [
    { "dayOfWeek": 1, "startTime": "15:00", "endTime": "16:30" }
  ]
}
```

Perilaku:

- `PARENT`: `parentId = user.id`, `status = PENDING`, `reviewed_by = null`, `reviewed_at = null`.
- `ADMIN`: wajib `parentId`; target harus user role `PARENT` dan `ACTIVE`; `status = VERIFIED`, `reviewed_by = current user`, `reviewed_at = now`.
- Semua insert dalam satu transaksi:
  1. `students`
  2. `student_registrations`
  3. `registration_subjects`
  4. `registration_schedule_slots`
- Response `201`: `RegistrationDetail`.

### `GET /registrations`

Query:

- `page`, `limit`
- `search` — pencarian nama siswa, pakai escape `%`, `_`, `\`
- `status`
- `gradeId`
- `sortBy`: `createdAt`, `submittedAt`, `updatedAt`, `status`; default `createdAt desc`
- `sortOrder`: `asc`/`desc`

Perilaku:

- `PARENT` otomatis filter `students.parent_id = user.id`.
- `ADMIN` melihat seluruh pendaftaran.
- Query list perlu join `student_registrations`, `students`, `grades`, `education_levels`, dan `users` (parent).
- Hitung total terpisah dengan filter yang sama.
- Response `200`: envelope paginasi dengan item `RegistrationSummary`.

`RegistrationSummary`:

- `id`, `status`, `sessionsPerWeek`
- `studentId`, `studentName`, `gradeId`, `gradeName`
- `levelId`, `levelCode`, `levelName`
- `parentId`, `parentName`
- `submittedAt`, `reviewedAt`, `createdAt`, `updatedAt`

### `GET /registrations/:id`

- `PARENT` hanya boleh miliknya sendiri; akses milik Wali Murid lain → `404`.
- Ambil data siswa + grade + level + parent.
- Ambil mapel dari `registration_subjects` join `subjects`.
- Ambil slot jadwal dari `registration_schedule_slots`.
- Konversi `latitude`/`longitude` ke number.
- Response `200`: `RegistrationDetail`.

### `PATCH /registrations/:id`

Body parsial:

- `student`: `name`, `gender`, `birthDate`, `schoolName`, `gradeId`, `address`, `latitude`, `longitude`, `identityNotes`
- `sessionsPerWeek`
- `subjects` — jika dikirim, menggantikan seluruh mapel lama
- `scheduleSlots` — jika dikirim, menggantikan seluruh slot lama

Perilaku:

- Cek keberadaan + kepemilikan.
- `PARENT`:
  - hanya pemilik;
  - hanya status `PENDING` atau `REJECTED`;
  - status `VERIFIED` → `409`.
- `ADMIN`: semua status, termasuk update `gradeId` setelah `VERIFIED` (naik kelas) tanpa membuat pendaftaran baru.
- Tentukan nilai final:
  - `finalGradeId = dto.student?.gradeId ?? student.gradeId`
  - `finalSubjects = dto.subjects ?? currentSubjects`
  - `finalSessionsPerWeek = dto.sessionsPerWeek ?? registration.sessionsPerWeek`
  - `finalSlots = dto.scheduleSlots ?? currentSlots`
- Validasi ulang:
  - grade harus ada;
  - jika `gradeId` atau `subjects` berubah, seluruh `finalSubjects` harus tersedia untuk jenjang `finalGradeId` di `subject_levels`;
  - jumlah `finalSlots` minimal `finalSessionsPerWeek`;
  - perubahan `sessionsPerWeek` tanpa `scheduleSlots` juga divalidasi terhadap slot lama.
- Update dalam transaksi:
  - update `students` dan `updated_at`;
  - update `student_registrations.sessions_per_week` dan `updated_at`;
  - jangan ubah `status`, `reviewed_by`, `reviewed_at`;
  - jika `subjects` dikirim: hapus semua `registration_subjects` lama, insert baru;
  - jika `scheduleSlots` dikirim: hapus semua slot lama, insert baru.
- Response `200`: `RegistrationDetail`.

### `POST /registrations/:id/resubmit`

- Akses: `PARENT` pemilik / `ADMIN`.
- Cek status harus `REJECTED`; selain itu `409`.
- Update:
  - `status = PENDING`
  - `rejection_reason = NULL`
  - `reviewed_by = NULL`
  - `reviewed_at = NULL`
  - `submitted_at = now`
  - `updated_at = now`
- Response `200`: `RegistrationDetail`.

### `POST /registrations/:id/verify`

- Akses: `ADMIN`.
- Status harus `PENDING`; selain itu `409`.
- Update:
  - `status = VERIFIED`
  - `reviewed_by = current user`
  - `reviewed_at = now`
  - `updated_at = now`
- Response `200`: `RegistrationDetail`.

### `POST /registrations/:id/reject`

- Akses: `ADMIN`.
- Body: `{ "reason": "..." }`, wajib string 1–1000 karakter setelah trim.
- Status harus `PENDING`; selain itu `409`.
- Update:
  - `status = REJECTED`
  - `rejection_reason = reason`
  - `reviewed_by = current user`
  - `reviewed_at = now`
  - `updated_at = now`
- Response `200`: `RegistrationDetail`.

## 5. Validasi DTO

### `StudentDto`

- `name`: string, trim, 2–120 karakter
- `gender`: `MALE` atau `FEMALE`
- `birthDate`: valid `YYYY-MM-DD` menggunakan `@IsDateOnly`
- `schoolName`: string, trim, maks 160
- `gradeId`: UUID
- `address`: string, trim, tidak kosong
- `latitude`: number, `-90..90`
- `longitude`: number, `-180..180`
- `identityNotes`: string opsional

Untuk update, gunakan versi parsial `UpdateStudentDto` dengan semua field opsional.

### `ScheduleSlotDto`

- `dayOfWeek`: integer 1–7
- `startTime` dan `endTime`: format `HH:mm`, valid 00:00–23:59
- validasi `endTime > startTime` di service karena perbandingan dua field.

Asumsi format waktu: request/response memakai `HH:mm`; DB menyimpan `time`. Jika driver mengembalikan `HH:mm:ss`, response dinormalisasi ke `HH:mm`.

### `CreateRegistrationDto`

- `parentId`: UUID opsional
- `student`: wajib, `@ValidateNested` + `@Type(() => StudentDto)`
- `sessionsPerWeek`: integer 1–7
- `subjects`: array UUID minimal 1, unik
- `scheduleSlots`: array minimal 1, `@ValidateNested({ each: true })`

### `UpdateRegistrationDto`

- Semua field opsional
- `student` parsial
- `subjects` dan `scheduleSlots` jika ada: minimal 1 dan unik untuk `subjects`

### `ListRegistrationsQueryDto`

- extends `ListQueryDto` dari `src/common/dto/list-query.dto.ts`
- `status`: opsional enum
- `gradeId`: opsional UUID

### `RejectRegistrationDto`

- `reason`: string wajib, trim, panjang 1–1000

## 6. Service dan Helper Internal

`RegistrationsService` melakukan:

- `create(user, dto)`
- `findAll(user, query)`
- `findOne(user, id)`
- `update(user, id, dto)`
- `resubmit(user, id)`
- `verify(user, id)`
- `reject(user, id, dto)`

Helper private yang disarankan:

- `ensureParentActive(userId)` — pastikan user ada, role `PARENT`, status `ACTIVE`
- `getGradeWithLevel(gradeId)` — ambil grade + `levelId`; tidak ada → `404`
- `validateSubjectsForLevel(tx, subjectIds, levelId)`:
  - cek semua subject ada; jika ada ID tidak ditemukan → `404`
  - cek semua pasangan `(subjectId, levelId)` ada di `subject_levels`; jika tidak → `400`
- `ensureOwnership(user, registration)` — untuk PARENT, cocokkan `students.parent_id = user.id`; tidak cocok → `404`
- `loadDetail(id)` — query detail lengkap + mapel + slot
- `mapDetail(row)` — konversi numeric, format tanggal/waktu, susun response DTO
- `getRegistrationStudentContext(id)` — join pendaftaran + siswa + grade + level untuk update/transisi

Query list bisa memakai helper `buildSearchCondition` dari `src/common/query/list-query.ts`; untuk join dan paginasi lakukan query manual di service.

Error mapping:

- tidak ditemukan → `404` dengan pesan Indonesia
- role tidak diizinkan → `403` oleh `RolesGuard`
- validasi DTO/bisnis → `400`
- transisi status tidak valid / parent edit `VERIFIED` → `409`
- akses PARENT ke data orang lain → `404`

## 7. Response DTO / Swagger

Buat `registration-response.dto.ts` berisi:

- `RegistrationSummaryDto`
- `RegistrationDetailDto`
- `StudentDto` response / nested `GradeDto`, `SubjectDto`, `ScheduleSlotDto`
- `RegistrationListResponseDto`

Gunakan `@ApiOperation`, `@ApiParam`, `@ApiResponse` di controller mengikuti pola modul `users`/`master-data`.

Response detail mengikuti struktur di spec:

- field pendaftaran
- `student` + `grade` + `level`
- `subjects`: `{ id, code, name }`
- `scheduleSlots`: `{ id, dayOfWeek, startTime, endTime }`
- `latitude`/`longitude` sebagai number
- waktu sebagai string ISO / `HH:mm` sesuai tipe.

## 8. Test

### Unit test `registrations.spec.ts`

Minimal mencakup:

- `PARENT` create → `PENDING`; `ADMIN` create → `VERIFIED`.
- `ADMIN` create tanpa `parentId` atau target bukan `PARENT` aktif → `400`/`404`.
- mapel–jenjang tidak tersedia → `400`; mapel tidak ada → `404`.
- `scheduleSlots` kurang dari `sessionsPerWeek` → `400`.
- `PARENT` tidak dapat melihat/mengubah pendaftaran milik Wali Murid lain → `404`.
- `PARENT` tidak dapat mengubah `VERIFIED` → `409`.
- Admin update `gradeId` setelah `VERIFIED` memvalidasi ulang mapel dan tidak membuat pendaftaran baru.
- `verify`/`reject` hanya dari `PENDING`, selain itu `409`.
- `resubmit` hanya dari `REJECTED`, membersihkan alasan dan reset reviewer/submitted.
- Daftar PARENT terfilter `parent_id`.

### E2E / dokumentasi

- Update `test/app.e2e-spec.ts`:
  - path `/registrations` muncul di OpenAPI;
  - endpoint `/registrations` mengembalikan `401` tanpa token.
- Bisa tambah collection Bruno di `docs/bruno/registrations/` untuk manual test alur Wali Murid (opsional tetapi membantu).

### Validasi akhir

Jalankan:

```bash
bun run db:generate
bun run db:migrate
bun run lint
bun run test
bun run test:e2e
bun run build
```

## 9. Urutan Pengerjaan

1. Update enum + schema Drizzle + export index.
2. Generate dan jalankan migrasi.
3. Buat DTO request/response + validasi.
4. Implement `RegistrationsService` dan helper validasi/transaksi.
5. Implement `RegistrationsController` + dekorator role + Swagger.
6. Daftarkan `RegistrationsModule` di `AppModule`.
7. Tulis unit test dan update e2e.
8. Jalankan lint, test, e2e, build.
9. Perbarui status spec `04` menjadi `Implemented` dan tambahkan daftar file implementasi di dokumen.

## 10. Asumsi yang Perlu Dikonfirmasi

- Format jam request/response memakai `HH:mm` (bukan `HH:mm:ss`).
- `parentId` untuk `ADMIN`: jika user tidak ditemukan → `404`; jika ditemukan tetapi bukan `PARENT`/`ACTIVE` → `400`.
- Form pendaftaran belum memetakan mapel ke slot jadwal; slot hanya preferensi hari/jam, sesuai spec saat ini.
