# 06 — Pencocokan & Tawaran Tutor

**Status:** Implemented
**Revisi SPEC 12:** Sudah diimplementasikan (`CANCELLED`, auto supersede/cancel tawaran saat perubahan jenjang).
**Fase:** 4
**Rujukan PRD:** Bagian 7

## 1. Ruang Lingkup

- Setiap slot jadwal rutin mingguan pada pendaftaran siswa berstatus `VERIFIED` dicocokkan dan ditawarkan secara terpisah.
- Menampilkan semua tutor aktif sebagai kandidat untuk sebuah slot, diurutkan berdasarkan kecocokan mapel slot, ketersediaan waktu pada hari/rentang jam slot, jarak, lalu nama.
- Kriteria kecocokan (mapel, jenjang, ketersediaan waktu, dan jarak) menjadi dasar pengurutan dan informasi kecocokan, bukan filter wajib.
- Admin memplot satu slot jadwal ke satu tutor dan mengirim tawaran untuk slot tersebut; tutor aktif mana pun boleh ditawari meskipun tidak memenuhi kriteria kecocokan. Tawaran baru mengirim notifikasi email ke tutor bila alamat email tersedia.
- Satu tawaran hanya berlaku untuk satu slot jadwal. Tawaran `PENDING` untuk slot berbeda pada pendaftaran yang sama diperbolehkan.
- Tutor menerima atau menolak tawaran untuk slot tersebut.
- Penerimaan tawaran mengaktifkan slot tersebut menjadi jadwal rutin milik penugasan siswa ↔ tutor.
- Satu pendaftaran dapat memiliki beberapa penugasan tutor (satu penugasan per pasangan pendaftaran–tutor). Satu tutor dapat menerima lebih dari satu slot dari siswa yang sama; slot-slot tersebut bergabung ke penugasan dan jadwal rutin yang sama.
- Penerimaan tawaran tidak membuat `lesson_sessions`; catatan sesi les baru dibuat saat absensi (lihat modul Sesi Les).
- Penolakan menutup tawaran slot dan Admin dapat memplot slot tersebut ke tutor lain tanpa mengganggu slot lain.
- Slot yang tutornya berhenti mengajar melalui permohonan `TERMINATION` (SPEC 09) dapat ditawarkan ulang kepada tutor pengganti: accepted offer lama ditandai `superseded_at`, lalu Admin membuat tawaran baru untuk `registration_slot_id` yang sama.
- Perubahan jenjang siswa oleh Admin (SPEC 12) menandai seluruh accepted offer pada jadwal rutin aktif siswa sebagai `superseded` dan membatalkan tawaran `PENDING` menjadi `CANCELLED`; slot pendaftaran dapat ditawari ulang kepada tutor lain untuk jenjang baru.

## 2. Data Model

### Enum

- `offer_status`: `PENDING`, `ACCEPTED`, `REJECTED`, `CANCELLED`
  - `CANCELLED`: tawaran `PENDING` dibatalkan sistem, misalnya karena perubahan jenjang siswa (SPEC 12); tidak dapat direspons Tutor.

### Tabel `tutor_offers`

Satu baris mewakili tawaran untuk satu slot jadwal rutin (`registration_schedule_slots`) kepada satu tutor.

| Kolom | Tipe | Aturan |
| --- | --- | --- |
| `id` | uuid | PK, default random |
| `registration_slot_id` | uuid | Not null, FK `registration_schedule_slots.id`, restrict |
| `tutor_id` | uuid | Not null, FK `users.id`, restrict |
| `offered_by` | uuid | Not null, FK `users.id`, restrict |
| `status` | `offer_status` | Not null, default `PENDING`; `CANCELLED` untuk pembatalan sistem |
| `responded_at` | timestamptz | Nullable; tetap null untuk `CANCELLED` |
| `superseded_at` | timestamptz | Nullable; diisi saat accepted offer digantikan karena tutor berhenti mengajar (SPEC 09) atau perubahan jenjang siswa (SPEC 12); null untuk offer normal |
| `created_at` | timestamptz | Not null, default now |
| `updated_at` | timestamptz | Not null, default now |

