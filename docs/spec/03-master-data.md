# 03 — Master Data Pembelajaran & Tarif

**Status:** Implemented
**Fase:** 5 (prasyarat Fase 2–3)
**Rujukan PRD:** Bagian 8

## 1. Ruang Lingkup

- Master jenjang (`TK`, `SD`, `SMP`, `SMA`) beserta kelas di setiap jenjang.
- Master mata pelajaran dengan relasi many-to-many ke jenjang.
- Riwayat tarif per jenjang: tarif wali murid, honor tutor, durasi sesi, dan tanggal mulai berlaku.
- Read API untuk kebutuhan form pendaftaran, profil tutor, dan matching (semua user terautentikasi).
- Write API hanya untuk `ADMIN`.

## 2. Data Model

### Enum

Tidak ada enum baru. Nilai `code` jenjang adalah data, bukan enum database.

### Tabel `education_levels`

| Kolom | Tipe | Aturan |
| --- | --- | --- |
| `id` | uuid | PK, default random |
| `code` | varchar(16) | Not null, unique; uppercase (`TK`, `SD`, `SMP`, `SMA`) |
| `name` | varchar(64) | Not null |
| `sort_order` | integer | Not null, default 0 |
| `is_active` | boolean | Not null, default true |
| `created_at` | timestamptz | Not null, default now |
| `updated_at` | timestamptz | Not null, default now |

### Tabel `grades`

| Kolom | Tipe | Aturan |
| --- | --- | --- |
| `id` | uuid | PK, default random |
| `level_id` | uuid | Not null, FK `education_levels.id`, restrict |
| `name` | varchar(32) | Not null |
| `sort_order` | integer | Not null, default 0 |
| `created_at` | timestamptz | Not null, default now |
| `updated_at` | timestamptz | Not null, default now |

Constraint: unique `(level_id, name)`.
Index: `grades_level_id_idx(level_id)`.

Contoh data: TK A, TK B; Kelas 1–6 untuk SD; Kelas 7–9 untuk SMP; Kelas 10–12 untuk SMA.

### Tabel `education_level_tariffs`

Riwayat tarif bersifat append-only dan berlaku per jenjang.

| Kolom | Tipe | Aturan |
| --- | --- | --- |
| `id` | uuid | PK, default random |
| `level_id` | uuid | Not null, FK `education_levels.id`, restrict |
| `price_per_session` | integer | Not null, check `> 0`; tarif wali murid per sesi (Rupiah) |
| `tutor_fee` | integer | Not null, check `>= 0` dan `<= price_per_session`; honor tutor per sesi |
| `session_duration_minutes` | integer | Not null, default 90, check `> 0` |
| `effective_from` | date | Not null; tanggal mulai berlaku |
| `created_at` | timestamptz | Not null, default now |

Constraint: unique `(level_id, effective_from)`.
Index: `education_level_tariffs_level_effective_idx(level_id, effective_from desc)`.

Aturan turunan:

- `institution_fee = price_per_session - tutor_fee` dihitung di aplikasi, tidak disimpan.
- Tarif yang berlaku untuk suatu tanggal `D` adalah baris dengan `level_id` terkait, `effective_from <= D`, urut `effective_from desc`, ambil satu.
- Tidak ada `effective_to`; periode berlaku berakhir saat baris berikutnya mulai berlaku.

### Tabel `subjects`

| Kolom | Tipe | Aturan |
| --- | --- | --- |
| `id` | uuid | PK, default random |
| `code` | varchar(32) | Not null, unique; uppercase |
| `name` | varchar(120) | Not null |
| `is_active` | boolean | Not null, default true |
| `created_at` | timestamptz | Not null, default now |
| `updated_at` | timestamptz | Not null, default now |

### Tabel `subject_levels`

| Kolom | Tipe | Aturan |
| --- | --- | --- |
| `subject_id` | uuid | FK `subjects.id`, cascade delete |
| `level_id` | uuid | FK `education_levels.id`, restrict delete |

Primary key: `(subject_id, level_id)`.
Index: `subject_levels_level_id_idx(level_id)`.

Contoh: Matematika terhubung ke SD, SMP, SMA; Fisika terhubung ke SMP, SMA.

## 3. Aturan Bisnis

