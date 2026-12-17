# 05 — Profil Tutor

**Status:** Implemented
**Fase:** 3
**Rujukan PRD:** Bagian 6

## 1. Ruang Lingkup

- Profil tutor: data singkat, alamat dan titik lokasi, kemampuan ajar (mapel × jenjang), ketersediaan waktu.
- Tutor memperbarui profilnya sendiri.
- Admin melihat dan mengelola seluruh profil tutor.
- Profil tutor dibuat otomatis saat akun role `TUTOR` dibuat oleh Admin.

## 2. Data Model

### Tabel `tutor_profiles`

Relasi 1:1 dengan `users` role `TUTOR`.

| Kolom | Tipe | Aturan |
| --- | --- | --- |
| `user_id` | uuid | PK, FK `users.id`, cascade delete |
| `bio` | text | Nullable |
| `address` | text | Nullable |
| `latitude` | numeric(9,6) | Nullable, check -90..90 |
| `longitude` | numeric(9,6) | Nullable, check -180..180 |
| `created_at` | timestamptz | Not null, default now |
| `updated_at` | timestamptz | Not null, default now |

Aturan: `latitude` dan `longitude` harus keduanya terisi atau keduanya `NULL`.

### Tabel `tutor_subjects`

Kemampuan mengajar adalah pasangan mapel × jenjang.

| Kolom | Tipe | Aturan |
| --- | --- | --- |
| `tutor_id` | uuid | FK `users.id`, cascade delete |
| `subject_id` | uuid | FK `subjects.id`, restrict |
| `level_id` | uuid | FK `education_levels.id`, restrict |

Primary key: `(tutor_id, subject_id, level_id)`.
Index: `tutor_subjects_subject_level_idx(subject_id, level_id)`.

Validasi: pasangan `(subject_id, level_id)` harus ada di `subject_levels`.

### Tabel `tutor_availabilities`

| Kolom | Tipe | Aturan |
| --- | --- | --- |
| `id` | uuid | PK, default random |
| `tutor_id` | uuid | Not null, FK `users.id`, cascade delete |
| `day_of_week` | smallint | Not null, check 1–7 (1 = Senin, 7 = Minggu) |
| `start_time` | time | Not null |
| `end_time` | time | Not null, check `end_time > start_time` |

Index: `tutor_availabilities_tutor_day_idx(tutor_id, day_of_week)`.

Aturan: dalam satu tutor dan satu hari, slot waktu tidak boleh saling tumpang tindih.

### Integrasi dengan Modul Users

- Saat Admin membuat user `TUTOR` melalui `POST /users`, dalam transaksi yang sama buat baris `tutor_profiles` kosong.
- Migrasi data: backfill `tutor_profiles` untuk semua `users` role `TUTOR` yang sudah ada.
- Role selain `TUTOR` tidak boleh memiliki baris `tutor_profiles`.

## 3. Aturan Bisnis

- Tutor hanya dapat melihat dan mengubah profilnya sendiri.
- Admin dapat melihat dan mengubah seluruh profil tutor.
- Wali Murid tidak memiliki akses.
- Kemampuan ajar disimpan per pasangan mapel–jenjang; tutor dapat mengajar Matematika SMA tanpa harus Matematika SD.
- `PUT /tutors/:id/subjects` mengganti seluruh daftar kemampuan ajar; daftar kosong diperbolehkan, tetapi tutor tanpa kemampuan ajar tidak masuk kandidat matching.
- `PUT /tutors/:id/availability` mengganti seluruh slot ketersediaan; daftar kosong diperbolehkan, tetapi tutor tanpa slot tidak cocok dengan preferensi jadwal.
- Tutor tanpa koordinat lokasi tidak dihitung jaraknya dan dikecualikan dari kandidat matching (lihat modul Pencocokan).
- Nonaktifkan tutor melalui status akun (`users.status = SUSPENDED`), bukan hapus profil.
- Mengubah relasi `subject_levels` yang masih dipakai di `tutor_subjects` ditolak di modul Master Data (`409`).

## 4. Endpoint

Semua endpoint membutuhkan access token valid. Endpoint `/tutors/me` khusus role `TUTOR`; endpoint dengan `:userId` khusus `ADMIN`.

### `GET /tutors/me`

- Akses: `TUTOR`.
- Response `200`: `TutorProfileDetail`.
- Error: `401`, `403`.

### `PATCH /tutors/me`

- Akses: `TUTOR`.
- Body: sebagian dari `bio`, `address`, `latitude`, `longitude`.
- Response `200`: `TutorProfileDetail`.
- Error: `400` validasi koordinat; `401`, `403`.

### `PUT /tutors/me/subjects`

- Akses: `TUTOR`.
- Body: `{ "subjects": [{ "subjectId": "uuid", "levelId": "uuid" }] }`.
- Perilaku: validasi semua pasangan ada di `subject_levels`; ganti seluruh `tutor_subjects` milik tutor dalam transaksi.
- Response `200`: daftar `TutorSubject`.
- Error: `400` pasangan duplikat/format salah; `404` mapel atau jenjang tidak ada; `409` pasangan mapel–jenjang tidak tersedia.