Index:
- `tutor_offers_registration_slot_id_idx(registration_slot_id)`
- `tutor_offers_tutor_id_idx(tutor_id)`
- partial unique index `tutor_offers_one_pending_per_slot` pada `(registration_slot_id)` dengan kondisi `status = 'PENDING'`; memastikan hanya ada satu tawaran menunggu per slot.
- partial unique index `tutor_offers_one_accepted_per_slot` pada `(registration_slot_id)` dengan kondisi `status = 'ACCEPTED' AND superseded_at IS NULL`; memastikan satu slot hanya memiliki satu accepted offer aktif; accepted offer lama yang sudah `superseded` tetap menjadi riwayat.

Aturan aplikasi:
- Menolak duplikasi tawaran untuk pasangan `(registration_slot_id, tutor_id)` pada status apa pun agar riwayat tidak berulang.
- Menolak tawaran baru untuk slot yang sudah memiliki tawaran `ACCEPTED` yang belum `superseded`/jadwal rutin aktif, kecuali accepted offer lama sudah `superseded` karena tutor berhenti mengajar (SPEC 09) atau perubahan jenjang siswa (SPEC 12).
- `registration_id` tidak disimpan di `tutor_offers`; diambil dari slot saat query/response.

### Tabel `student_assignments`

Satu baris mewakili penugasan siswa ↔ tutor; dapat mencakup lebih dari satu slot jadwal rutin tutor tersebut untuk siswa yang sama.

| Kolom | Tipe | Aturan |
| --- | --- | --- |
| `id` | uuid | PK, default random |
| `registration_id` | uuid | Not null, FK `student_registrations.id`, restrict |
| `tutor_id` | uuid | Not null, FK `users.id`, restrict |
| `assigned_at` | timestamptz | Not null, default now |
| `created_at` | timestamptz | Not null, default now |
| `updated_at` | timestamptz | Not null, default now |

Constraint: unique `(registration_id, tutor_id)`.
Index: `student_assignments_tutor_id_idx(tutor_id)`.

Aturan:
- Satu pendaftaran dapat memiliki beberapa penugasan, tetapi paling banyak satu penugasan per tutor (unique `registration_id, tutor_id`).
- Penugasan dibuat saat tutor pertama kali menerima tawaran untuk pendaftaran tersebut. Jika tutor yang sama menerima slot lain pada pendaftaran yang sama, penugasan yang sudah ada dipakai ulang.
- `accepted_offer_id` tidak disimpan di assignment; hubungan accepted offer ke jadwal rutin disimpan pada `lesson_schedule_slots.accepted_offer_id` (modul Sesi Les).
- Penugasan tidak menyimpan harga/fee; nilai uang ditentukan per catatan sesi les.

## 3. Aturan Kandidat per Slot

Kandidat dihitung untuk satu slot jadwal pada pendaftaran berstatus `VERIFIED`, terlepas dari apakah pendaftaran sudah memiliki penugasan/slot aktif lain.

Semua tutor dengan `users.role = TUTOR` dan `users.status = ACTIVE` ditampilkan sebagai kandidat, termasuk tutor tanpa koordinat. Tutor `SUSPENDED` tidak ditampilkan. Admin dapat memplot slot ke tutor aktif mana pun meskipun tutor tidak memenuhi kriteria kecocokan.

Informasi kecocokan yang dihitung untuk setiap tutor pada slot:

1. **Mapel dan jenjang**: pasangan `(subject_id, level_id)` di `tutor_subjects` dengan `level_id` sama dengan jenjang siswa (`student.grade -> grades.level_id`) dan `subject_id` termasuk mapel slot (`registration_schedule_slot_subjects`). `matchedSubjects` berisi subset mapel slot yang cocok untuk tutor.
2. **Ketersediaan waktu**: slot `tutor_availabilities` yang beririsan dengan slot jadwal siswa (`dayOfWeek` sama dan rentang waktu beririsan dengan `[startTime, endTime)` slot). `isAvailableForSlot = true` bila ada minimal satu irisan; `availability` berisi slot tutor yang beririsan dengan slot siswa.
3. **Lokasi**: jarak Haversine antara koordinat tutor dan siswa dalam kilometer, dibulatkan 2 desimal untuk tampilan. Jika koordinat tutor belum diisi, `distanceKm = null`.
4. Jika query `maxDistanceKm` dikirim, hanya tutor dengan koordinat terisi dan jarak <= `maxDistanceKm` yang ditampilkan.