- Data master yang sudah direferensi transaksi tidak dihapus permanen; nonaktifkan dengan `is_active = false`.
- Data nonaktif tidak ditampilkan pada form pendaftaran/pemilihan baru, tetapi tetap tampil di data historis.
- Tarif tidak dibedakan per mata pelajaran.
- Perubahan tarif dilakukan dengan menambah baris baru pada `education_level_tariffs`; tidak mengubah baris tarif lama.
- `PATCH` tarif hanya diizinkan jika baris tersebut belum direferensi `lesson_sessions.tariff_id`; jika sudah → `409`.
- Relasi mapel–jenjang hanya boleh ke jenjang yang ada. Mengganti relasi lewat `PATCH /subjects/:id` mengganti seluruh pasangan mapel tersebut; pasangan yang masih dipakai tutor/profil dapat ditolak atau dibiarkan sebagai data historis (validasi implementasi: tolak penghapusan pasangan yang masih dipakai `tutor_subjects` pada modul Profil Tutor).
- Saat membuat jenjang/kelas tanpa `sortOrder`, nilai diisi `COALESCE(MAX(sort_order), 0) + 1` pada cakupannya (seluruh jenjang untuk jenjang, atau jenjang terkait untuk kelas). Jika `sortOrder` dikirim, nilai tersebut dipakai.
- Reorder jenjang/kelas bersifat atomik dalam satu transaksi dan menetapkan `sort_order = index + 1` sesuai urutan `ids`.
- Semua nominal dalam integer Rupiah.

## 4. Endpoint

Semua endpoint membutuhkan access token valid (role apa pun untuk baca; `ADMIN` untuk tulis).

### Jenjang

#### `GET /education-levels`

- Akses: terautentikasi.
- Query: `isActive` (boolean, opsional), `includeGrades` (boolean, opsional, default false), `includeActiveTariff` (boolean, opsional, default false).
- Urutan: `sort_order asc`, lalu `name asc`.
- Response `200`: array `EducationLevel` (dengan `grades` bila diminta; dengan `activeTariff` berisi tarif yang berlaku hari ini berdasarkan `effective_from <= CURRENT_DATE` terbanyak, atau `null` bila tidak ada, bila `includeActiveTariff=true`).

#### `POST /education-levels`

- Akses: `ADMIN`.
- Body: `code` (wajib, 2–16, uppercase alfanumerik/underscore), `name` (wajib, maks 64), `sortOrder` (opsional integer), `isActive` (opsional boolean, default true).
- Response `201`: `EducationLevel`.
- Error: `400` validasi; `409` `code` sudah ada.

#### `PATCH /education-levels/reorder`

- Akses: `ADMIN`.
- Body: `ids` (array UUID v4 unik, minimal 1).
- Perilaku: dalam satu transaksi, semua ID harus ada lalu `sort_order` diset `index + 1` sesuai urutan `ids`; `updated_at` diperbarui.
- Response `200`: array seluruh `EducationLevel` terurut terbaru (`sort_order asc`, `name asc`).
- Error: `400` validasi/duplikat; `404` ada jenjang yang tidak ditemukan.
- Catatan routing: endpoint didefinisikan sebelum `PATCH /education-levels/:id`.

#### `PATCH /education-levels/:id`

- Akses: `ADMIN`.
- Body: sebagian dari `name`, `sortOrder`, `isActive` (`code` tidak dapat diubah).
- Response `200`: `EducationLevel`.
- Error: `400`, `404`.

### Kelas

#### `GET /education-levels/:id/grades`

- Akses: terautentikasi.
- Response `200`: array `Grade` urut `sort_order asc`, `name asc`.
- Error: `400` id bukan UUID, `404` jenjang tidak ada.

#### `POST /education-levels/:id/grades`

- Akses: `ADMIN`.
- Body: `name` (wajib, maks 32), `sortOrder` (opsional integer).
- Response `201`: `Grade`.
- Error: `400`, `404`, `409` nama kelas sudah ada di jenjang tersebut.

#### `PATCH /education-levels/:id/grades/reorder`

- Akses: `ADMIN`.
- Body: `ids` (array UUID v4 unik, minimal 1).
- Perilaku: jenjang harus ada; semua ID kelas harus ada dan milik jenjang tersebut. Dalam satu transaksi, `sort_order` diset `index + 1` sesuai urutan `ids`; `updated_at` diperbarui.
- Response `200`: array seluruh `Grade` jenjang tersebut terurut terbaru (`sort_order asc`, `name asc`).
- Error: `400` duplikat/ID milik jenjang lain; `404` jenjang atau kelas tidak ditemukan.

#### `PATCH /grades/:id`

- Akses: `ADMIN`.
- Body: `name` dan/atau `sortOrder`.
- Response `200`: `Grade`.
- Error: `400`, `404`, `409`.

### Tarif

#### `GET /education-levels/:id/tariffs`

- Akses: terautentikasi.
- Query: `page`, `limit` (opsional, paginasi standar).
- Urutan: `effective_from desc`.
- Response `200`: daftar `EducationLevelTariff` (termasuk `institutionFee` hasil perhitungan).

#### `POST /education-levels/:id/tariffs`

- Akses: `ADMIN`.
- Body:
  - `pricePerSession`: integer > 0.
  - `tutorFee`: integer >= 0 dan <= `pricePerSession`.
  - `sessionDurationMinutes`: integer > 0, default 90.
  - `effectiveFrom`: date `YYYY-MM-DD`.
- Response `201`: `EducationLevelTariff`.
- Error: `400` validasi (termasuk `tutorFee > pricePerSession`); `404` jenjang tidak ada; `409` tarif dengan `effectiveFrom` yang sama sudah ada untuk jenjang tersebut.

