# 12 — Data Siswa

**Status:** Implemented
**Fase:** 2
**Rujukan PRD:** Bagian 5, 7, 9, 10, dan 13

Dokumen ini menetapkan pemisahan **data siswa** dari **pendaftaran siswa**. Profil siswa menjadi entitas mandiri yang dapat dikelola lewat menu Wali Murid (**Anak Saya**) dan Admin (**Data Siswa**), sedangkan form pendaftaran memilih siswa lama atau membuat siswa baru.

## 1. Ruang Lingkup

- CRUD profil siswa mandiri melalui `/students` (tanpa selalu membuat pendaftaran).
- Wali Murid hanya dapat melihat dan mengubah profil anak miliknya; Admin dapat melihat dan mengubah seluruh profil siswa.
- Wali Murid dapat membuat profil anak mandiri, lalu memilihnya saat membuat pendaftaran.
- Form pendaftaran mendukung dua mode:
  - **Anak Terdaftar**: memilih `studentId` yang sudah ada.
  - **Anak Baru**: membuat profil siswa + pendaftaran dalam satu transaksi.
- Satu siswa dapat memiliki **banyak pendaftaran** sepanjang waktu (riwayat pendaftaran).
- Perubahan kelas dalam jenjang yang sama dapat dilakukan Wali Murid atau Admin secara langsung.
- Perubahan **jenjang** (misalnya SD → SMP) setelah siswa memiliki pendaftaran `VERIFIED` hanya dapat dilakukan Admin.
- Perubahan jenjang oleh Admin menampilkan dampak terlebih dahulu, lalu otomatis menghentikan seluruh jadwal rutin aktif siswa melalui adjustment `TERMINATION` efektif pada tanggal perubahan.
- Snapshot jenjang sesi les (`lesson_sessions.student_level_id`) menjaga sesi `PENDING_VERIFICATION`/`COMPLETED` tetap valid meskipun jenjang siswa berubah.

### Di luar ruang lingkup

- Permohonan perubahan jenjang oleh Wali Murid setelah les aktif; Wali Murid diarahkan menghubungi Admin.
- Penghapusan siswa atau pemindahan hak asuh siswa ke Wali Murid lain.
- Perubahan `parent_id` melalui endpoint profil siswa.
- Penggantian tutor/media pelajaran otomatis; setelah jadwal dihentikan, Admin memplot ulang tutor melalui alur matching/tawaran yang sudah ada.

## 2. Data Model

### Perubahan tabel existing

#### `students`

Tidak ada perubahan kolom. Relasi menjadi eksplisit:

- Satu baris `students` = satu siswa; terhubung ke tepat satu `users` dengan role `PARENT` melalui `parent_id`.
- Satu siswa dapat memiliki **banyak** baris `student_registrations`.

#### `student_registrations`

| Kolom | Perubahan |
| --- | --- |
| `student_id` | Hapus constraint `UNIQUE`; tetap `NOT NULL` FK `students.id` (`restrict`). Tambah index non-unik `student_registrations_student_id_idx(student_id)`. |

Aturan: satu siswa dapat memiliki banyak pendaftaran dengan status berbeda/berulang waktu; tidak ada pembatasan duplikasi status `PENDING` pada tahap ini.

#### `lesson_sessions`

| Kolom | Tipe | Aturan |
| --- | --- | --- |
| `student_level_id` | uuid | Not null, FK `education_levels.id`, `onDelete: restrict`; snapshot jenjang siswa saat absensi dicatat |

- Diisi dari `student -> grade -> level` pada saat record sesi dibuat (`POST /schedule-slots/:slotId/attendance`), untuk semua status sesi baru.
- Data lama di-backfill dari jenjang siswa pada saat migrasi; setelah backfill kolom menjadi `NOT NULL`.
- Dipakai untuk resolve tarif saat sesi `PENDING_VERIFICATION` diverifikasi menjadi `COMPLETED`; perubahan jenjang siswa setelah tanggal absensi tidak mengubah snapshot ini.
- Snapshot tarif (`tariff_id`, `price_per_session`, `tutor_fee`, `session_duration_minutes`) tetap hanya diisi saat sesi menjadi `COMPLETED`.

