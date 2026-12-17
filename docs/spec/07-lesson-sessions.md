# 07 — Sesi Les, Absensi, Tagihan & Honor

**Status:** Planned
**Fase:** 5
**Rujukan PRD:** Bagian 9

## 1. Ruang Lingkup

- Penjadwalan sesi les untuk penugasan siswa ↔ tutor.
- Pencatatan kehadiran sesi oleh tutor (pada hari yang sama atau menyusul).
- Penentuan tarif dan honor tutor berdasarkan tanggal sesi.
- Perhitungan tagihan Wali Murid dan honor tutor hanya dari sesi berstatus `COMPLETED`.
- Sesi `ABSENT`/`CANCELLED` tidak ditagihkan dan tidak menghasilkan honor.
- Belum termasuk: proses pembayaran aktual.

## 2. Data Model

### Enum

- `lesson_session_status`: `SCHEDULED`, `COMPLETED`, `ABSENT`, `CANCELLED`

### Tabel `lesson_sessions`

| Kolom | Tipe | Aturan |
| --- | --- | --- |
| `id` | uuid | PK, default random |
| `assignment_id` | uuid | Not null, FK `student_assignments.id`, restrict |
| `session_date` | date | Not null; tanggal les |
| `start_time` | time | Not null |
| `status` | `lesson_session_status` | Not null, default `SCHEDULED` |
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
- Check konsistensi status dan snapshot:
  - Jika `status = 'COMPLETED'`: `tariff_id`, `price_per_session`, `tutor_fee`, `session_duration_minutes` wajib `NOT NULL`, `price_per_session > 0`, `tutor_fee >= 0`, `tutor_fee <= price_per_session`, `session_duration_minutes > 0`.
  - Jika `status <> 'COMPLETED'`: keempat kolom snapshot wajib `NULL`.

Index:
- `lesson_sessions_assignment_id_idx(assignment_id)`
- `lesson_sessions_session_date_idx(session_date)`
- `lesson_sessions_status_idx(status)`

Aturan turunan:

- `institution_fee = price_per_session - tutor_fee` dihitung saat laporan, tidak disimpan.
- Satu sesi les = satu kali les; durasi mengikuti snapshot `session_duration_minutes` dari tarif yang berlaku (default 90 menit).

## 3. Aturan Bisnis

### Penjadwalan

- Sesi dibuat dengan status awal `SCHEDULED` dan belum memiliki snapshot harga/fee.
- Sesi hanya dapat dibuat untuk `student_assignments` yang valid.
- Satu penugasan tidak boleh memiliki sesi dengan tanggal dan jam mulai yang sama (`409`).

### Pencatatan Kehadiran

Status sesi dan efeknya:

| Status | Tagihan Wali Murid | Honor Tutor | Snapshot harga/fee |
| --- | --- | --- | --- |
| `SCHEDULED` | Tidak | Tidak | Tidak ada |
| `COMPLETED` | Ya | Ya | Diisi |
| `ABSENT` | Tidak | Tidak | Tidak ada |
| `CANCELLED` | Tidak | Tidak | Tidak ada |

Aturan transisi dan pencatatan:

- Sesi `SCHEDULED` dapat diubah menjadi `COMPLETED`, `ABSENT`, atau `CANCELLED` oleh tutor yang ditugaskan atau Admin.
- Sesi yang sudah berstatus terminal (`COMPLETED`/`ABSENT`/`CANCELLED`) hanya dapat dikoreksi oleh Admin. Tutor tidak dapat mengubah sesi yang sudah tercatat.
- Saat status menjadi `COMPLETED`:
  1. Tentukan jenjang siswa dari `assignment -> registration -> student -> grade -> level`.
  2. Cari tarif yang berlaku pada `session_date` di `education_level_tariffs`: `effective_from <= session_date`, urut `effective_from desc`, ambil satu.
  3. Jika tarif tidak ditemukan → `409`; sesi tidak boleh disimpan sebagai `COMPLETED`.
  4. Simpan snapshot: `tariff_id`, `price_per_session`, `tutor_fee`, `session_duration_minutes`; isi `recorded_by = current user`, `recorded_at = now`.