#### `GET /education-levels/:id/tariff`

- Akses: terautentikasi.
- Query: `date` (wajib, `YYYY-MM-DD`).
- Perilaku: cari tarif berlaku untuk `date` dengan aturan resolusi di bagian 2.
- Response `200`: `EducationLevelTariff` + `institutionFee`.
- Error: `400`, `404` jenjang atau tarif berlaku tidak ditemukan.

#### `PATCH /education-level-tariffs/:id`

- Akses: `ADMIN`.
- Body: `pricePerSession`, `tutorFee`, `sessionDurationMinutes` (sebagian atau semua).
- Hanya boleh jika tarif belum direferensi sesi les.
- Response `200`: `EducationLevelTariff`.
- Error: `400`, `404`, `409` tarif sudah dipakai sesi.

### Mata Pelajaran

#### `GET /subjects`

- Akses: terautentikasi.
- Query: paginasi standar + `search` (pada `name`, `code`), `levelId` (UUID, filter mapel yang terhubung ke jenjang), `isActive`.
- `sortBy` yang diizinkan: `code`, `name`, `isActive`, `createdAt`, `updatedAt`; default `name asc`.
- Response `200`: envelope paginasi dengan daftar `Subject` yang selalu berisi `levelIds` dan `levels` ringkas.

#### `GET /subjects/:id`

- Akses: terautentikasi.
- Response `200`: `Subject` dengan relasi jenjang.
- Error: `400`, `404`.

#### `POST /subjects`

- Akses: `ADMIN`.
- Body: `code` (wajib, 2–32, uppercase), `name` (wajib, maks 120), `levelIds` (array UUID unik, minimal 1), `isActive` (opsional default true).
- Validasi: semua `levelIds` harus ada.
- Response `201`: `Subject`.
- Error: `400`, `404` level tidak ditemukan, `409` `code` sudah ada.

#### `PATCH /subjects/:id`

- Akses: `ADMIN`.
- Body: `name`, `isActive`, `levelIds` (jika dikirim, mengganti seluruh relasi mapel–jenjang).
- `code` tidak dapat diubah.
- Response `200`: `Subject`.
- Error: `400`, `404`, `409` relasi yang dihapus masih dipakai data tutor/siswa.

Tidak ada endpoint `DELETE` untuk data master. Nonaktifkan dengan `PATCH` `isActive = false`.

## 5. Bentuk Response

```ts
EducationLevel { id, code, name, sortOrder, isActive, createdAt, updatedAt, grades? }
Grade { id, levelId, name, sortOrder, createdAt, updatedAt }
EducationLevelTariff {
  id, levelId, pricePerSession, tutorFee, institutionFee,
  sessionDurationMinutes, effectiveFrom, createdAt
}
Subject { id, code, name, isActive, levelIds, levels?, createdAt, updatedAt }
```

## 6. Dampak ke Modul Lain

- Pendaftaran siswa memakai `education_levels`, `grades`, `subjects`, `subject_levels`, dan menampilkan tarif jenjang; `session_duration_minutes` tarif jenjang yang berlaku pada tanggal berjalan dipakai untuk menghitung `end_time` setiap slot jadwal rutin.
- Profil tutor memvalidasi `tutor_subjects` terhadap `subject_levels`.
- Sesi les (tahap absensi berikutnya) me-resolve tarif berdasarkan `session_date` dan menyalin snapshot `tariff_id`, `price_per_session`, `tutor_fee`, `session_duration_minutes`.

## 7. Test yang Disyaratkan

- CRUD jenjang/kelas/mapel dan validasi unique.
- Relasi mapel ke beberapa jenjang dan penggantian relasi.
- Resolusi tarif untuk tanggal sebelum, tepat pada, dan setelah `effective_from`.
- Constraint `tutor_fee <= price_per_session`.
- Penolakan update tarif yang sudah dipakai sesi.
- Penolakan write oleh non-admin (`403`).

## 8. File Implementasi

- `src/infrastructure/database/schema/master-data.ts`
- `src/modules/master-data/master-data.module.ts`
- `src/modules/master-data/controllers/*.ts`
- `src/modules/master-data/services/*.ts`
- `src/modules/master-data/dto/*.ts`

Catatan implementasi:

- Pemeriksaan referensi lintas modul (`lesson_sessions`, `tutor_subjects`, dan `registration_schedule_slot_subjects`) berjalan otomatis saat tabel modul terkait sudah ada; sebelum tabel tersebut ada, data dianggap belum direferensi.
- Seed master data tersedia melalui `bun run db:seed`: jenjang TK/SD/SMP/SMA, kelas, mapel beserta relasinya, dan tarif awal (`effective_from` default `2026-01-01`, dapat dioverride lewat `SEED_TARIFF_EFFECTIVE_FROM`). Seed bersifat idempotent dan tidak menimpa data yang sudah ada.