Urutan kandidat (tingkat kecocokan tertinggi lebih dulu):

1. jumlah `matchedSubjects` terbanyak;
2. `isAvailableForSlot = true` lebih dulu;
3. jarak terdekat (`distanceKm`, null paling akhir);
4. nama tutor ascending.

## 4. Aturan Tawaran

- Tawaran dibuat untuk satu slot jadwal rutin milik pendaftaran `VERIFIED`, dan slot belum memiliki tawaran `ACCEPTED` non-superseded/jadwal rutin aktif. Jika accepted offer lama sudah `superseded` (tutor berhenti mengajar atau perubahan jenjang siswa), tawaran baru untuk tutor lain diperbolehkan.
- Tutor yang ditawari harus user role `TUTOR` berstatus `ACTIVE`.
- Admin dapat memplot slot ke tutor aktif mana pun tanpa harus memenuhi kriteria kecocokan.
- Satu slot hanya boleh memiliki satu tawaran `PENDING`.
- Satu pasangan `(registration_slot_id, tutor_id)` hanya boleh ditawari sekali (status apa pun).
- Tawaran `PENDING` untuk slot berbeda pada pendaftaran yang sama diperbolehkan, termasuk ke tutor yang sama.
- Tutor hanya dapat merespons tawaran miliknya sendiri dan hanya saat status `PENDING`.
- **Menerima**:
  - Status tawaran menjadi `ACCEPTED`, `responded_at = now`.
  - Dalam transaksi yang sama:
    - cari atau buat `student_assignments` untuk `(registration_id, tutor_id)`;
    - cari atau buat `lesson_schedules` untuk assignment tersebut;
    - buat `lesson_schedule_slots` yang menyalin snapshot slot: `registration_slot_id`, `accepted_offer_id`, `day_of_week`, `start_time`, `end_time`, `is_active = true`;
    - salin mapel slot ke `lesson_schedule_slot_subjects`.
  - Tidak membuat `lesson_sessions`.
  - Jika slot sudah memiliki tawaran `ACCEPTED` non-superseded/jadwal rutin aktif → `409`.
  - Accept pada offer baru setelah accepted offer lama `superseded` (karena tutor berhenti mengajar atau perubahan jenjang siswa) membuat/menambah assignment dan jadwal rutin serta `lesson_schedule_slots` baru; slot lama tetap tersimpan dengan adjustment `TERMINATION` dan tidak dihapus.
  - Jika tutor sudah tidak aktif atau pendaftaran tidak lagi `VERIFIED` → `409`.
- **Menolak**:
  - Status tawaran menjadi `REJECTED`, `responded_at = now`.
  - Tidak mengubah assignment/jadwal rutin; slot kembali dapat diplot ke tutor lain.
  - Slot lain pada pendaftaran yang sama tidak terpengaruh.
- Tawaran yang sudah `ACCEPTED`/`REJECTED`/`CANCELLED` tidak dapat diubah lagi (`409`).
- **Dibatalkan sistem (`CANCELLED`)**: tawaran `PENDING` pada slot pendaftaran siswa berstatus `VERIFIED` diubah menjadi `CANCELLED` saat Admin mengubah jenjang siswa (SPEC 12). `responded_at` tetap null; tawaran tidak dapat di-accept/reject; slot bebas ditawari tutor lain sesuai aturan duplikasi `(registration_slot_id, tutor_id)`.
- Tutor yang berubah menjadi `SUSPENDED` tidak dapat menerima tawaran (`409`) dan dikeluarkan dari daftar kandidat.
- Kecocokan mapel/ketersediaan tutor tidak memblokir plotting maupun penerimaan. Bentrok waktu aktual dengan jadwal rutin aktif lain milik tutor yang sama atau siswa tidak boleh terjadi saat aktivasi (`409`).