#### `tutor_offers`

| Kolom / Enum | Perubahan |
| --- | --- |
| `offer_status` | Tambah nilai `CANCELLED` |
| `status` | `CANCELLED` berarti tawaran `PENDING` dibatalkan sistem karena perubahan jenjang siswa; `responded_at` tetap null |

- Tawaran `CANCELLED` bersifat terminal dan tidak dapat direspons Tutor.
- Partial unique `tutor_offers_one_pending_per_slot` hanya berlaku untuk `status = 'PENDING'`, sehingga slot bebas ditawari ulang setelah tawaran dibatalkan.
- Aturan duplikasi `(registration_slot_id, tutor_id)` tetap berlaku seperti SPEC 06.

#### `schedule_slot_adjustments`

| Kolom / Enum | Perubahan |
| --- | --- |
| `slot_adjustment_source` | Enum baru: `LESSON_REQUEST`, `STUDENT_LEVEL_CHANGE`; default `LESSON_REQUEST` |
| `source` | Kolom baru `slot_adjustment_source` not null default `LESSON_REQUEST` |
| `request_id` | Ubah menjadi nullable, tetap unique, FK `lesson_requests.id` (`restrict`) |

Constraint:

- `source = 'LESSON_REQUEST'` → `request_id IS NOT NULL`.
- `source = 'STUDENT_LEVEL_CHANGE'` → `request_id IS NULL`.
- `kind = 'TERMINATION'` untuk adjustment otomatis perubahan jenjang.
- Data lama di-backfill `source = 'LESSON_REQUEST'`.

#### `activity_action`

Tambah nilai:

- `STUDENT_CREATED`
- `STUDENT_UPDATED`
- `STUDENT_LEVEL_CHANGED`
- `TUTOR_OFFER_CANCELLED`

#### `activity_logs`

Tidak ada perubahan kolom. Perubahan jenjang dan efeknya dicatat dengan `entity_type` sesuai entitas (`STUDENT`, `SCHEDULE_SLOT_ADJUSTMENT`, `TUTOR_OFFER`, `LESSON_REQUEST`) serta `student_id`/`schedule_slot_id` terkait.

## 3. Aturan Bisnis

### 3.1 Kepemilikan dan Hak Akses

| Aksi | `PARENT` | `ADMIN` | `TUTOR` |
| --- | --- | --- | --- |
| List/detail siswa | Hanya `students.parent_id = user.id` | Semua | `403` |
| Buat siswa mandiri | `parent_id = user.id` | Wajib `parentId` user `PARENT` aktif | `403` |
| Ubah profil siswa | Hanya anak sendiri | Semua | `403` |
| Ubah `gradeId` beda jenjang | Hanya jika siswa belum punya pendaftaran `VERIFIED` | Selalu boleh dengan prosedur 3.4 | `403` |
| Preview dampak perubahan jenjang | Anak sendiri dan eligible | Semua | `403` |

- Akses `PARENT` ke siswa milik Wali Murid lain → `404`.
- `parentId` tidak dapat diubah melalui `PATCH /students/:id`.

### 3.2 Profil Siswa

- Field profil siswa sama dengan `StudentDto` pada pendaftaran: `name`, `gender`, `birthDate`, `schoolName`, `gradeId`, `address`, `latitude`, `longitude`, `identityNotes`.
- Membuat siswa mandiri tidak membuat `student_registrations`.
- Wali Murid dapat mengubah profil non-jenjang anaknya kapan saja, termasuk setelah siswa memiliki pendaftaran `VERIFIED` (nama, sekolah, alamat/koordinat, catatan identitas, dsb.).
- Perubahan lokasi siswa hanya memengaruhi perhitungan kandidat/matching berikutnya; jadwal dan sesi yang sudah ada tidak berhenti.
- Perubahan kelas dalam jenjang yang sama (`grades.level_id` tidak berubah):
  - Boleh dilakukan Wali Murid maupun Admin kapan saja.
  - Tidak menghentikan jadwal rutin aktif dan tidak mengubah snapshot sesi.