- Saat status menjadi `ABSENT` atau `CANCELLED`: kosongkan seluruh kolom snapshot (`tariff_id`, `price_per_session`, `tutor_fee`, `session_duration_minutes`); isi `recorded_by` dan `recorded_at`.
- Pencatatan yang menyusul (misalnya sesi tanggal 1 dicatat tanggal 5) tetap menentukan tarif berdasarkan `session_date`, bukan `recorded_at`.
- Mengubah `COMPLETED` menjadi non-`COMPLETED` menghapus snapshot sehingga sesi tidak lagi dihitung.
- Perubahan tarif master setelah sesi `COMPLETED` tidak mengubah snapshot sesi tersebut.
- Penjadwalan ulang hanya untuk status `SCHEDULED` dan mengikuti validasi bentrok jadwal pada penugasan yang sama.

### Tagihan dan Honor

- Tagihan Wali Murid per sesi = `price_per_session` snapshot.
- Honor tutor per sesi = `tutor_fee` snapshot.
- Fee lembaga per sesi = `price_per_session - tutor_fee`.
- Hanya sesi `COMPLETED` yang masuk laporan tagihan dan honor.
- Laporan dikelompokkan berdasarkan rentang `session_date`.

### Hak Akses

- `ADMIN`: melihat seluruh sesi, membuat jadwal, mencatat/mengoreksi kehadiran, melihat seluruh laporan.
- `TUTOR`: hanya sesi dan laporan honor dari `student_assignments` miliknya; dapat membuat sesi dan mencatat kehadiran selama status `SCHEDULED`.
- `PARENT`: hanya dapat melihat sesi dan tagihan anaknya sendiri (read-only).
- Akses data milik pihak lain → `403`/`404` (konsisten dengan modul lain).

## 4. Endpoint

### `POST /assignments/:assignmentId/sessions`

- Akses: `ADMIN`, `TUTOR` (hanya jika assignment miliknya).
- Body: `{ "sessionDate": "YYYY-MM-DD", "startTime": "HH:mm" }`.
- Perilaku: buat sesi `SCHEDULED`; kolom snapshot `NULL`.
- Response `201`: `LessonSession`.
- Error: `400` validasi; `403`; `404` assignment tidak ada; `409` bentrok `(assignment_id, session_date, start_time)`.

### `GET /sessions`

- Akses: `ADMIN`, `TUTOR`, `PARENT` (dibatasi kepemilikan).
- Query: paginasi standar + `assignmentId`, `status`, `dateFrom`, `dateTo`, `studentId`.
- `TUTOR` terfilter assignment miliknya; `PARENT` terfilter siswa miliknya.
- Urutan default: `session_date desc`, `start_time desc`.
- Response `200`: daftar ringkas sesi + paginasi standar.

### `GET /sessions/:id`

- Akses: `ADMIN`, tutor pemilik assignment, `PARENT` pemilik siswa.
- Response `200`: `LessonSession` lengkap dengan `institutionFee` (null untuk non-`COMPLETED`).
- Error: `400`, `403`/`404`.

### `PATCH /sessions/:id/schedule`

- Akses: `ADMIN`, `TUTOR` pemilik assignment.
- Syarat: status `SCHEDULED`.
- Body: `sessionDate` dan/atau `startTime`.
- Response `200`: `LessonSession`.
- Error: `400`, `403`, `404`, `409` status bukan `SCHEDULED` atau bentrok jadwal.

### `PATCH /sessions/:id/attendance`