## 5. Endpoint

### `GET /registrations/:registrationId/schedule-slots/:slotId/candidates`

- Akses: `ADMIN`.
- Syarat: pendaftaran ada dan berstatus `VERIFIED`; slot ada dan milik pendaftaran tersebut.
- Query:
  - `maxDistanceKm`: number opsional, >= 0.
  - `limit`: integer opsional, default 20, maks 100.
- Response `200`:
  ```json
  {
    "data": [
      {
        "tutorId": "uuid",
        "name": "string",
        "distanceKm": 2.35,
        "matchedSubjects": [{ "subjectId": "uuid", "name": "string" }],
        "isAvailableForSlot": true,
        "availability": [{ "dayOfWeek": 1, "startTime": "15:00", "endTime": "18:00" }]
      }
    ]
  }
  ```
  `distanceKm` bernilai `null` bila koordinat tutor belum diisi.
- Error: `400`, `404` pendaftaran/slot tidak ada; `409` pendaftaran belum `VERIFIED`.

### `POST /registrations/:registrationId/schedule-slots/:slotId/offers`

- Akses: `ADMIN`.
- Body: `{ "tutorId": "uuid" }`.
- Perilaku: validasi syarat tawaran slot, insert `tutor_offers` dengan `registration_slot_id = slotId`, `offered_by = current user`, status `PENDING`.
- Response `201`: `TutorOfferDetail`.
- Error: `400`; `404` pendaftaran/slot/tutor tidak ada; `409` pendaftaran belum `VERIFIED`, slot sudah punya tawaran `PENDING`/`ACCEPTED`, tutor tidak aktif, atau tutor sudah pernah ditawari untuk slot ini.

### `GET /offers`

- Akses: `TUTOR` (hanya miliknya), `ADMIN` (semua).
- Query: paginasi standar + `status`, opsional `registrationId`, `registrationSlotId`.
- `TUTOR` otomatis terfilter `tutor_id = user.id`.
- Urutan default: `created_at desc`.
- Response `200`: daftar ringkas tawaran + paginasi standar.

### `GET /offers/:id`

- Akses: `TUTOR` (pemilik), `ADMIN`.
- Response `200`: `TutorOfferDetail` termasuk ringkasan siswa, detail slot jadwal (hari, jam, mapel), dan lokasi.
- Error: `400`, `403`/`404`.

### `POST /offers/:id/accept`

- Akses: `TUTOR` (pemilik).
- Body: tidak ada.
- Syarat: status `PENDING`, pendaftaran masih `VERIFIED`, tutor masih `ACTIVE`, slot belum memiliki tawaran `ACCEPTED`/jadwal rutin aktif.
- Perilaku: transaksi update tawaran + create/reuse assignment + create/reuse `lesson_schedules` + insert `lesson_schedule_slots` snapshot + mapel slot.
- Response `200`: `TutorOfferDetail` dengan status `ACCEPTED`, `assignmentId`, dan `scheduleSlotId`.
- Error: `400`, `403`/`404`, `409` status bukan `PENDING`, slot sudah aktif, tutor suspended, pendaftaran tidak lagi `VERIFIED`, atau bentrok waktu aktual.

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
  registrationSlotId: string;
  tutorId: string;
  status: 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'CANCELLED';
  respondedAt: string | null;
  supersededAt: string | null;
  createdAt: string;
  updatedAt: string;
}

