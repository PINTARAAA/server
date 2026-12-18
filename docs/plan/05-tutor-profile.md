# Plan — Implementasi Profil Tutor

**Modul:** `05-tutor-profile`
**Fase:** 3
**Rujukan:** `../PRD.md` §6 dan §12, `../spec/05-tutor-profile.md`

## 1. Ruang Lingkup

- Profil tutor: bio, alamat, koordinat lokasi.
- Kemampuan ajar tutor per pasangan mata pelajaran × jenjang.
- Ketersediaan waktu mengajar per hari.
- Tutor mengelola profilnya sendiri lewat `/tutors/me`.
- Admin melihat daftar dan mengelola seluruh profil tutor lewat `/tutors`.
- Profil tutor dibuat otomatis saat akun role `TUTOR` dibuat oleh Admin.

Keputusan terkait:

- Kemampuan ajar memakai jenjang (`education_levels`), bukan kelas (`grades`).
- Nama, email, dan telepon tutor bersifat read-only di profil tutor; perubahan data akun tetap melalui modul Users oleh Admin.
- Frontend menyimpan perubahan per section: profil, kemampuan ajar, ketersediaan.

## 2. Struktur Database

File baru: `src/infrastructure/database/schema/tutor-profile.ts`.

### Tabel `tutor_profiles`

- `user_id` UUID PK, FK `users.id` cascade delete
- `bio` text nullable
- `address` text nullable
- `latitude` numeric(9,6) nullable, check -90..90
- `longitude` numeric(9,6) nullable, check -180..180
- check pasangan koordinat: keduanya NULL atau keduanya terisi
- `created_at`, `updated_at` timestamptz

### Tabel `tutor_subjects`

- `tutor_id` UUID FK `users.id` cascade delete
- `subject_id` UUID FK `subjects.id` restrict
- `level_id` UUID FK `education_levels.id` restrict
- PK `(tutor_id, subject_id, level_id)`
- Index `tutor_subjects_subject_level_idx(subject_id, level_id)`, `tutor_subjects_tutor_id_idx(tutor_id)`

### Tabel `tutor_availabilities`

- `id` UUID PK
- `tutor_id` UUID FK `users.id` cascade delete
- `day_of_week` smallint check 1..7
- `start_time`, `end_time` time check `end_time > start_time`
- Index `tutor_availabilities_tutor_day_idx(tutor_id, day_of_week)`

### Migrasi

- `bun run db:generate` → migrasi skema `0004`.
- Migrasi custom `0005_backfill-tutor-profiles.sql` untuk mengisi `tutor_profiles` bagi user lama dengan role `TUTOR`.

## 3. Integrasi Modul Users

`UsersService.create()` menjalankan insert `users` dan (jika role `TUTOR`) insert `tutor_profiles` dalam satu transaksi. Error unique tetap dipetakan ke `409`.

## 4. Modul `tutors`

```text
src/modules/tutors/
  tutors.module.ts
  tutors.controller.ts
  tutors.service.ts
  tutors.spec.ts
  dto/
    update-tutor-profile.dto.ts
    replace-tutor-subjects.dto.ts
    replace-tutor-availability.dto.ts
    list-tutors-query.dto.ts
    tutor-response.dto.ts
```

Daftarkan `TutorsModule` di `AppModule`.

### Aturan Service

- `GET /tutors/me` membuat baris `tutor_profiles` bila hilang (fallback lazy-create).
- `PATCH` profil memvalidasi pasangan koordinat final, bukan hanya field yang dikirim.
- `PUT subjects`:
  - duplikasi pasangan → `400`;
  - mapel/jenjang tidak ditemukan → `404`;
  - pasangan tidak tersedia di `subject_levels` → `409`;
  - daftar kosong diperbolehkan;
  - penggantian seluruh data dalam transaksi.
- `PUT availability`:
  - format `HH:mm`, `startTime < endTime`;
  - slot pada hari yang sama tidak boleh overlap (bersebelahan diperbolehkan);
  - daftar kosong diperbolehkan;
  - penggantian seluruh data dalam transaksi.
- Response mengonversi `numeric` ke number dan `time` ke `HH:mm`.
- Route `/tutors/me` dideklarasikan sebelum `/tutors/:userId`.

### Endpoint

| Method | Path | Akses |
| --- | --- | --- |
| GET | `/tutors/me` | TUTOR |
| PATCH | `/tutors/me` | TUTOR |
| PUT | `/tutors/me/subjects` | TUTOR |
| PUT | `/tutors/me/availability` | TUTOR |
| GET | `/tutors` | ADMIN |
| GET | `/tutors/:userId` | ADMIN |
| PATCH | `/tutors/:userId` | ADMIN |
| PUT | `/tutors/:userId/subjects` | ADMIN |
| PUT | `/tutors/:userId/availability` | ADMIN |

`GET /tutors` mendukung paginasi, `search` nama/email/phone, filter `subjectId`, `levelId`, `status`, serta `sortBy` `name`, `email`, `phone`, `status`, `createdAt`, `updatedAt` (default `createdAt desc`).

## 5. Test

- Unit test `tutors.spec.ts` dan `users.service.spec.ts`.
- Update `test/app.e2e-spec.ts` untuk OpenAPI dan proteksi `401`.
- Validasi akhir: `bun run lint`, `bun run test`, `bun run test:e2e`, `bun run build`.
