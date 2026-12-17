# 04 — Pendaftaran Siswa

**Status:** Implemented
**Fase:** 2
**Rujukan PRD:** Bagian 5

## 1. Ruang Lingkup

- Wali Murid mendaftarkan anak (siswa) melalui formulir pendaftaran.
- Admin dapat membuatkan siswa langsung (langsung `VERIFIED`).
- Verifikasi dan penolakan pendaftaran oleh Admin.
- Perbaikan dan pengajuan ulang pendaftaran yang ditolak.
- Data siswa yang sudah `VERIFIED` hanya dapat diubah Admin.
- Akses data dibatasi: Wali Murid hanya melihat siswa miliknya.

### Keputusan terkait pendaftaran

- `sessionsPerWeek` adalah **total sesi per siswa per minggu**, bukan per mata pelajaran.
- Pendaftaran dapat memuat lebih dari satu mata pelajaran. Satu siswa dapat memiliki tutor berbeda untuk mata pelajaran berbeda; model penugasan per mata pelajaran dibahas di modul Pencocokan.
- Satu sesi les dapat mencakup lebih dari satu mata pelajaran; pemetaan sesi ke mata pelajaran ditangani di modul pencocokan/penjadwalan dan tidak mengubah bentuk formulir pendaftaran.
- Kenaikan kelas atau pergantian semester **tidak memerlukan daftar ulang atau pendaftaran baru**. Admin memperbarui data siswa (termasuk `gradeId`) melalui `PATCH /registrations/:id`; status pendaftaran tetap `VERIFIED`.
- Setelah `VERIFIED`, Wali Murid tidak dapat mengubah data siswa. Mekanisme permohonan perubahan jadwal oleh Wali Murid ditunda untuk saat ini.

### Di luar ruang lingkup saat ini

- Profil tutor (riwayat pendidikan, prestasi, pengalaman), matching/tawaran tutor, penghentian dan pembuatan ulang penugasan, sesi les, serta validasi bentrok jadwal antar-tutor/siswa.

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

Aturan: satu siswa terhubung ke satu akun Wali Murid; satu Wali Murid dapat memiliki banyak siswa.

### Tabel `student_registrations`

| Kolom | Tipe | Aturan |
| --- | --- | --- |
| `id` | uuid | PK, default random |
| `student_id` | uuid | Not null, unique, FK `students.id`, restrict |
| `status` | `registration_status` | Not null, default `PENDING` |
| `sessions_per_week` | smallint | Not null, check 1–7 |
| `rejection_reason` | text | Nullable; wajib diisi saat `REJECTED`, dihapus saat resubmit |
| `reviewed_by` | uuid | Nullable, FK `users.id`, set null |
| `reviewed_at` | timestamptz | Nullable |
| `submitted_at` | timestamptz | Not null, default now |
| `created_at` | timestamptz | Not null, default now |
| `updated_at` | timestamptz | Not null, default now |

Index: `student_registrations_status_idx(status)`.

Satu siswa memiliki satu baris pendaftaran yang berubah status (bukan membuat baris baru saat pengajuan ulang).

### Tabel `registration_subjects`

| Kolom | Tipe | Aturan |
| --- | --- | --- |
| `registration_id` | uuid | FK `student_registrations.id`, cascade delete |
| `subject_id` | uuid | FK `subjects.id`, restrict |

Primary key: `(registration_id, subject_id)`.

### Tabel `registration_schedule_slots`

Preferensi hari dan jam les. Satu baris mewakili satu slot preferensi.

| Kolom | Tipe | Aturan |
| --- | --- | --- |
| `id` | uuid | PK, default random |
| `registration_id` | uuid | Not null, FK `student_registrations.id`, cascade delete |
| `day_of_week` | smallint | Not null, check 1–7 (1 = Senin, 7 = Minggu) |
| `start_time` | time | Not null |
| `end_time` | time | Not null, check `end_time > start_time` |

Index: `registration_schedule_slots_registration_id_idx(registration_id)`.

## 3. Aturan Bisnis

### Pembuatan

- Wali Murid (`PARENT`) membuat pendaftaran untuk dirinya sendiri; `parent_id` selalu diambil dari user yang login.
- Admin (`ADMIN`) dapat membuatkan pendaftaran untuk Wali Murid tertentu dengan menyertakan `parentId`. `parentId` harus user role `PARENT` yang aktif.
- Pendaftaran buatan Wali Murid selalu berstatus `PENDING`.
- Pendaftaran buatan Admin langsung berstatus `VERIFIED`; `reviewed_by = admin`, `reviewed_at = now`.
- Data validasi:
  - `gradeId` harus ada; jenjang diambil dari `grades.level_id`.
  - `subjects`: minimal 1 UUID unik; setiap mapel harus ada dan berpasangan dengan jenjang siswa di `subject_levels`.
  - `sessionsPerWeek`: 1–7.
  - `scheduleSlots`: minimal 1 slot dan jumlah slot minimal `sessionsPerWeek`; `dayOfWeek` 1–7; `endTime > startTime`.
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
- `resubmit` hanya berlaku untuk status `REJECTED`; status menjadi `PENDING`, `rejection_reason` menjadi `NULL`, `reviewed_by` dan `reviewed_at` menjadi `NULL`, `submitted_at` diperbarui.
- `PATCH` oleh Wali Murid hanya diizinkan saat status `PENDING` atau `REJECTED`. `PATCH` oleh Admin diizinkan pada semua status.
- Setelah `VERIFIED`, Wali Murid tidak dapat mengubah data siswa maupun pendaftaran.
- Jika `PATCH` mengubah `gradeId` atau `subjects`, validasi pasangan mapel–jenjang dilakukan ulang.
- Data pendaftaran yang ditolak tetap dapat diedit; `PATCH` tidak otomatis mengubah status.