- Perubahan jenjang (`grades.level_id` berubah) mengikuti aturan 3.3 dan 3.4.

### 3.3 Validasi Perubahan `gradeId`

Berlaku untuk `PATCH /students/:id` bila `gradeId` dikirim dan berubah:

1. `gradeId` harus ada; jenjang baru diambil dari `grades.level_id`.
2. Tarif aktif jenjang baru (`education_level_tariffs.effective_from <= hari ini`, urut terbaru) harus tersedia; durasi `sessionDurationMinutes` dipakai untuk menghitung ulang slot.
3. Untuk setiap pendaftaran siswa berstatus `PENDING` atau `VERIFIED`:
   - Seluruh mapel pada setiap `registration_schedule_slots` harus tersedia untuk jenjang baru di `subject_levels`.
   - Hitung ulang `end_time` seluruh slot memakai durasi jenjang baru.
   - Slot yang melewati 24:00 atau menjadi overlap pada hari yang sama ditolak.
4. Jika salah satu validasi gagal → `400`/`409`; **tidak ada** perubahan siswa, slot, adjustment, offer, maupun permohonan yang disimpan.
5. Pendaftaran `REJECTED` tidak divalidasi saat edit profil; validasi slot dilakukan saat resubmit (SPEC 04).

Validasi dan update slot dilakukan atomik dalam transaksi yang sama dengan update `students`.

### 3.4 Perubahan Jenjang oleh Admin (auto-stop jadwal)

Perubahan jenjang (`grades.level_id` baru berbeda dari jenjang saat ini) oleh Admin:

#### 3.4.1 Preview dampak (wajib ditampilkan sebelum konfirmasi)

- Frontend memanggil `GET /students/:id/level-change-impact?gradeId=...` sebelum `PATCH`.
- Response berisi jumlah dampak:
  - `activeScheduleCount`: slot jadwal rutin aktif milik siswa yang akan dihentikan;
  - `pendingOfferCount`: tawaran tutor `PENDING` pada slot pendaftaran siswa `VERIFIED` yang akan dibatalkan;
  - `pendingRequestCount`: permohonan pending pada slot yang akan dihentikan;
  - `levelChanged`, `currentLevelId`, `newLevelId`.
- UI wajib menampilkan alert konfirmasi yang menjelaskan bahwa semua jadwal tutor aktif akan otomatis dihentikan, tawaran pending dibatalkan, dan tutor perlu diplot ulang untuk jenjang baru.

#### 3.4.2 Efek dalam satu transaksi saat `PATCH /students/:id`

Urutan eksekusi:

1. Validasi profil dan validasi jenjang/slot sesuai 3.3.
2. Untuk setiap pendaftaran siswa berstatus `VERIFIED`:
   - Ambil seluruh `lesson_schedule_slots` yang jadwalnya masih aktif (`lesson_schedules.is_active = true` dan `lesson_schedule_slots.is_active = true`) dan belum terterminasi efektif (`tidak ada TERMINATION ACTIVE dengan effective_from <= hari ini`).
   - Buat adjustment `TERMINATION` aktif efektif **hari ini** (`effective_from = hari ini`, `effective_to = null`, `source = 'STUDENT_LEVEL_CHANGE'`, `request_id = null`) untuk setiap slot yang terkena.
   - Jika slot sudah memiliki adjustment `TERMINATION` aktif dengan `effective_from` di masa depan, majukan `effective_from` ke hari ini.
   - Tangani adjustment aktif lain pada slot yang sama seperti persetujuan `TERMINATION` (SPEC 09): adjustment yang mulai pada/setelah hari ini menjadi `CANCELLED`; adjustment yang melintasi hari ini dipangkas `effective_to = kemarin`.
   - Isi `tutor_offers.superseded_at = now` pada accepted offer yang terhubung ke setiap `lesson_schedule_slots` yang dihentikan; accepted offer lama tetap tersimpan sebagai riwayat.
   - Batalkan seluruh tawaran `PENDING` pada `registration_schedule_slots` milik pendaftaran `VERIFIED` siswa tersebut: ubah `status = 'CANCELLED'`, `updated_at = now`.
   - Batalkan seluruh `lesson_requests` berstatus `PENDING_RESPONSE`/`PENDING_ADMIN` pada slot yang dihentikan: ubah `status = 'CANCELLED'`, `resolved_by = admin`, `resolved_at = now`, `resolution_note = 'Dibatalkan otomatis karena perubahan jenjang siswa'`.
   - Validasi dan hitung ulang `registration_schedule_slots.end_time` untuk seluruh slot pendaftaran siswa sesuai jenjang baru.
3. Update `students` (`gradeId` dan field lain yang dikirim).
4. Catat activity log:
   - `STUDENT_LEVEL_CHANGED` untuk siswa;
   - `ADJUSTMENT_CREATED`/`ADJUSTMENT_CANCELLED`/`ADJUSTMENT_UPDATED` untuk efek jadwal;
   - `TUTOR_OFFER_SUPERSEDED` untuk accepted offer dan `TUTOR_OFFER_CANCELLED` untuk tawaran pending;
   - `REQUEST_CANCELLED` untuk permohonan pending yang ditutup.
5. Jika satu langkah gagal, seluruh transaksi di-rollback.

Setelah sukses:

- Admin dapat memplot ulang tutor untuk jenjang baru melalui alur matching & tawaran yang sudah ada.
- Slot lama tetap tersimpan sebagai riwayat dan terblokir oleh adjustment `TERMINATION`; riwayat sesi tidak dihapus.
- Sesi `COMPLETED` sebelum perubahan tidak berubah (snapshot tarif/honor tetap).
- Sesi `PENDING_VERIFICATION` sebelum perubahan tetap dapat diverifikasi memakai snapshot jenjang lama (`lesson_sessions.student_level_id`) dan tarif jenjang lama.
- Absensi pada tanggal perubahan dan seterusnya untuk jadwal lama ditolak karena `TERMINATION` aktif.

### 3.5 Perubahan Jenjang oleh Wali Murid

- Jika siswa **belum memiliki pendaftaran `VERIFIED`**:
  - Wali Murid boleh mengubah `gradeId` ke jenjang mana pun selama validasi 3.3 lolos.
  - Tidak ada jadwal rutin yang dihentikan karena belum ada les aktif.
- Jika siswa **sudah memiliki minimal satu pendaftaran `VERIFIED`** dan jenjang baru berbeda:
  - `PATCH` oleh Wali Murid ditolak `409` dengan pesan bahwa perubahan jenjang siswa aktif hanya dapat dilakukan Admin.
  - Wali Murid tetap dapat mengubah field profil non-jenjang dan kenaikan kelas dalam jenjang yang sama.

### 3.6 Daftar Anak & Riwayat Pendaftaran

- `GET /students` untuk `PARENT` menampilkan anak miliknya; untuk `ADMIN` menampilkan semua siswa.
- `GET /students/:id` menampilkan profil lengkap, data wali, dan riwayat pendaftaran siswa (`registrations`) terurut terbaru.
- `latestRegistration`/riwayat dipakai menu **Anak Saya** dan **Data Siswa** untuk menampilkan status pendaftaran terakhir dan tautan ke detail pendaftaran.

## 4. Endpoint

Semua endpoint membutuhkan access token valid. `TUTOR` mendapat `403`.

### `GET /students`

