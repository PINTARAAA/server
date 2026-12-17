# 06 — Pencocokan & Tawaran Tutor

**Status:** Planned
**Fase:** 4
**Rujukan PRD:** Bagian 7

## 1. Ruang Lingkup

- Mencari kandidat tutor untuk pendaftaran siswa berstatus `VERIFIED`.
- Kriteria: mapel, jenjang, ketersediaan waktu, dan jarak.
- Admin mengirim tawaran kepada satu tutor.
- Tutor menerima atau menolak tawaran.
- Penerimaan tawaran membuat penugasan siswa ↔ tutor.
- Penolakan menutup tawaran dan Admin dapat menawarkan ke tutor lain.

## 2. Data Model

### Enum

- `offer_status`: `PENDING`, `ACCEPTED`, `REJECTED`

### Tabel `tutor_offers`

| Kolom | Tipe | Aturan |
| --- | --- | --- |
| `id` | uuid | PK, default random |
| `registration_id` | uuid | Not null, FK `student_registrations.id`, restrict |
| `tutor_id` | uuid | Not null, FK `users.id`, restrict |
| `offered_by` | uuid | Not null, FK `users.id`, restrict |
| `status` | `offer_status` | Not null, default `PENDING` |
| `responded_at` | timestamptz | Nullable |
| `created_at` | timestamptz | Not null, default now |
| `updated_at` | timestamptz | Not null, default now |

Index:
- `tutor_offers_registration_id_idx(registration_id)`
- `tutor_offers_tutor_id_idx(tutor_id)`
- partial unique index `tutor_offers_one_pending_per_registration` pada `registration_id` dengan kondisi `status = 'PENDING'`; memastikan hanya ada satu tawaran menunggu per pendaftaran.

Aturan: tutor yang sama tidak boleh ditawari pendaftaran yang sama lebih dari sekali? Tidak dibatasi oleh skema; validasi aplikasi menolak duplikasi tawaran untuk `(registration_id, tutor_id)` agar riwayat tidak berulang.

### Tabel `student_assignments`

| Kolom | Tipe | Aturan |
| --- | --- | --- |
| `id` | uuid | PK, default random |
| `registration_id` | uuid | Not null, unique, FK `student_registrations.id`, restrict |
| `tutor_id` | uuid | Not null, FK `users.id`, restrict |
| `accepted_offer_id` | uuid | Not null, unique, FK `tutor_offers.id`, restrict |
| `assigned_at` | timestamptz | Not null, default now |
| `created_at` | timestamptz | Not null, default now |
| `updated_at` | timestamptz | Not null, default now |

Index: `student_assignments_tutor_id_idx(tutor_id)`.

Aturan:

- Satu pendaftaran hanya memiliki satu penugasan (unique `registration_id`).
- Penugasan hanya dibuat saat tutor menerima tawaran.
- Penugasan tidak menyimpan harga/fee; nilai uang ditentukan per sesi les (lihat modul Sesi Les).

## 3. Aturan Pencocokan Kandidat

Kandidat dihitung untuk pendaftaran berstatus `VERIFIED` yang belum memiliki `student_assignments`.

Seorang tutor menjadi kandidat jika memenuhi seluruh syarat berikut:

1. `users.role = TUTOR` dan `users.status = ACTIVE`.
2. **Mapel dan jenjang**: tutor memiliki pasangan `(subject_id, level_id)` di `tutor_subjects` untuk **setiap** mapel yang diminta pendaftaran, dengan `level_id` sama dengan jenjang siswa (`student.grade -> grades.level_id`).
3. **Ketersediaan waktu**: tutor memiliki minimal satu slot `tutor_availabilities` yang beririsan dengan slot preferensi siswa. Syarat minimum: jumlah slot preferensi siswa yang memiliki irisan minimal `sessions_per_week`; jika slot preferensi lebih sedikit dari `sessions_per_week`, gunakan seluruh slot preferensi.
4. **Lokasi**: `tutor_profiles.latitude` dan `longitude` terisi, serta koordinat siswa terisi. Tutor tanpa koordinat dikecualikan.
5. Jika query `maxDistanceKm` dikirim, jarak tutor ke siswa <= `maxDistanceKm`.

Perhitungan jarak: Haversine antara koordinat tutor dan koordinat siswa, dalam kilometer, dibulatkan 2 desimal untuk tampilan.

Urutan kandidat: jarak terdekat, lalu nama tutor ascending.

## 4. Aturan Tawaran

- Tawaran hanya dapat dibuat untuk pendaftaran `VERIFIED` yang belum memiliki penugasan dan belum memiliki tawaran `PENDING`.
- Tutor yang ditawari harus user role `TUTOR` berstatus `ACTIVE`.
- Admin sebaiknya memilih dari kandidat; validasi minimal memastikan tutor valid dan aktif. Pilihan manual di luar daftar kandidat diperbolehkan bila tutor valid.
- Tutor hanya dapat merespons tawaran miliknya sendiri dan hanya saat status `PENDING`.
- **Menerima**:
  - Status tawaran menjadi `ACCEPTED`, `responded_at = now`.
  - Dalam transaksi yang sama, buat `student_assignments` dengan `accepted_offer_id` tawaran tersebut.
  - Jika pendaftaran sudah memiliki penugasan → `409`.