- Akses: `ADMIN`; `TUTOR` pemilik assignment (hanya dari status `SCHEDULED`).
- Body: `{ "status": "COMPLETED | ABSENT | CANCELLED" }`.
- Perilaku: sesuai aturan transisi dan snapshot di bagian 3.
- Response `200`: `LessonSession`.
- Error: `400`; `403`; `404`; `409` tarif tidak ditemukan atau status terminal diubah oleh tutor.

### `GET /reports/student-billing`

- Akses: `ADMIN`.
- Query: `from` (wajib, `YYYY-MM-DD`), `to` (wajib, `YYYY-MM-DD`, `>= from`), opsional `parentId`, `studentId`; `page`, `limit`.
- Perilaku: agregasi sesi `COMPLETED` dengan `session_date` antara `from` dan `to` (inklusif), dikelompokkan per siswa.
- Response `200`:
  ```json
  {
    "from": "2026-01-01",
    "to": "2026-01-31",
    "data": [
      {
        "studentId": "uuid",
        "studentName": "string",
        "parentId": "uuid",
        "parentName": "string",
        "sessionCount": 8,
        "totalAmount": 280000,
        "totalInstitutionFee": 80000
      }
    ],
    "total": 1,
    "page": 1,
    "limit": 20,
    "totalPages": 1
  }
  ```

### `GET /reports/tutor-honor`

- Akses: `ADMIN`, `TUTOR` (hanya miliknya).
- Query: `from` (wajib), `to` (wajib), opsional `tutorId` (hanya Admin), `page`, `limit`.
- Perilaku: agregasi sesi `COMPLETED` dikelompokkan per tutor.
- Response `200`:
  ```json
  {
    "from": "2026-01-01",
    "to": "2026-01-31",
    "data": [
      {
        "tutorId": "uuid",
        "tutorName": "string",
        "sessionCount": 12,
        "totalTutorFee": 300000
      }
    ],
    "total": 1,
    "page": 1,
    "limit": 20,
    "totalPages": 1
  }
  ```

### `GET /reports/my-billing`

- Akses: `PARENT`.
- Query: `from` (wajib), `to` (wajib), opsional `studentId` (harus anak sendiri); `page`, `limit`.
- Perilaku: agregasi sesi `COMPLETED` untuk siswa milik Wali Murid yang login, dikelompokkan per siswa.
- Response `200`: bentuk sama dengan `GET /reports/student-billing` (tanpa `totalInstitutionFee`).

## 5. Bentuk Response

```ts
LessonSession {
  id: string;
  assignmentId: string;
  studentId: string;
  studentName: string;
  tutorId: string;
  tutorName: string;
  sessionDate: string;
  startTime: string;
  status: 'SCHEDULED' | 'COMPLETED' | 'ABSENT' | 'CANCELLED';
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

- Tarif master berasal dari `education_level_tariffs` (modul Master Data & Tarif).
- Sesi terikat pada `student_assignments` (modul Pencocokan & Tawaran).
- Level siswa berasal dari pendaftaran siswa (modul Pendaftaran Siswa).

## 7. Test yang Disyaratkan

- Sesi `COMPLETED` menyimpan snapshot tarif sesuai `session_date`.
- Pencatatan menyusul tetap memakai tarif pada `session_date`, bukan tanggal input.
- Perubahan tarif master tidak mengubah sesi `COMPLETED` lama, tetapi memengaruhi sesi yang belum `COMPLETED` pada tanggal setelah `effective_from`.
- `ABSENT`/`CANCELLED` tidak memiliki snapshot dan tidak muncul di laporan tagihan/honor.
- Mengubah `COMPLETED` menjadi `ABSENT` menghapus snapshot dan mengeluarkan sesi dari laporan.
- Tutor tidak dapat mengubah sesi terminal; Admin dapat mengoreksi.
- Laporan hanya menghitung sesi `COMPLETED` dan rentang tanggal inklusif.
- Akses tutor dan wali murid dibatasi pada data miliknya.
- Sesi tanpa tarif berlaku gagal disimpan sebagai `COMPLETED` (`409`).