- Akses: `PARENT` (anak sendiri), `ADMIN` (semua).
- Query: `page` (default 1), `limit` (1–100, default 20), `search` (nama siswa/sekolah), `gradeId` (opsional), `sortBy` (`name`, `createdAt`, `updatedAt`; default `name`), `sortOrder` (`asc`/`desc`; default `asc`).
- Response `200`: envelope paginasi dengan item `StudentSummary`:
  ```ts
  StudentSummary {
    id: string;
    parentId: string;
    parentName: string;
    name: string;
    gender: 'MALE' | 'FEMALE';
    birthDate: string;
    schoolName: string;
    gradeId: string;
    gradeName: string;
    levelId: string;
    levelCode: string;
    levelName: string;
    address: string;
    latitude: number;
    longitude: number;
    identityNotes: string | null;
    registrationCount: number;
    latestRegistration: {
      id: string;
      status: 'PENDING' | 'VERIFIED' | 'REJECTED';
      submittedAt: string;
    } | null;
    createdAt: string;
    updatedAt: string;
  }
  ```
- Error: `400` query tidak valid, `403` role tidak diizinkan.

### `GET /students/:id`

- Akses: `PARENT` pemilik, `ADMIN`.
- Response `200`: `StudentDetail` = data `StudentSummary` tanpa `registrationCount`/`latestRegistration` diganti `parent` dan `registrations`:
  ```ts
  StudentDetail {
    ...profil siswa dan grade/level seperti StudentSummary;
    parent: {
      id: string;
      name: string;
      email: string | null;
      phone: string | null;
    };
    registrations: Array<{
      id: string;
      status: 'PENDING' | 'VERIFIED' | 'REJECTED';
      workflowStatus: 'PENDING_VERIFICATION' | 'TUTOR_OFFERING' | 'COMPLETED' | 'REJECTED';
      sessionsPerWeek: number;
      submittedAt: string;
      reviewedAt: string | null;
      createdAt: string;
      updatedAt: string;
    }>;
  }
  ```
- `registrations` terurut `createdAt desc`.
- Error: `404` tidak ditemukan/bukan milik Wali Murid; `403` role tidak diizinkan.

### `POST /students`

- Akses: `PARENT`, `ADMIN`.
- Body:
  ```json
  {
    "parentId": "uuid (wajib untuk ADMIN; diabaikan untuk PARENT)",
    "name": "string 2-120",
    "gender": "MALE | FEMALE",
    "birthDate": "YYYY-MM-DD",
    "schoolName": "string 1-160",
    "gradeId": "uuid",
    "address": "string",
    "latitude": -7.123456,
    "longitude": 110.123456,
    "identityNotes": "string opsional"
  }
  ```
- Perilaku:
  - `PARENT`: `parent_id = user.id`.
  - `ADMIN`: wajib `parentId` user role `PARENT` aktif; user tidak ada → `404`, bukan PARENT/tidak aktif → `400`.
  - `gradeId` harus ada; validasi koordinat dan field sama dengan profil siswa.
  - Insert `students`; tidak insert pendaftaran.
  - Activity log `STUDENT_CREATED`.
- Response `201`: `StudentDetail`.
- Error: `400`, `403`, `404` (grade/parent tidak ada).

### `PATCH /students/:id`

- Akses: `PARENT` pemilik, `ADMIN`.
- Body: sebagian field yang sama dengan `POST /students` (tanpa `parentId`). Minimal satu field dikirim.
- Perilaku:
  - Update field profil yang dikirim.
  - Jika `gradeId` berubah: jalankan validasi 3.3.
  - Jika jenjang berubah dan pelaku `PARENT` serta siswa punya pendaftaran `VERIFIED` → `409`.
  - Jika jenjang berubah dan pelaku `ADMIN`: jalankan efek auto-stop 3.4.2 dalam transaksi yang sama.
  - Activity log `STUDENT_UPDATED`, ditambah `STUDENT_LEVEL_CHANGED` bila jenjang berubah.