- **Menolak**:
  - Status tawaran menjadi `REJECTED`, `responded_at = now`.
  - Tidak membuat penugasan; pendaftaran tetap `VERIFIED` sehingga Admin dapat membuat tawaran baru.
- Tawaran yang sudah `ACCEPTED`/`REJECTED` tidak dapat diubah lagi (`409`).
- Jika tutor menerima, tawaran `PENDING` lain untuk pendaftaran yang sama tidak mungkin ada karena partial unique index.

## 5. Endpoint

### `GET /registrations/:id/candidates`

- Akses: `ADMIN`.
- Query:
  - `maxDistanceKm`: number opsional, >= 0.
  - `limit`: integer opsional, default 20, maks 100.
- Syarat: pendaftaran ada dan berstatus `VERIFIED`.
- Response `200`:
  ```json
  {
    "data": [
      {
        "tutorId": "uuid",
        "name": "string",
        "distanceKm": 2.35,
        "matchedSubjects": [{ "subjectId": "uuid", "name": "string" }],
        "matchedSlotCount": 4,
        "availability": [{ "dayOfWeek": 1, "startTime": "15:00", "endTime": "18:00" }]
      }
    ]
  }
  ```
- Error: `400`, `404` pendaftaran tidak ada; `409` pendaftaran belum `VERIFIED` (atau sudah memiliki penugasan).

### `POST /registrations/:id/offers`

- Akses: `ADMIN`.
- Body: `{ "tutorId": "uuid" }`.
- Perilaku: validasi syarat tawaran, insert `tutor_offers` dengan `offered_by = current user`, status `PENDING`.
- Response `201`: `TutorOfferDetail`.
- Error: `400`; `404` pendaftaran/tutor tidak ada; `409` pendaftaran belum `VERIFIED`, sudah punya penugasan, sudah ada tawaran `PENDING`, atau tutor sudah pernah ditawari untuk pendaftaran ini.

### `GET /offers`

- Akses: `TUTOR` (hanya miliknya), `ADMIN` (semua).
- Query: paginasi standar + `status` (`PENDING`/`ACCEPTED`/`REJECTED`).
- `TUTOR` otomatis terfilter `tutor_id = user.id`.
- Urutan default: `created_at desc`.
- Response `200`: daftar ringkas tawaran + paginasi standar.

### `GET /offers/:id`

- Akses: `TUTOR` (pemilik), `ADMIN`.
- Response `200`: `TutorOfferDetail` termasuk ringkasan siswa, mapel, jadwal, dan lokasi.
- Error: `400`, `403`/`404`.

### `POST /offers/:id/accept`

- Akses: `TUTOR` (pemilik).
- Body: tidak ada.
- Syarat: status `PENDING`, pendaftaran masih `VERIFIED`, belum ada penugasan.
- Perilaku: transaksi update tawaran + insert `student_assignments`.
- Response `200`: `TutorOfferDetail` dengan status `ACCEPTED` dan `assignmentId`.
- Error: `400`, `403`/`404`, `409` status bukan `PENDING` atau pendaftaran sudah ditugaskan.

### `POST /offers/:id/reject`

- Akses: `TUTOR` (pemilik).
- Body: tidak ada.
- Syarat: status `PENDING`.
- Perilaku: update status `REJECTED`, `responded_at = now`.
- Response `200`: `TutorOfferDetail` dengan status `REJECTED`.
- Error: `400`, `403`/`404`, `409`.

## 6. Bentuk Response

```ts
OfferSummary {
  id: string;
  registrationId: string;
  tutorId: string;
  status: 'PENDING' | 'ACCEPTED' | 'REJECTED';
  respondedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

TutorOfferDetail extends OfferSummary {
  student: { id: string; name: string; gradeName: string; levelName: string };
  subjects: Array<{ id: string; name: string }>;
  scheduleSlots: Array<{ dayOfWeek: number; startTime: string; endTime: string }>;
  location: { address: string; latitude: number; longitude: number };
  assignmentId?: string;
}
```

## 7. Dampak ke Modul Lain

- `student_assignments` menjadi basis pembuatan sesi les dan absensi.
- Perubahan status akun tutor menjadi `SUSPENDED` harus mencegah tutor menerima tawaran (ditolak `403`/`409`) dan mengeluarkan dari kandidat.

## 8. Test yang Disyaratkan

- Kandidat hanya tutor aktif yang memenuhi semua mapel, jenjang, ketersediaan, dan koordinat.
- Filter jarak dan urutan kandidat.
- Hanya satu tawaran `PENDING` per pendaftaran (constraint + validasi).
- Tutor tidak dapat merespons tawaran tutor lain.
- Accept membuat penugasan secara atomik dan menolak bila sudah ditugaskan.
- Reject memungkinkan Admin menawarkan ke tutor lain.
- Tawaran non-`PENDING` tidak dapat diubah.
- Akses `PARENT` ditolak.