### Kenaikan kelas / ganti semester

- Tidak ada pendaftaran ulang dan tidak ada pendaftaran baru.
- Admin mengubah data siswa yang diperlukan (misalnya `gradeId`, `schoolName`, alamat/koordinat, atau data pendaftaran lain) melalui `PATCH /registrations/:id`.
- Perubahan `gradeId` tidak mengubah status pendaftaran (`VERIFIED` tetap), `reviewed_by`, maupun `reviewed_at`.
- Jika `gradeId` berubah ke jenjang lain, seluruh `subjects` yang sudah tercatat harus tetap tersedia untuk jenjang baru; jika tidak, `PATCH` ditolak `400` sampai `subjects` diperbarui.

### Hak Akses

- `PARENT`: hanya data miliknya sendiri (`students.parent_id = user.id`), membaca semua status, mengubah saat `PENDING`/`REJECTED`, dan resubmit.
- `ADMIN`: seluruh data dan seluruh aksi.
- `TUTOR`: tidak memiliki akses pada modul ini.
- Akses `PARENT` ke data milik orang lain → `403` atau `404` (implementasi wajib konsisten; rekomendasi `404` untuk menghindari kebocoran keberadaan data).

## 4. Endpoint

### `POST /registrations`

- Akses: `PARENT`, `ADMIN`.
- Body:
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
    "sessionsPerWeek": 4,
    "subjects": ["uuid"],
    "scheduleSlots": [
      { "dayOfWeek": 1, "startTime": "15:00", "endTime": "16:30" }
    ]
  }
  ```
- Perilaku: dalam transaksi, insert `students`, `student_registrations`, `registration_subjects`, `registration_schedule_slots`.
- Response `201`: detail pendaftaran (lihat bagian 5).
- Error: `400` validasi (termasuk mapel tidak tersedia untuk jenjang siswa atau `parentId` bukan user `PARENT` aktif); `403` role tidak diizinkan; `404` grade/subject/parent tidak ada; `409` data duplikat (bila ada).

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
- Body: sebagian field yang sama dengan create (tanpa `parentId`; `student` boleh sebagian).
- Perilaku: update data siswa dan/atau komposisi mapel, slot jadwal, `sessionsPerWeek`; `subjects` dan `scheduleSlots` jika dikirim menggantikan seluruh data lama.
- Response `200`: detail pendaftaran terbaru.
- Error: `400`, `403`, `404`, `409` perubahan tidak diizinkan pada status saat ini.

### `POST /registrations/:id/resubmit`

- Akses: `PARENT` (pemilik), `ADMIN`.
- Body: tidak ada.
- Syarat: status `REJECTED`.
- Response `200`: detail pendaftaran dengan status `PENDING`.
- Error: `404`, `409` status bukan `REJECTED`.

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
  subjects: Array<{ id: string; code: string; name: string }>;
  scheduleSlots: Array<{ id: string; dayOfWeek: number; startTime: string; endTime: string }>;
}
```

## 6. Dampak ke Modul Lain

- Siswa `VERIFIED` menjadi masukan modul Pencocokan & Tawaran Tutor, termasuk kemungkinan tutor berbeda per mata pelajaran (detail di modul Pencocokan).
- Data jenjang siswa (`grade -> level`) dipakai untuk mencocokkan `tutor_subjects` dan me-resolve tarif pada sesi les. Perubahan `gradeId` karena naik kelas langsung memengaruhi resolusi tarif sesi berikutnya; sesi `COMPLETED` lama tetap memakai snapshot.
- Data lokasi siswa dipakai untuk perhitungan jarak tutor.

## 7. Test yang Disyaratkan

- Register oleh PARENT menghasilkan `PENDING`; oleh ADMIN menghasilkan `VERIFIED`.
- Validasi mapel harus sesuai jenjang siswa.
- Transisi status valid dan penolakan transisi tidak valid (`409`).
- PARENT tidak dapat mengakses/mengubah data milik Wali Murid lain.
- PARENT tidak dapat mengubah pendaftaran `VERIFIED`.
- ADMIN dapat memperbarui data siswa termasuk `gradeId` setelah `VERIFIED` tanpa membuat pendaftaran baru; mapel–jenjang divalidasi ulang.
- Resubmit membersihkan alasan penolakan dan kembali `PENDING`.
- Validasi `sessionsPerWeek` dan jumlah slot jadwal.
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
- Form pendaftaran belum memetakan mapel ke slot jadwal; slot hanya preferensi hari/jam.