- Response `200`: `StudentDetail`.
- Error: `400` data/validasi slot gagal; `403` role; `404` tidak ditemukan/bukan milik Wali Murid; `409` perubahan jenjang oleh Wali Murid pada siswa aktif atau tarif jenjang baru belum tersedia.

### `GET /students/:id/level-change-impact`

- Akses: `PARENT` pemilik (hanya bila eligible), `ADMIN`.
- Query: `gradeId` wajib UUID.
- Perilaku:
  - Mengembalikan dampak bila `gradeId` memiliki jenjang berbeda dari jenjang siswa saat ini.
  - Jika jenjang sama: `levelChanged = false` dan semua count `0`.
  - `activeScheduleCount`: jumlah `lesson_schedule_slots` aktif dari seluruh pendaftaran `VERIFIED` siswa yang belum terterminasi efektif hari ini.
  - `pendingOfferCount`: jumlah `tutor_offers` berstatus `PENDING` pada slot pendaftaran siswa `VERIFIED`.
  - `pendingRequestCount`: jumlah `lesson_requests` berstatus `PENDING_RESPONSE`/`PENDING_ADMIN` pada slot yang akan dihentikan.
- Response `200`:
  ```ts
  {
    currentGradeId: string,
    currentLevelId: string,
    newGradeId: string,
    newLevelId: string,
    levelChanged: boolean,
    activeScheduleCount: number,
    pendingOfferCount: number,
    pendingRequestCount: number
  }
  ```
- Error: `400`, `403`, `404`, `409` (PARENT tidak eligible mengubah jenjang).

## 5. Dampak ke Modul Lain

- **Pendaftaran (SPEC 04)**: `POST /registrations` menerima `studentId` atau objek `student` (tepat salah satu); satu siswa dapat memiliki banyak pendaftaran; `PATCH /registrations/:id` hanya mengubah `scheduleSlots`.
- **Pencocokan & Tawaran (SPEC 06)**: accepted offer di-supersede dan tawaran `PENDING` dibatalkan saat perubahan jenjang; `offer_status.CANCELLED`; slot dapat ditawari ulang ke tutor lain.
- **Sesi Les (SPEC 07)**: `lesson_sessions.student_level_id` snapshot jenjang saat absensi; verifikasi sesi pending memakai snapshot jenjang tersebut; sesi `COMPLETED` tetap.
- **Permohonan (SPEC 09)**: adjustment `TERMINATION` dapat dibuat sistem dengan `source = 'STUDENT_LEVEL_CHANGE'` dan `request_id = null`; request pending pada slot terdampak dibatalkan otomatis.
- **Billing (SPEC 08)**: tidak ada perubahan skema/aturan; snapshot tarif/honor sesi `COMPLETED` tetap.
- **Activity Log (SPEC 09)**: action siswa/level change dan pembatalan tawaran tercatat.

## 6. Test yang Disyaratkan