### `PUT /tutors/me/availability`

- Akses: `TUTOR`.
- Body: `{ "slots": [{ "dayOfWeek": 1, "startTime": "15:00", "endTime": "18:00" }] }`.
- Perilaku: validasi `startTime < endTime` dan tidak ada overlap pada hari yang sama; ganti seluruh `tutor_availabilities` dalam transaksi.
- Response `200`: daftar `TutorAvailability`.
- Error: `400`.

### `GET /tutors`

- Akses: `ADMIN`.
- Query: paginasi standar + `search` (nama/email/phone tutor), `subjectId`, `levelId`, `status` (status akun).
- Response `200`: daftar ringkas tutor + paginasi standar.

### `GET /tutors/:userId`

- Akses: `ADMIN`.
- Response `200`: `TutorProfileDetail`.
- Error: `400` bukan UUID; `404` tutor tidak ditemukan.

### `PATCH /tutors/:userId`

- Akses: `ADMIN`.
- Body: sebagian dari `bio`, `address`, `latitude`, `longitude`.
- Response `200`: `TutorProfileDetail`.
- Error: `400`, `404`.

### `PUT /tutors/:userId/subjects`

- Akses: `ADMIN`.
- Body dan aturan sama dengan `PUT /tutors/me/subjects`.
- Response `200`: daftar `TutorSubject`.

### `PUT /tutors/:userId/availability`

- Akses: `ADMIN`.
- Body dan aturan sama dengan `PUT /tutors/me/availability`.
- Response `200`: daftar `TutorAvailability`.

## 5. Bentuk Response

```ts
TutorProfileDetail {
  userId: string;
  name: string;
  email: string | null;
  phone: string | null;
  status: 'ACTIVE' | 'SUSPENDED';
  bio: string | null;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  subjects: Array<{
    subjectId: string;
    subjectCode: string;
    subjectName: string;
    levelId: string;
    levelCode: string;
    levelName: string;
  }>;
  availability: Array<{
    id: string;
    dayOfWeek: number;
    startTime: string;
    endTime: string;
  }>;
  createdAt: string;
  updatedAt: string;
}
```

## 6. Dampak ke Modul Lain

- Modul Pencocokan memakai `tutor_subjects` untuk kecocokan mapel slot–jenjang, `tutor_availabilities` untuk kecocokan hari dan rentang jam slot jadwal siswa, dan koordinat `tutor_profiles` untuk perhitungan jarak terhadap lokasi siswa.
- Akun tutor `SUSPENDED` tidak boleh muncul sebagai kandidat maupun menerima tawaran.

### 6.1 Bentuk `TutorSummary` (item `GET /tutors`)

```ts
TutorSummary {
  userId: string;
  name: string;
  email: string | null;
  phone: string | null;
  status: 'ACTIVE' | 'SUSPENDED';
  bio: string | null;
  subjectCount: number;
  availabilityCount: number;
  hasLocation: boolean;
  createdAt: string;
  updatedAt: string;
}
```

Query `GET /tutors` juga mendukung `sortBy`: `name`, `email`, `phone`, `status`, `createdAt`, `updatedAt` (default `createdAt desc`).

## 7. Test yang Disyaratkan

- Pembuatan user `TUTOR` oleh Admin otomatis membuat `tutor_profiles`.
- Tutor hanya dapat mengakses `/tutors/me`; akses `/tutors/:userId` oleh tutor → `403`.
- Validasi pasangan `subjectId` + `levelId` terhadap `subject_levels`.
- Validasi overlap slot ketersediaan.
- Penggantian seluruh daftar kemampuan ajar dan ketersediaan bersifat atomik.
- Admin dapat mengelola profil semua tutor.


## 8. File Implementasi

- `src/infrastructure/database/schema/tutor-profile.ts`
- `src/infrastructure/database/schema/index.ts`
- `src/infrastructure/database/migrations/0004_loose_wrecker.sql`
- `src/infrastructure/database/migrations/0005_backfill-tutor-profiles.sql`
- `src/modules/users/users.service.ts`
- `src/modules/users/users.service.spec.ts`
- `src/modules/tutors/tutors.module.ts`
- `src/modules/tutors/tutors.controller.ts`
- `src/modules/tutors/tutors.service.ts`
- `src/modules/tutors/tutors.spec.ts`
- `src/modules/tutors/dto/update-tutor-profile.dto.ts`
- `src/modules/tutors/dto/replace-tutor-subjects.dto.ts`
- `src/modules/tutors/dto/replace-tutor-availability.dto.ts`
- `src/modules/tutors/dto/list-tutors-query.dto.ts`
- `src/modules/tutors/dto/tutor-response.dto.ts`
- `src/app.module.ts`

Catatan implementasi:

- Kemampuan ajar memakai jenjang (`education_levels`), bukan kelas (`grades`).
- Nama, email, dan telepon tutor read-only pada profil tutor.
- `GET /tutors/me` melakukan lazy-create baris `tutor_profiles` bila belum ada.
- Format jam request/response memakai `HH:mm`.