TutorOfferDetail extends OfferSummary {
  student: { id: string; name: string; gradeName: string; levelName: string };
  scheduleSlot: {
    id: string;
    dayOfWeek: number;
    startTime: string;
    endTime: string;
    subjects: Array<{ id: string; name: string }>;
  };
  location: { address: string; latitude: number; longitude: number };
  assignmentId?: string;
  scheduleSlotId?: string;
}
```

## 6a. Visibilitas Wali Murid & Progres

- Wali Murid hanya dapat melihat tutor yang sudah benar-benar diplot (slot memiliki jadwal rutin aktif); offer `PENDING` tidak ditampilkan.
- Status progres pendaftaran diturunkan: `VERIFIED` tanpa semua slot terplot = `TUTOR_OFFERING` (Penawaran Tutor); semua slot memiliki jadwal rutin aktif = `COMPLETED` (Selesai).

## 7. Dampak ke Modul Lain

- Penerimaan tawaran slot membuat/menambah `lesson_schedule_slots` pada jadwal rutin assignment (modul Sesi Les); tidak membuat `lesson_sessions`.
- `student_assignments` menjadi basis jadwal rutin, hak akses tutor, dan catatan sesi les di kemudian hari.
- Perubahan status akun tutor menjadi `SUSPENDED` harus mencegah tutor menerima tawaran (ditolak `403`/`409`) dan mengeluarkan dari kandidat.
- Persetujuan permohonan `TERMINATION` oleh Tutor (SPEC 09) mengisi `superseded_at` pada accepted offer slot tersebut dan mencatat activity `TUTOR_OFFER_SUPERSEDED`; hal ini membuka kembali slot pendaftaran untuk ditawarkan ke tutor pengganti.
- Persetujuan `TERMINATION` oleh Wali Murid tidak mengisi `superseded_at`; slot tidak ditawarkan ulang.
- Perubahan jenjang siswa oleh Admin (SPEC 12) mengisi `superseded_at` pada accepted offer seluruh jadwal rutin aktif siswa dan mengubah tawaran `PENDING` pada slot pendaftaran siswa `VERIFIED` menjadi `CANCELLED` (activity log `TUTOR_OFFER_SUPERSEDED` dan `TUTOR_OFFER_CANCELLED`); slot dapat ditawari ulang ke tutor lain untuk jenjang baru.

## 8. Test yang Disyaratkan

- Semua tutor aktif ditampilkan per slot (termasuk tanpa koordinat bila `maxDistanceKm` tidak dikirim), tutor suspended dikecualikan.
- Urutan kandidat per slot berdasarkan kecocokan mapel slot, ketersediaan slot, jarak, lalu nama; filter `maxDistanceKm` opsional.
- Hanya satu tawaran `PENDING` per slot; duplikasi `(registration_slot_id, tutor_id)` ditolak.
- Tawaran untuk slot berbeda pada pendaftaran yang sama diperbolehkan, termasuk ke tutor yang sama atau saat slot lain sudah aktif.
- Tutor tidak dapat merespons tawaran tutor lain.
- Accept membuat/mereuse assignment dan jadwal rutin secara atomik; tidak membuat `lesson_sessions`; menerima tawaran kedua untuk tutor yang sama menambah slot ke assignment/jadwal yang sama.
- Reject memungkinkan Admin memplot slot yang sama ke tutor lain tanpa mengubah slot lain.
- Tawaran non-`PENDING` tidak dapat diubah; slot yang sudah aktif tidak dapat ditawari lagi.
- Akses `PARENT` ditolak.
- Accepted offer yang sudah `superseded` (tutor berhenti mengajar) tidak menghalangi pembuatan tawaran baru untuk registration slot yang sama ke tutor lain; duplikasi `(registration_slot_id, tutor_id)` tetap ditolak.
- Accept offer pengganti membuat assignment/jadwal rutin/slot baru tanpa menghapus slot lama yang terterminasi; hanya ada satu accepted offer non-superseded per slot.
- Tawaran `CANCELLED` tidak dapat di-accept/reject, tidak dihitung sebagai `PENDING`/accepted aktif, dan membebaskan slot untuk tawaran baru sesuai aturan duplikasi.
- Perubahan jenjang Admin: seluruh accepted offer terdampak terisi `superseded_at`; seluruh tawaran `PENDING` terdampak menjadi `CANCELLED`; tawaran baru untuk slot yang sama setelahnya dapat dibuat dan di-accept.