- `PARENT` hanya dapat list/detail/ubah siswa miliknya; siswa Wali Murid lain → `404`; `TUTOR` → `403`.
- `ADMIN` dapat membuat siswa untuk `parentId` PARENT aktif; parent tidak ada → `404`; parent bukan PARENT/tidak aktif → `400`.
- `POST /students` membuat profil tanpa pendaftaran; `GET /students` menampilkan `latestRegistration` null dan `registrationCount` 0.
- `GET /students/:id` menampilkan riwayat beberapa pendaftaran untuk siswa yang sama terurut terbaru.
- Mengubah field non-jenjang oleh `PARENT` setelah pendaftaran `VERIFIED` berhasil.
- Kenaikan kelas dalam jenjang yang sama oleh `PARENT`/`ADMIN` tidak membuat adjustment `TERMINATION` dan tidak menghentikan jadwal.
- Perubahan jenjang oleh `PARENT` saat siswa belum punya `VERIFIED` berhasil; saat sudah punya `VERIFIED` → `409`.
- Perubahan jenjang oleh `ADMIN` dengan mapel slot tidak tersedia untuk jenjang baru → `400`/`409` dan seluruh data (siswa, slot, adjustment, offer, request) tidak berubah.
- Perubahan jenjang oleh `ADMIN` dengan durasi baru membuat slot overlap/melewati 24:00 → ditolak dan rollback.
- Perubahan jenjang oleh `ADMIN` sukses:
  - membuat adjustment `TERMINATION` `source = STUDENT_LEVEL_CHANGE` efektif hari ini pada seluruh jadwal rutin aktif siswa;
  - mengisi `superseded_at` accepted offer;
  - membatalkan tawaran `PENDING` menjadi `CANCELLED`;
  - membatalkan `lesson_requests` pending menjadi `CANCELLED` dengan resolution note;
  - menangani adjustment aktif lain seperti persetujuan termination;
  - memperbarui `end_time` slot pendaftaran;
  - mencatat seluruh activity log;
  - absensi sesi pada tanggal perubahan dan sesudahnya ditolak; sesi sebelum tanggal tetap dapat diverifikasi.
- `GET /students/:id/level-change-impact` menghitung jumlah jadwal aktif, tawaran pending, dan permohonan pending dengan benar; jenjang sama menghasilkan `levelChanged = false` dan count 0.
- Tawaran `CANCELLED` tidak dapat di-accept/reject dan membebaskan slot untuk tawaran baru sesuai SPEC 06.
- Setelah perubahan jenjang, Admin dapat membuat tawaran baru untuk slot pendaftaran yang sama; accepted offer lama tetap tersimpan.
- Sesi `PENDING_VERIFICATION` yang dibuat sebelum perubahan jenjang diverifikasi memakai `student_level_id` snapshot (tarif jenjang lama), bukan jenjang siswa baru.
- Sesi `COMPLETED` sebelum perubahan tetap tidak berubah.
- Migrasi mempertahankan data lama: `student_id` non-unik, `student_level_id` ter-backfill, `source = 'LESSON_REQUEST'` untuk adjustment lama.

## 7. File Implementasi yang Direncanakan

- `src/infrastructure/database/schema/enums.ts`
- `src/infrastructure/database/schema/student-registration.ts`
- `src/infrastructure/database/schema/lesson-sessions.ts`
- `src/infrastructure/database/schema/lesson-requests.ts`
- `src/infrastructure/database/schema/tutor-matching.ts`
- `src/infrastructure/database/schema/index.ts`
- `src/infrastructure/database/migrations/<generated>.sql`
- `src/modules/students/students.module.ts`
- `src/modules/students/students.controller.ts`
- `src/modules/students/students.service.ts`
- `src/modules/students/dto/*`
- `src/modules/students/students.spec.ts`
- `src/modules/registrations/*` (penyesuaian payload)
- `src/modules/lesson-sessions/services/lesson-sessions.service.ts` (snapshot jenjang sesi)
- `src/modules/matching/services/offers.service.ts` (status `CANCELLED`)
- `src/modules/lesson-requests/*` (sumber adjustment & activity)
- `src/app.module.ts` (registrasi `StudentsModule`)
- `web-dashboard/src/lib/students.ts`, `web-dashboard/src/lib/schemas/students.ts`, `web-dashboard/src/lib/search.ts`
- `web-dashboard/src/components/students/*`
- `web-dashboard/src/components/registrations/registration-form.tsx`, `location-input.tsx`/form field terkait
- `web-dashboard/src/components/offers/*`, `web-dashboard/src/lib/offers.ts`
- `web-dashboard/src/routes/_authenticated/dashboard/students/*`
- `web-dashboard/src/routes/_authenticated/dashboard/registrations/new.tsx`
- `web-dashboard/src/components/sidebar/app-sidebar.tsx`
