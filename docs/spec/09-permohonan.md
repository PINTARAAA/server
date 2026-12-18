# 09 — Permohonan Perubahan Jadwal, Cuti, Berhenti Les & Activity Log

**Status:** Implemented
**Revisi SPEC 12:** Sudah diimplementasikan (`slot_adjustment_source`, `request_id` nullable, auto termination perubahan jenjang, action log baru).
**Fase:** 6
**Rujukan PRD:** Bagian 10

## 1. Ruang Lingkup

1. **Permohonan per slot jadwal rutin**
   - Semua permohonan menargetkan tepat satu `lesson_schedule_slots` yang berasal dari penugasan siswa ↔ tutor aktif.
   - Satu permohonan hanya mengubah satu slot; untuk beberapa slot, pemohon membuat beberapa permohonan.
   - Jenis permohonan:
     - `SCHEDULE_CHANGE`: perubahan hari dan/atau jam **hanya** — dapat `TEMPORARY` (rentang tanggal) atau `PERMANENT` (seterusnya). Jam selesai dihitung otomatis dari durasi slot asal.
     - `LEAVE`: cuti les pada rentang tanggal untuk slot tersebut; tidak ada sesi, tagihan, maupun honor pada tanggal cuti.
     - `LEAVE_CHANGE`: permohonan lanjutan untuk memperpendek (`SHORTEN`) atau membatalkan (`CANCEL`) cuti yang sudah disetujui pada slot yang sama.
     - `TERMINATION`: berhenti les pada slot tersebut. Wali Murid menyebutnya **Berhenti Les**; Tutor menyebutnya **Berhenti Mengajar**. Wajib persetujuan Admin.
   - Selain permohonan, **perubahan jenjang siswa oleh Admin** (SPEC 12) membuat adjustment `TERMINATION` otomatis pada seluruh jadwal rutin aktif siswa efektif tanggal perubahan (`source = 'STUDENT_LEVEL_CHANGE'`, tanpa baris `lesson_requests`), serta membatalkan tawaran pending dan permohonan pending terkait.
2. **Pelaku dan persetujuan**
   - `SCHEDULE_CHANGE`, `LEAVE`, dan `LEAVE_CHANGE` diajukan dan diputuskan oleh Wali Murid dan Tutor (dua pihak) tanpa approval Admin; Admin tetap dapat melihat semua dan mencabut perubahan/cuti yang sudah disetujui tetapi belum mulai.
   - `TERMINATION` diajukan oleh Wali Murid atau Tutor, lalu diputuskan Admin. Pihak lain hanya diberi tahu (terlihat di daftar/detail dan activity log).
   - Pihak lawan dapat **setuju**, **tolak dengan catatan wajib**, atau memberi **opsi jadwal/tanggal lain (counter-offer)**. Pihak lawan yang menerima counter-offer dapat setuju, tolak dengan catatan, atau menawar lagi.
3. **Konflik waktu tidak memblokir**
   - Bentrok jadwal dengan slot lain milik siswa/tutor yang sama atau di luar ketersediaan tutor hanya menjadi **peringatan** pada detail permohonan. Permohonan tetap dapat diajukan dan disetujui.
4. **Activity Log**
   - Semua pengajuan, respons, negosiasi, penolakan, persetujuan, penerapan efek, pencabutan, perubahan cuti, dan efek ke modul lain dicatat sebagai activity log yang bersifat append-only.
5. **Di luar ruang lingkup saat ini**
   - Perubahan mata pelajaran, penggantian tutor melalui permohonan, permohonan gabungan beberapa slot dalam satu request.
   - Notifikasi push. Notifikasi email dikirim untuk aksi permohonan (lihat SPEC 10); permohonan yang kedaluwarsa secara lazy tidak mengirim email. Informasi lengkap tetap tersedia in-app melalui endpoint daftar/detail/activity.
   - Pemindahan sesi yang sudah tercatat; permohonan hanya memengaruhi tanggal yang belum memiliki sesi `PENDING_VERIFICATION`/`COMPLETED`.
   - Pembatalan `TERMINATION` yang sudah disetujui.
   - Perpanjangan cuti; cuti baru dapat dibuat sebagai `LEAVE` baru pada rentang berikutnya.

## 2. Data Model

### Enum

- `lesson_request_type`: `SCHEDULE_CHANGE`, `LEAVE`, `LEAVE_CHANGE`, `TERMINATION`
- `lesson_request_status`: `PENDING_RESPONSE`, `PENDING_ADMIN`, `APPROVED`, `REJECTED`, `CANCELLED`, `EXPIRED`
- `schedule_change_mode`: `TEMPORARY`, `PERMANENT`
- `leave_change_action`: `SHORTEN`, `CANCEL`
- `slot_adjustment_kind`: `TEMPORARY_CHANGE`, `PERMANENT_CHANGE`, `LEAVE`, `TERMINATION`
- `slot_adjustment_status`: `ACTIVE`, `CANCELLED`
- `slot_adjustment_source`: `LESSON_REQUEST`, `STUDENT_LEVEL_CHANGE`
- `activity_actor_role`: `ADMIN`, `TUTOR`, `PARENT`, `SYSTEM`
- `activity_action`:
  - `REQUEST_CREATED`
  - `REQUEST_COUNTER_OFFERED`
  - `REQUEST_ACCEPTED`
  - `REQUEST_REJECTED`
  - `REQUEST_CANCELLED`
  - `REQUEST_EXPIRED`
  - `REQUEST_ADMIN_APPROVED`
  - `REQUEST_ADMIN_REJECTED`
  - `REQUEST_REVOKED`
  - `ADJUSTMENT_CREATED`
  - `ADJUSTMENT_UPDATED`
  - `ADJUSTMENT_CANCELLED`
  - `TUTOR_OFFER_SUPERSEDED`
  - `TUTOR_OFFER_CANCELLED`
  - `STUDENT_CREATED`
  - `STUDENT_UPDATED`
  - `STUDENT_LEVEL_CHANGED`

Semua enum didefinisikan di `schema/enums.ts`.

### Tabel `lesson_requests`

Header permohonan sekaligus menyimpan **terms terkini** hasil pengajuan/counter-offer. Riwayat terms sebelumnya tersimpan di `activity_logs.metadata`.

| Kolom | Tipe | Aturan |
| --- | --- | --- |
| `id` | uuid | PK, default random |
| `type` | `lesson_request_type` | Not null |
| `status` | `lesson_request_status` | Not null |
| `schedule_slot_id` | uuid | Not null, FK `lesson_schedule_slots.id`, restrict |
| `requester_id` | uuid | Not null, FK `users.id`, restrict |
| `requester_role` | `user_role` | Not null; snapshot role saat pengajuan (`PARENT`/`TUTOR`) |
| `reason` | text | Nullable; alasan/catatan pemohon saat pengajuan |
| `change_mode` | `schedule_change_mode` | Nullable; wajib untuk `SCHEDULE_CHANGE` |
| `new_day_of_week` | smallint | Nullable; 1–7; hanya `SCHEDULE_CHANGE` |
| `new_start_time` | time | Nullable; hanya `SCHEDULE_CHANGE` |
| `new_end_time` | time | Nullable; hanya `SCHEDULE_CHANGE`; check `> new_start_time` |
| `effective_from` | date | Nullable; dipakai semua tipe kecuali `LEAVE_CHANGE` |
| `effective_to` | date | Nullable; lihat check per tipe |
| `leave_change_action` | `leave_change_action` | Nullable; wajib untuk `LEAVE_CHANGE` |
| `target_request_id` | uuid | Nullable, FK `lesson_requests.id`, restrict; wajib untuk `LEAVE_CHANGE` dan harus menunjuk `LEAVE` `APPROVED` pada slot yang sama |
| `last_proposed_by` | uuid | Not null, FK `users.id`, restrict; diisi pemohon saat create dan diubah ke pelaku counter-offer |
| `resolution_note` | text | Nullable; alasan penolakan / catatan pencabutan / catatan keputusan terakhir |
| `resolved_by` | uuid | Nullable, FK `users.id`, restrict |
| `resolved_at` | timestamptz | Nullable |
| `created_at` | timestamptz | Not null, default now |
| `updated_at` | timestamptz | Not null, default now |

Constraint check per tipe:

- `SCHEDULE_CHANGE`:
  - `change_mode`, `new_day_of_week`, `new_start_time`, `new_end_time`, `effective_from` wajib tidak null.
  - `effective_to` wajib tidak null dan `>= effective_from` bila `change_mode = 'TEMPORARY'`; wajib null bila `change_mode = 'PERMANENT'`.
  - `new_day_of_week` antara 1–7; `new_end_time > new_start_time`.
  - `leave_change_action`, `target_request_id` null.
- `LEAVE`:
  - `effective_from`, `effective_to` wajib tidak null dan `effective_to >= effective_from`.
  - Field perubahan jadwal, `leave_change_action`, `target_request_id` null.
- `LEAVE_CHANGE`:
  - `target_request_id`, `leave_change_action` wajib tidak null.
  - `effective_from` null.
  - `effective_to` wajib tidak null bila `leave_change_action = 'SHORTEN'`; wajib null bila `CANCEL`.
  - Field perubahan jadwal null.
- `TERMINATION`:
  - `effective_from` wajib tidak null; `effective_to` null.
  - Field perubahan jadwal, `leave_change_action`, `target_request_id` null.

Index dan unique:

- Partial unique index `lesson_requests_one_pending_per_slot` pada `(schedule_slot_id)` dengan kondisi `status IN ('PENDING_RESPONSE', 'PENDING_ADMIN')`; memastikan maksimal satu permohonan pending per slot.
- Index: `lesson_requests_schedule_slot_id_idx(schedule_slot_id)`, `lesson_requests_status_idx(status)`, `lesson_requests_type_idx(type)`, `lesson_requests_requester_id_idx(requester_id)`, `lesson_requests_effective_from_idx(effective_from)`.

Aturan tambahan:

- `requester_id` harus sesuai `requester_role` dan kepemilikan slot (lihat bagian 3.1).
- `last_proposed_by` selalu salah satu pihak terkait (`PARENT` pemilik siswa atau `TUTOR` pemilik assignment); untuk `TERMINATION` tidak berubah setelah create.
- `resolution_note` wajib terisi saat status menjadi `REJECTED` atau `CANCELLED` oleh Admin; untuk `CANCELLED` oleh pemohon boleh null.

### Tabel `schedule_slot_adjustments`

Menyimpan efek jadwal yang sudah disetujui. Satu adjustment biasanya dibuat oleh satu permohonan; `LEAVE_CHANGE` tidak membuat adjustment baru melainkan mengubah adjustment cuti asal. Pengecualian: `TERMINATION` otomatis dari perubahan jenjang siswa (SPEC 12) tidak memiliki baris permohonan sehingga `request_id = null` dan `source = 'STUDENT_LEVEL_CHANGE'`.

| Kolom | Tipe | Aturan |
| --- | --- | --- |
| `id` | uuid | PK, default random |
| `schedule_slot_id` | uuid | Not null, FK `lesson_schedule_slots.id`, restrict |
| `request_id` | uuid | Nullable, **unique**, FK `lesson_requests.id`, restrict; wajib untuk `source = 'LESSON_REQUEST'`, null untuk `source = 'STUDENT_LEVEL_CHANGE'` |
| `source` | `slot_adjustment_source` | Not null, default `LESSON_REQUEST` |
| `kind` | `slot_adjustment_kind` | Not null |
| `status` | `slot_adjustment_status` | Not null, default `ACTIVE` |
| `effective_from` | date | Not null |
| `effective_to` | date | Nullable; wajib null untuk `PERMANENT_CHANGE` dan `TERMINATION`; wajib tidak null untuk `TEMPORARY_CHANGE` dan `LEAVE` |
| `new_day_of_week` | smallint | Nullable; wajib untuk `TEMPORARY_CHANGE`/`PERMANENT_CHANGE`; null untuk `LEAVE`/`TERMINATION` |
| `new_start_time` | time | Nullable; wajib untuk kedua change; null untuk `LEAVE`/`TERMINATION` |
| `new_end_time` | time | Nullable; wajib untuk kedua change; `> new_start_time` |
| `cancelled_by` | uuid | Nullable, FK `users.id`, set null |
| `cancelled_at` | timestamptz | Nullable |
| `cancel_reason` | text | Nullable |
| `created_at` | timestamptz | Not null, default now |
| `updated_at` | timestamptz | Not null, default now |

Constraint check:

- `TEMPORARY_CHANGE`: `effective_to` not null dan `>= effective_from`; field `new_*` not null; `new_day_of_week` 1–7; `new_end_time > new_start_time`.
- `PERMANENT_CHANGE`: `effective_to` null; field `new_*` not null.
- `LEAVE`: `effective_to` not null dan `>= effective_from`; field `new_*` null.
- `TERMINATION`: `effective_to` null; field `new_*` null.
- Konsistensi pembatalan: `status = 'CANCELLED'` → `cancelled_at` tidak null; `status = 'ACTIVE'` → `cancelled_at` null.
- Konsistensi sumber: `source = 'LESSON_REQUEST'` → `request_id IS NOT NULL`; `source = 'STUDENT_LEVEL_CHANGE'` → `request_id IS NULL`.

Index:

- `schedule_slot_adjustments_schedule_slot_id_idx(schedule_slot_id)`
- `schedule_slot_adjustments_request_id_idx(request_id)`
- `schedule_slot_adjustments_effective_idx(effective_from, effective_to)`
- `schedule_slot_adjustments_status_idx(status)`

Aturan overlap:

- Adjustment `ACTIVE` pada slot yang sama tidak boleh beririsan tanggal (`effective_from..effective_to`, `effective_to = null` berarti tak terhingga).
- Pengecualian: persetujuan `TERMINATION` dan `TERMINATION` otomatis dari perubahan jenjang siswa (`source = 'STUDENT_LEVEL_CHANGE'`) boleh memangkas/membatalkan adjustment lain (lihat 3.5 D) dan `LEAVE_CHANGE` mengubah adjustment cuti asal.
- Overlap divalidasi di service dalam transaksi dengan advisory lock per slot.

### Tabel `activity_logs`

Log aktivitas global yang append-only; tidak ada `updated_at`, tidak ada endpoint ubah/hapus.

| Kolom | Tipe | Aturan |
| --- | --- | --- |
| `id` | uuid | PK, default random |
| `actor_id` | uuid | Nullable, FK `users.id`, set null; null untuk aksi `SYSTEM` |
| `actor_role` | `activity_actor_role` | Not null |
| `action` | `activity_action` | Not null |
| `entity_type` | varchar(40) | Not null; mis. `LESSON_REQUEST`, `SCHEDULE_SLOT_ADJUSTMENT`, `TUTOR_OFFER` |
| `entity_id` | uuid | Not null; id entitas utama aksi |
| `request_id` | uuid | Nullable, FK `lesson_requests.id`, restrict |
| `student_id` | uuid | Nullable, FK `students.id`, restrict |
| `schedule_slot_id` | uuid | Nullable, FK `lesson_schedule_slots.id`, restrict |
| `summary` | text | Not null; ringkasan aksi untuk tampilan |
| `note` | text | Nullable; alasan/catatan pelaku |
| `metadata` | jsonb | Not null, default `{}`; before/after, terms, warnings, perubahan adjustment |
| `created_at` | timestamptz | Not null, default now |

Index:

- `activity_logs_created_at_idx(created_at)`
- `activity_logs_request_id_idx(request_id)`
- `activity_logs_entity_idx(entity_type, entity_id)`
- `activity_logs_student_id_idx(student_id)`
- `activity_logs_schedule_slot_id_idx(schedule_slot_id)`
- `activity_logs_actor_id_idx(actor_id)`

### Perubahan pada tabel existing

- `lesson_sessions`:
  - Tambah `schedule_adjustment_id` uuid nullable, FK `schedule_slot_adjustments.id`, set null.
  - Diisi saat absensi memakai jadwal efektif dari adjustment perubahan jadwal; null bila memakai pola asal slot.
  - Index `lesson_sessions_schedule_adjustment_id_idx(schedule_adjustment_id)`.
- `tutor_offers`:
  - Tambah `superseded_at` timestamptz nullable.
  - Partial unique `tutor_offers_one_accepted_per_slot` diubah menjadi kondisi `status = 'ACCEPTED' AND superseded_at IS NULL`.
  - Partial unique pending tidak berubah.

## 3. Aturan Bisnis

### 3.1 Pihak, Kepemilikan, dan Hak Akses

- Relasi slot: `lesson_schedule_slots -> lesson_schedules -> student_assignments -> student_registrations -> students`; tutor slot adalah `student_assignments.tutor_id`.
- Pihak terkait slot:
  - **Wali Murid** = `students.parent_id`.
  - **Tutor** = `student_assignments.tutor_id`.
- Pada saat create, `requester_role` harus `PARENT` atau `TUTOR`, dan `requester_id` harus user tersebut.
  - Wali Murid hanya boleh mengajukan untuk siswa miliknya.
  - Tutor hanya boleh mengajukan untuk assignment miliknya.
- Pihak lawan (`counterparty`) adalah pihak terkait lainnya. Untuk `SCHEDULE_CHANGE`/`LEAVE`/`LEAVE_CHANGE`:
  - Jika `last_proposed_by` = pemohon awal, responder = counterparty.
  - Jika `last_proposed_by` = counterparty (setelah counter-offer), responder = pemohon awal.
  - Pelaku aksi harus responder aktif; bukan responder → `403`.
- `TERMINATION`:
  - Responder = `ADMIN`; pihak lawan tidak memiliki aksi accept/reject/counter.
  - Hanya Admin yang dapat `approve`/`admin reject`.
- Admin:
  - Melihat semua permohonan dan activity log.
  - Dapat `revoke` permohonan `SCHEDULE_CHANGE` atau `LEAVE` berstatus `APPROVED` yang belum mulai (`effective_from > tanggal hari ini`).
  - Tidak dapat membuat permohonan, accept, reject, atau counter-offer untuk perubahan jadwal/cuti.
- Wali Murid hanya melihat permohonan dan activity untuk siswa miliknya; Tutor hanya untuk slot pada assignment miliknya.
- Akses data milik pihak lain: `403`/`404` sesuai konvensi modul lain.

### 3.2 Tanggal, Waktu, dan Validasi Umum

- Tanggal efektif/mulai minimal tanggal hari ini (UTC). Tanggal efektif/mulai tidak boleh mundur.
- Untuk `SCHEDULE_CHANGE`:
  - `effective_from` wajib; `effective_to` wajib untuk `TEMPORARY` dan harus `>= effective_from`; `effective_to` harus null untuk `PERMANENT`.
  - `new_day_of_week` 1–7 (Senin = 1); `new_start_time` format `HH:mm`; `new_end_time` dihitung server = `new_start_time + durasi slot asal` (`end_time - start_time` slot target).
  - Hari dan jam baru tidak boleh sama persis dengan pola efektif slot saat pengajuan (`400`).
- Untuk `LEAVE`: `startDate` dan `endDate` wajib; `endDate >= startDate`.
- Untuk `TERMINATION`: `effectiveDate` wajib.
- Semua tanggal pada body divalidasi format `YYYY-MM-DD`.
- `reason` maksimal 1000 karakter; `note` maksimal 1000 karakter.

### 3.3 Validasi Saat Pengajuan, Counter-Offer, Persetujuan, dan Penerapan

Semua validasi berikut dijalankan pada create, counter-offer, dan sekali lagi pada saat persetujuan/penerapan di dalam transaksi:

1. **Slot valid**: `lesson_schedule_slots.is_active = true`, `lesson_schedules.is_active = true`. Jika sudah ada `TERMINATION` `ACTIVE` pada slot, permohonan baru hanya boleh jika rentang permohonan berakhir sebelum `effective_from` termination; selain itu `409`.
2. **Satu pending per slot**: create ditolak `409` bila ada permohonan `PENDING_RESPONSE`/`PENDING_ADMIN` lain pada slot yang sama. Counter-offer tidak membuat baris baru.
3. **Overlap adjustment**:
   - `SCHEDULE_CHANGE`: rentang `[effective_from, effective_to]` (`effective_to = null` = tak terhingga) tidak boleh beririsan dengan adjustment `ACTIVE` lain pada slot yang sama → `409`.
   - `LEAVE`: rentang `[effective_from, effective_to]` tidak boleh beririsan dengan adjustment `ACTIVE` lain pada slot yang sama → `409`.
   - `TERMINATION`: tidak memakai cek overlap saat create; saat Admin approve, adjustment lain ditangani sesuai 3.5 D.
   - `LEAVE_CHANGE`: dicek terhadap `target_request_id` (lihat 3.5).
4. **Sesi yang sudah ada**:
   - Untuk `SCHEDULE_CHANGE`: tidak boleh ada `lesson_sessions` pada slot target dengan status `PENDING_VERIFICATION` atau `COMPLETED` yang `session_date`-nya berada dalam rentang permohonan → `409`.
   - Untuk `LEAVE`: sama untuk `session_date` dalam `[startDate, endDate]`.
   - Untuk `TERMINATION`: sama untuk `session_date >= effectiveDate`.
   - Sesi berstatus `SCHEDULED` (lama), `ABSENT`, atau `CANCELLED` tidak menghalangi permohonan dan tetap disimpan sebagai jejak.
5. **Tutor dan pendaftaran aktif**: tutor slot harus berstatus `ACTIVE` dan pendaftaran siswa masih `VERIFIED`. Create, counter-offer, accept, maupun approval Admin ditolak `409` bila tutor sudah `SUSPENDED` atau pendaftaran tidak lagi `VERIFIED`.
6. **`LEAVE_CHANGE` target valid**: `target_request_id` harus:
   - milik slot yang sama;
   - bertipe `LEAVE` dan berstatus `APPROVED`;
   - adjustment `LEAVE`-nya berstatus `ACTIVE`;
   - cuti belum berakhir (`hari ini <= effective_to`); jika sudah lewat → `409`.

Validasi ini mengembalikan `400` untuk input/format dan `409` untuk konflik status/data.

### 3.4 Resolusi Jadwal Efektif

Fungsi `resolveEffectiveSchedule(scheduleSlotId, date)` menentukan pola yang berlaku untuk absensi, listing jadwal, dan deteksi peringatan:

1. Ambil semua adjustment `ACTIVE` pada slot dengan `effective_from <= date` dan (`effective_to IS NULL` OR `date <= effective_to`). Aturan overlap menjamin paling banyak satu adjustment berlaku.
2. Jika tidak ada → pola asal slot (`day_of_week`, `start_time`, `end_time`).
3. Jika `LEAVE` atau `TERMINATION` → slot **terblokir** pada tanggal tersebut; absensi ditolak `409`.
4. Jika `TEMPORARY_CHANGE` atau `PERMANENT_CHANGE` → pola efektif memakai `new_day_of_week`, `new_start_time`, `new_end_time`; pola asal **tidak berlaku** pada seluruh rentang adjustment.
   - Pada perubahan sementara, setelah `effective_to` lewat, pola asal kembali berlaku.
   - Pada perubahan permanen, `effective_to` null sehingga pola baru berlaku seterusnya.
   - Rentang tanggal perubahan bekerja sebagai **periode berlakunya pola baru**: sesi hanya dapat dicatat pada hari `new_day_of_week` di dalam rentang; hari lama tidak dapat dicatat di dalam rentang; di luar rentang kembali ke pola asal (temporary).

Contoh:

| Kasus | Pola asal | Permohonan | Efek |
| --- | --- | --- | --- |
| Temporary | Rabu 16:00 | Kamis 17:00, `2026-03-02` s.d. `2026-03-15` | Bisa absen Kamis 5 & 12 Maret; Rabu 4 & 11 Maret terblokir; Rabu 18 Maret kembali normal |
| Permanent | Rabu 16:00 | Kamis 17:00, mulai `2026-03-04` | Mulai 4 Maret pola efektif Kamis 17:00; Rabu 4 Maret tidak berlaku lagi |
| Cuti | Rabu 16:00 | Cuti `2026-03-04` s.d. `2026-03-18` | Rabu 4, 11, 18 Maret terblokir; Rabu 25 Maret normal |
| Berhenti | Rabu 16:00 | Efektif `2026-03-11` | Rabu 4 Maret masih sah; Rabu 11 Maret dan seterusnya terblokir |

### 3.5 Alur per Jenis Permohonan

#### A. `SCHEDULE_CHANGE`

1. Pemohon (Wali/Tutor) membuat permohonan dengan `changeMode` (`TEMPORARY`/`PERMANENT`), `newDayOfWeek`, `newStartTime`, `effectiveFrom`, `effectiveTo` (jika temporary), dan `reason` opsional.
2. Status awal `PENDING_RESPONSE`; responder = pihak lawan.
3. Responder dapat:
   - **Setuju** → dibuat `schedule_slot_adjustments` (`kind = TEMPORARY_CHANGE`/`PERMANENT_CHANGE`, `status = ACTIVE`, `request_id`), request menjadi `APPROVED`; activity log `REQUEST_ACCEPTED` dan `ADJUSTMENT_CREATED`.
   - **Tolak** dengan `note` wajib → status `REJECTED`; tidak ada adjustment.
   - **Counter-offer** dengan terms baru (mode/tanggal/hari/jam) + `note` opsional → terms request diperbarui, `last_proposed_by` = pelaku counter-offer, status tetap `PENDING_RESPONSE`, responder menjadi pihak lain.
4. Saat permohonan disetujui dan mulai berlaku, `schedule_slot_adjustments` menjadi acuan `resolveEffectiveSchedule`; base `lesson_schedule_slots` tidak diubah.
5. Jika perubahan jadwal menimbulkan bentrok/ketersediaan tutor tidak cocok, sistem hanya menyimpan peringatan (3.8) dan tidak menolak.

#### B. `LEAVE`

1. Pemohon membuat cuti untuk slot target dengan `startDate`, `endDate`, dan `reason` opsional.
2. Status awal `PENDING_RESPONSE`; responder = pihak lawan.
3. Responder dapat setuju/tolak (note wajib)/counter-offer tanggal (`startDate`, `endDate`).
4. Saat disetujui → dibuat `schedule_slot_adjustments` (`kind = LEAVE`, `effective_from = startDate`, `effective_to = endDate`, `status = ACTIVE`, `request_id`), request menjadi `APPROVED`.
5. Selama cuti, `resolveEffectiveSchedule` mengembalikan **terblokir**; tidak ada sesi yang dapat dibuat, sehingga tidak ada tagihan/honor. Tidak ada sesi pengganti otomatis.
6. Setelah `endDate`, jadwal slot otomatis kembali normal tanpa perlu permohonan baru.

#### C. `LEAVE_CHANGE` (Perpendek/Pembatalan Cuti)

1. Diajukan oleh Wali/Tutor terhadap `targetRequestId` (permohonan `LEAVE` yang sudah `APPROVED` dan adjustment-nya `ACTIVE`) pada slot yang sama.
2. Body: `action = 'SHORTEN'` dengan `newEndDate`, atau `action = 'CANCEL'` tanpa `newEndDate`; `reason` opsional.
3. Status awal `PENDING_RESPONSE`; responder = pihak lawan.
4. Responder dapat setuju/tolak (note wajib)/counter-offer tanggal akhir atau aksi.
5. Validasi `SHORTEN`:
   - `newEndDate < effective_to` cuti saat ini;
   - jika cuti belum mulai (`hari ini < effective_from`): `newEndDate >= effective_from` cuti;
   - jika cuti sedang berjalan (`effective_from <= hari ini`): `newEndDate >= hari ini`.
6. Validasi `CANCEL`: cuti belum berakhir (`hari ini <= effective_to`).
7. Efek saat disetujui:
   - `SHORTEN` → `schedule_slot_adjustments.effective_to` cuti asal diubah menjadi `newEndDate`; status tetap `ACTIVE`.
   - `CANCEL`:
     - jika `hari ini <= effective_from` → adjustment cuti asal menjadi `CANCELLED` (`cancelled_by`, `cancelled_at`, `cancel_reason = resolution_note`).
     - jika `hari ini > effective_from` → `effective_to` cuti asal diubah menjadi `hari ini - 1 hari` (cuti berakhir kemarin; mulai hari ini jadwal normal).
   - Request `LEAVE_CHANGE` menjadi `APPROVED`; activity log `REQUEST_ACCEPTED`, `ADJUSTMENT_UPDATED` atau `ADJUSTMENT_CANCELLED` dengan metadata before/after.
8. `LEAVE_CHANGE` tidak membuat adjustment baru dan tidak dapat di-`revoke` Admin.

#### D. `TERMINATION` (Berhenti Les / Berhenti Mengajar)

1. Pemohon (Wali atau Tutor) membuat permohonan untuk slot target dengan `effectiveDate` dan `reason` opsional. Status awal `PENDING_ADMIN`; pihak lawan tidak memiliki aksi.
2. Admin dapat:
   - **Setuju** → terapkan efek pada 3.5 D, status `APPROVED`, activity log `REQUEST_ADMIN_APPROVED` dan `ADJUSTMENT_CREATED`.
   - **Tolak** dengan `note` wajib → status `REJECTED`, activity log `REQUEST_ADMIN_REJECTED`.
3. Efek persetujuan:
   - Buat `schedule_slot_adjustments` (`kind = TERMINATION`, `effective_from = effectiveDate`, `effective_to = null`, `status = ACTIVE`, `request_id`).
   - Semua adjustment `ACTIVE` lain pada slot yang sama ditangani:
     - jika `effective_from >= termination.effective_from` → ubah menjadi `CANCELLED` (catat `cancel_reason`), activity log `ADJUSTMENT_CANCELLED`;
     - jika `effective_from < termination.effective_from` dan (`effective_to IS NULL` atau `effective_to >= termination.effective_from`) → ubah `effective_to = termination.effective_from - 1 hari`, activity log `ADJUSTMENT_UPDATED` dengan before/after.
   - Jika pemohon adalah **Tutor** (`requester_role = 'TUTOR'`): `tutor_offers` dari accepted offer slot tersebut (`lesson_schedule_slots.accepted_offer_id`) diisi `superseded_at = now()`, activity log `TUTOR_OFFER_SUPERSEDED`; penggantian tutor dilakukan lewat alur matching (SPEC 06).
   - Jika pemohon adalah **Wali Murid** (`requester_role = 'PARENT'`): accepted offer tidak di-supersede; slot berhenti dan tidak ditawarkan ulang.
4. Mulai `effectiveDate`, `resolveEffectiveSchedule` mengembalikan **terblokir**; absensi ditolak.
5. Sesi sebelum `effectiveDate` yang sudah `PENDING_VERIFICATION` tetap dapat diverifikasi; sesi `COMPLETED` sebelum `effectiveDate` tetap ditagihkan/di-payout sesuai aturan lama.
6. `TERMINATION` yang sudah `APPROVED` tidak dapat dibatalkan pada tahap ini.
7. **Penghentian otomatis karena perubahan jenjang siswa (SPEC 12)**:
   - Dipicu Admin saat `PATCH /students/:id` mengubah jenjang siswa; berlaku efektif **hari ini** tanpa baris `lesson_requests`.
   - Untuk setiap `lesson_schedule_slots` aktif milik pendaftaran siswa `VERIFIED` (yang belum terterminasi efektif):
     - buat `schedule_slot_adjustments` (`kind = TERMINATION`, `source = 'STUDENT_LEVEL_CHANGE'`, `request_id = null`, `status = ACTIVE`, `effective_from = hari ini`, `effective_to = null`);
     - bila sudah ada `TERMINATION` aktif dengan `effective_from` di masa depan, majukan `effective_from = hari ini`;
     - adjustment aktif lain pada slot yang sama ditangani dengan aturan yang sama seperti persetujuan `TERMINATION` (dibatalkan bila mulai >= hari ini, dipangkas `effective_to = kemarin` bila melintasi hari ini);
     - accepted offer slot diisi `superseded_at = now` (activity `TUTOR_OFFER_SUPERSEDED`);
     - seluruh `tutor_offers` berstatus `PENDING` pada slot pendaftaran siswa `VERIFIED` diubah menjadi `CANCELLED` (activity `TUTOR_OFFER_CANCELLED`);
     - seluruh `lesson_requests` pending pada slot yang dihentikan diubah menjadi `CANCELLED` dengan `resolved_by = admin`, `resolved_at = now`, `resolution_note = 'Dibatalkan otomatis karena perubahan jenjang siswa'` (activity `REQUEST_CANCELLED`);
     - activity `ADJUSTMENT_CREATED`/`ADJUSTMENT_CANCELLED`/`ADJUSTMENT_UPDATED` dan `STUDENT_LEVEL_CHANGED` dicatat dalam transaksi yang sama.
   - Seluruh efek dijalankan atomik bersama `PATCH /students/:id`; kegagalan validasi membatalkan semuanya.

### 3.6 Transisi Status

| Status saat ini | Aksi | Pelaku | Status berikut | Efek |
| --- | --- | --- | --- | --- |
| `PENDING_RESPONSE` | `accept` | Responder aktif | `APPROVED` | Terapkan sesuai tipe (A/B/C) |
| `PENDING_RESPONSE` | `reject` (note wajib) | Responder aktif | `REJECTED` | Tidak ada efek |
| `PENDING_RESPONSE` | `counter-offer` | Responder aktif | `PENDING_RESPONSE` | Terms diperbarui, responder berpindah |
| `PENDING_RESPONSE` | `cancel` | `requester_id` | `CANCELLED` | Tidak ada efek |
| `PENDING_RESPONSE` | expiry | `SYSTEM` | `EXPIRED` | Tidak ada efek |
| `PENDING_ADMIN` | `approve` | `ADMIN` | `APPROVED` | Terapkan `TERMINATION` |
| `PENDING_ADMIN` | `admin reject` (note wajib) | `ADMIN` | `REJECTED` | Tidak ada efek |
| `PENDING_ADMIN` | `cancel` | `requester_id` | `CANCELLED` | Tidak ada efek |
| `PENDING_ADMIN` | expiry | `SYSTEM` | `EXPIRED` | Tidak ada efek |
| `APPROVED` (`SCHEDULE_CHANGE`/`LEAVE`) | `revoke` (note wajib) | `ADMIN`, hanya jika `effective_from > hari ini` | `CANCELLED` | Adjustment menjadi `CANCELLED`; activity log |
| `APPROVED` lainnya | - | - | - | Terminal |

- Aksi di luar tabel di atas ditolak `409` (atau `403` bila pelaku tidak berwenang).
- Permohonan `REJECTED`, `CANCELLED`, `EXPIRED`, `APPROVED` bersifat terminal untuk aksi respons; `LEAVE_CHANGE` baru boleh menunjuk `LEAVE` `APPROVED` selama adjustment cuti masih `ACTIVE`.

### 3.7 Negosiasi dan Catatan Penolakan

- Setiap `accept`, `reject`, `cancel`, `counter-offer`, `approve`, `admin reject`, `revoke` menambah satu baris `activity_logs` dalam transaksi yang sama.
- `reject` dan `admin reject` wajib memiliki `note` tidak kosong (`400` bila kosong/kosong spasi); `note` disimpan di `activity_logs.note` dan `lesson_requests.resolution_note`.
- `revoke` Admin wajib `note`; `cancel` oleh pemohon dan `counter-offer` note opsional.
- Counter-offer dapat dilakukan berkali-kali selama status `PENDING_RESPONSE`; tidak ada batas jumlah babak pada tahap ini.
- Setiap counter-offer wajib lolos validasi 3.2–3.3; bila gagal → `400`/`409` dan terms lama tidak berubah.
- Counter-offer tidak diizinkan untuk `TERMINATION` (`409`).

### 3.8 Peringatan Konflik (Non-Blocking)

- Dihitung untuk `SCHEDULE_CHANGE` pada saat create, counter-offer, detail, dan sebelum persetujuan; juga ditampilkan di response detail tanpa memblokir.
- Jenis peringatan:
  - `STUDENT_SLOT_CONFLICT`: jam/hari baru beririsan dengan slot aktif siswa yang sama (memperhitungkan jadwal efektif slot lain).
  - `TUTOR_SLOT_CONFLICT`: jam/hari baru beririsan dengan slot aktif tutor yang sama pada pendaftaran lain (memperhitungkan jadwal efektif slot lain).
  - `TUTOR_UNAVAILABLE`: tidak ada `tutor_availabilities` tutor yang mencakup hari dan rentang jam baru.
- Bentuk peringatan: `{ code, message, relatedScheduleSlotId? }`.
- Peringatan disimpan di `activity_logs.metadata.warnings` pada aksi create/counter/accept agar jejak keputusan tetap tercatat.
- Peringatan tidak mengubah validasi keras (3.3) dan tidak menghalangi persetujuan.

### 3.9 Kedaluwarsa (Expired)

- Evaluasi lazy saat `GET /lesson-requests`, `GET /lesson-requests/:id`, atau aksi apa pun terhadap permohonan.
- Permohonan `PENDING_RESPONSE`/`PENDING_ADMIN` kedaluwarsa bila `tanggal hari ini (UTC) > effective_from` untuk tipe `SCHEDULE_CHANGE`, `LEAVE`, `TERMINATION`.
- Untuk `LEAVE_CHANGE`, kedaluwarsa bila adjustment cuti asal sudah tidak `ACTIVE` atau `tanggal hari ini > effective_to` cuti asal.
- Transisi ke `EXPIRED` dicatat sebagai activity log dengan `actor_role = 'SYSTEM'`, `actor_id = null`, `action = 'REQUEST_EXPIRED'`.
- Permohonan yang masih pada tanggal `effective_from` (hari-H) masih dapat diproses; mulai hari berikutnya kedaluwarsa.
- Setelah `EXPIRED`, aksi accept/reject/counter/approve/cancel ditolak `409`.

### 3.10 Pencabutan oleh Admin

- Hanya untuk `SCHEDULE_CHANGE` dan `LEAVE` berstatus `APPROVED` dengan `effective_from > tanggal hari ini` (belum mulai).
- `note` wajib.
- Efek: adjustment terkait diubah menjadi `CANCELLED` (`cancelled_by = admin`, `cancelled_at = now`, `cancel_reason = note`), request menjadi `CANCELLED`, `resolved_by = admin`, `resolved_at = now`, `resolution_note = note`.
- Tidak mengubah `LEAVE_CHANGE`; bila adjustment cuti yang diubah oleh `LEAVE_CHANGE` kemudian di-revoke, perubahan cuti sebelumnya tetap tercatat sebagai riwayat.
- `revoke` pada permohonan yang sudah mulai (`effective_from <= hari ini`) atau tipe lain ditolak `409`.

### 3.11 Efek pada Absensi, Sesi, Tagihan, dan Honor

- Absensi (`POST /schedule-slots/:scheduleSlotId/attendance`) memakai `resolveEffectiveSchedule(slot, sessionDate)`:
  - Terblokir `LEAVE`/`TERMINATION` → `409`.
  - Hari `sessionDate` harus sesuai hari efektif (pola asal atau pola adjustment); jika tidak → `400`.
  - `start_time`/`end_time` snapshot sesi memakai jam efektif adjustment; `lesson_sessions.schedule_adjustment_id` diisi id adjustment yang dipakai (atau null untuk pola asal).
  - Validasi tanggal masa depan, duplikat `(schedule_slot_id, session_date)`, dan aturan absensi lain dari SPEC 07 tetap berlaku.
- Tidak ada perubahan aturan tagihan/honor:
  - Sesi `COMPLETED` sebelum tanggal blokir tetap ditagihkan dan menghasilkan honor.
  - Tidak ada sesi baru pada tanggal blokir sehingga tidak ada tagihan/honor baru.
  - Invoice/payout yang sudah terbit tidak berubah.
- Aktivitas permohonan dan perubahan adjustment tidak membuat/menghapus `lesson_sessions` secara otomatis.

### 3.12 Efek pada Pencocokan & Tawaran Tutor

- `TERMINATION` oleh Tutor mengisi `tutor_offers.superseded_at` pada accepted offer slot tersebut.
- Perubahan jenjang siswa oleh Admin (SPEC 12) juga mengisi `superseded_at` accepted offer dan membatalkan tawaran `PENDING` terkait menjadi `CANCELLED`.
- Dengan `superseded_at` terisi, partial unique accepted offer tidak lagi menghalangi pembuatan tawaran baru untuk `registration_slot_id` yang sama; Admin dapat memplot tutor pengganti melalui SPEC 06.
- Duplikasi `(registration_slot_id, tutor_id)` tetap ditolak; tutor yang sama tidak ditawari ulang untuk slot yang sama.
- `TERMINATION` oleh Wali Murid tidak mengisi `superseded_at`; slot tidak ditawarkan ulang.
- Slot dengan `TERMINATION` `ACTIVE` tetap ada di basis data (tidak dihapus) untuk jejak history, tetapi tidak dapat dipakai absensi dan tidak ditampilkan sebagai slot aktif efektif.

### 3.13 Activity Log

- Setiap aksi wajib menulis `activity_logs` dalam transaksi yang sama dengan perubahan state/effect.
- Mapping aksi minimum:
  - Create → `REQUEST_CREATED`; metadata berisi terms awal dan `warnings`.
  - Counter-offer → `REQUEST_COUNTER_OFFERED`; metadata berisi `previousTerms`, `newTerms`, `warnings`.
  - Setuju/approve termination → `REQUEST_ACCEPTED` atau `REQUEST_ADMIN_APPROVED`, lalu `ADJUSTMENT_CREATED` (dan `ADJUSTMENT_UPDATED`/`ADJUSTMENT_CANCELLED` bila memangkas/mengubah adjustment lain), plus `TUTOR_OFFER_SUPERSEDED` bila berlaku.
  - Tolak/admin reject → `REQUEST_REJECTED` / `REQUEST_ADMIN_REJECTED`; `note` wajib.
  - Cancel → `REQUEST_CANCELLED`; Revoke → `REQUEST_REVOKED`.
  - Expired → `REQUEST_EXPIRED`.
  - `LEAVE_CHANGE` disetujui → `ADJUSTMENT_UPDATED` atau `ADJUSTMENT_CANCELLED` dengan metadata before/after cuti asal.
  - Perubahan jenjang Admin → `STUDENT_LEVEL_CHANGED` + event `ADJUSTMENT_*`, `TUTOR_OFFER_SUPERSEDED`, `TUTOR_OFFER_CANCELLED`, `REQUEST_CANCELLED` untuk efek terkait.
- `metadata` menyimpan objek before/after yang memadai untuk audit: terms permohonan, field adjustment yang berubah, tanggal lama/baru, dan warnings.
- `summary` dibuat server dalam bahasa Indonesia yang ringkas dan deskriptif.
- Tidak ada endpoint update/delete activity.
- `GET /lesson-requests/:id` menyertakan timeline dari activity log dengan `request_id = id`, urut `created_at asc`.
- Visibilitas daftar activity:
  - `ADMIN`: semua.
  - `PARENT`: activity dengan `student_id` milik siswa dari `students.parent_id = user.id` (atau `request_id` milik siswa tersebut).
  - `TUTOR`: activity dengan `schedule_slot_id` yang assignment-nya milik tutor tersebut.
  - Activity tanpa `student_id`/`schedule_slot_id` (jika ada, mis. system) hanya terlihat Admin.

### 3.14 Transaksi dan Konkurensi

- Create, counter-offer, accept, approve, reject, cancel, revoke, dan expiry dijalankan dalam transaksi database.
- Sebelum validasi final/penerapan, service mengambil `pg_advisory_xact_lock(hashtext('schedule-slot:' || scheduleSlotId))` agar dua aksi pada slot yang sama berurutan.
- Partial unique `lesson_requests_one_pending_per_slot` menjaga maksimal satu pending per slot; pelanggaran constraint dipetakan ke `409`.
- Validasi overlap adjustment dan sesi dijalankan ulang di dalam lock sebelum menulis adjustment.

## 4. Endpoint

Semua endpoint berformat JSON dan memakai autentikasi/role guard global. Tanggal dikirim `YYYY-MM-DD`; waktu `HH:mm`; timestamp ISO 8601 UTC.

### `POST /lesson-requests`

- Akses: `PARENT`, `TUTOR`.
- Body sesuai `type`:

```jsonc
// SCHEDULE_CHANGE
{
  "type": "SCHEDULE_CHANGE",
  "scheduleSlotId": "uuid",
  "changeMode": "TEMPORARY", // atau PERMANENT
  "newDayOfWeek": 4,
  "newStartTime": "17:00",
  "effectiveFrom": "2026-03-02",
  "effectiveTo": "2026-03-15", // wajib TEMPORARY, null/absent PERMANENT
  "reason": "opsional"
}

// LEAVE
{
  "type": "LEAVE",
  "scheduleSlotId": "uuid",
  "startDate": "2026-03-04",
  "endDate": "2026-03-18",
  "reason": "opsional"
}

// LEAVE_CHANGE
{
  "type": "LEAVE_CHANGE",
  "scheduleSlotId": "uuid",
  "targetRequestId": "uuid",
  "action": "SHORTEN", // atau CANCEL
  "newEndDate": "2026-03-11", // wajib SHORTEN, null/absent CANCEL
  "reason": "opsional"
}

// TERMINATION
{
  "type": "TERMINATION",
  "scheduleSlotId": "uuid",
  "effectiveDate": "2026-03-11",
  "reason": "opsional"
}
```

- Perilaku: validasi kepemilikan & aturan 3.2–3.3, insert `lesson_requests` dengan status `PENDING_RESPONSE` (atau `PENDING_ADMIN` untuk `TERMINATION`), `last_proposed_by = requester`, log `REQUEST_CREATED` beserta warnings (jika ada).
- Response `201`: `LessonRequestDetail`.
- Error: `400` validasi/format/tanggal; `403` bukan pemilik slot/role tidak diizinkan; `404` slot/target tidak ditemukan; `409` slot nonaktif/terterminasi, terdapat pending lain, overlap adjustment, sesi sudah ada, target `LEAVE_CHANGE` tidak valid, atau tutor/pendaftaran tidak aktif.

### `GET /lesson-requests`

- Akses: `ADMIN`, `PARENT`, `TUTOR` (ter-scope kepemilikan).
- Query: paginasi standar (`page`, `limit`, `sortBy`, `sortOrder`), `status`, `type`, `studentId`, `scheduleSlotId`, `createdFrom`, `createdTo`.
- Urutan default: `created_at desc`.
- Perilaku: sebelum membaca, evaluasi expiry lazy untuk permohonan pending yang relevan; response ringkas + paginasi.
- Response `200`: envelope paginasi berisi `LessonRequestSummary`.
- Error: `400` query tidak valid.

### `GET /lesson-requests/:id`

- Akses: `ADMIN`, atau Wali/Tutor pemilik siswa/slot terkait.
- Perilaku: evaluasi expiry lazy; response detail memuat current terms, counterparty, availableActions untuk pemanggil, warnings terkini (untuk `SCHEDULE_CHANGE`), adjustment terkait (jika ada), dan timeline activity log permohonan.
- Response `200`: `LessonRequestDetail`.
- Error: `403`/`404`.

### `POST /lesson-requests/:id/accept`

- Akses: responder aktif (pihak lawan atau pemohon saat menerima counter-offer).
- Body: `{ "note"?: "string" }` opsional.
- Perilaku: tolak bila status bukan `PENDING_RESPONSE` atau pelaku bukan responder; validasi ulang 3.3; terapkan efek sesuai tipe; set `APPROVED`, `resolved_by`, `resolved_at`; log.
- Response `200`: `LessonRequestDetail`.
- Error: `400`; `403` bukan responder; `404`; `409` status salah, sudah expired, validasi gagal, overlap/sesi bentrok.

### `POST /lesson-requests/:id/reject`

- Akses: responder aktif (`PENDING_RESPONSE`) atau `ADMIN` (`PENDING_ADMIN` untuk `TERMINATION`).
- Body: `{ "note": "string" }` wajib tidak kosong.
- Perilaku: set `REJECTED`, `resolution_note`, `resolved_by`, `resolved_at`; log `REQUEST_REJECTED`/`REQUEST_ADMIN_REJECTED`.
- Response `200`: `LessonRequestDetail`.
- Error: `400` note kosong; `403`; `404`; `409` status bukan pending/expired.

### `POST /lesson-requests/:id/counter-offer`

- Akses: responder aktif (`PENDING_RESPONSE`) untuk tipe `SCHEDULE_CHANGE`, `LEAVE`, `LEAVE_CHANGE`.
- Body: terms baru sesuai tipe (field seperti create tanpa `type`/`scheduleSlotId`/`targetRequestId`; `targetRequestId` mengikuti request) + `note` opsional.
- Perilaku: validasi terms & 3.2–3.3; ubah terms pada `lesson_requests`; `last_proposed_by = pelaku`; status tetap `PENDING_RESPONSE`; responder berpindah; log `REQUEST_COUNTER_OFFERED` dengan previous/new terms & warnings.
- Response `200`: `LessonRequestDetail`.
- Error: `400`; `403`; `404`; `409` tipe tidak mendukung, status bukan `PENDING_RESPONSE`, expired, atau validasi gagal.

### `POST /lesson-requests/:id/cancel`

- Akses: `requester_id` (pemohon), selama status `PENDING_RESPONSE` atau `PENDING_ADMIN`.
- Body: `{ "note"?: "string" }`.
- Perilaku: set `CANCELLED`, `resolved_by`, `resolved_at`; log `REQUEST_CANCELLED`.
- Response `200`: `LessonRequestDetail`.
- Error: `403`; `404`; `409` status tidak pending.

### `POST /lesson-requests/:id/approve`

- Akses: `ADMIN`.
- Body: `{ "note"?: "string" }`.
- Syarat: `type = 'TERMINATION'` dan status `PENDING_ADMIN`, belum expired.
- Perilaku: validasi 3.3; terapkan efek `TERMINATION` (3.5 D); set `APPROVED`; log.
- Response `200`: `LessonRequestDetail`.
- Error: `403`; `404`; `409` tipe/status salah atau validasi gagal.

### `POST /lesson-requests/:id/revoke`

- Akses: `ADMIN`.
- Body: `{ "note": "string" }` wajib.
- Syarat: `type` `SCHEDULE_CHANGE`/`LEAVE`, status `APPROVED`, `effective_from > hari ini`.
- Perilaku: batalkan adjustment terkait, set request `CANCELLED`, log `REQUEST_REVOKED`.
- Response `200`: `LessonRequestDetail`.
- Error: `400` note kosong; `403`; `404`; `409` tipe/status salah atau sudah mulai.

### `GET /activities`

- Akses: `ADMIN`, `PARENT`, `TUTOR` (ter-scope kepemilikan).
- Query: paginasi standar, `requestId`, `studentId`, `scheduleSlotId`, `action`, `entityType`, `dateFrom`, `dateTo`.
- Urutan default: `created_at desc`.
- Response `200`: envelope paginasi berisi `ActivityLog`.
- Error: `400` query/filter tidak valid; akses selalu difilter role (tidak pernah membuka data pihak lain).

## 5. Bentuk Response

```ts
type LessonRequestType =
  | 'SCHEDULE_CHANGE'
  | 'LEAVE'
  | 'LEAVE_CHANGE'
  | 'TERMINATION';

type LessonRequestStatus =
  | 'PENDING_RESPONSE'
  | 'PENDING_ADMIN'
  | 'APPROVED'
  | 'REJECTED'
  | 'CANCELLED'
  | 'EXPIRED';

interface Warning {
  code: 'STUDENT_SLOT_CONFLICT' | 'TUTOR_SLOT_CONFLICT' | 'TUTOR_UNAVAILABLE';
  message: string;
  relatedScheduleSlotId?: string;
}

interface LessonRequestSummary {
  id: string;
  type: LessonRequestType;
  status: LessonRequestStatus;
  student: { id: string; name: string };
  assignmentId: string;
  scheduleSlot: {
    id: string;
    dayOfWeek: number;
    startTime: string;
    endTime: string;
    subjects: Array<{ id: string; name: string }>;
  };
  tutor: { id: string; name: string };
  requester: { id: string; name: string; role: 'PARENT' | 'TUTOR' };
  lastProposedBy: { id: string; name: string; role: 'PARENT' | 'TUTOR' };
  reason: string | null;
  // Terms terkini (nullable sesuai tipe)
  changeMode: 'TEMPORARY' | 'PERMANENT' | null;
  newDayOfWeek: number | null;
  newStartTime: string | null;
  newEndTime: string | null;
  effectiveFrom: string | null; // YYYY-MM-DD
  effectiveTo: string | null;
  leaveChangeAction: 'SHORTEN' | 'CANCEL' | null;
  targetRequestId: string | null;
  resolutionNote: string | null;
  resolvedBy: string | null;
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

interface LessonRequestDetail extends LessonRequestSummary {
  counterparty: { id: string; name: string; role: 'PARENT' | 'TUTOR' } | null;
  warnings: Warning[];
  availableActions: Array<
    'ACCEPT' | 'REJECT' | 'COUNTER_OFFER' | 'CANCEL' | 'APPROVE' | 'REVOKE'
  >;
  adjustments: ScheduleSlotAdjustment[];
  timeline: ActivityLog[];
}

interface ScheduleSlotAdjustment {
  id: string;
  scheduleSlotId: string;
  requestId: string | null;
  source: 'LESSON_REQUEST' | 'STUDENT_LEVEL_CHANGE';
  kind:
    | 'TEMPORARY_CHANGE'
    | 'PERMANENT_CHANGE'
    | 'LEAVE'
    | 'TERMINATION';
  status: 'ACTIVE' | 'CANCELLED';
  effectiveFrom: string;
  effectiveTo: string | null;
  newDayOfWeek: number | null;
  newStartTime: string | null;
  newEndTime: string | null;
  cancelledBy: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  createdAt: string;
  updatedAt: string;
}

interface ActivityLog {
  id: string;
  actor: { id: string; name: string; role: 'ADMIN' | 'TUTOR' | 'PARENT' | 'SYSTEM' } | null;
  actorRole: 'ADMIN' | 'TUTOR' | 'PARENT' | 'SYSTEM';
  action: string;
  entityType: string;
  entityId: string;
  requestId: string | null;
  studentId: string | null;
  scheduleSlotId: string | null;
  summary: string;
  note: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}
```

`adjustments` pada detail memuat semua adjustment milik slot yang terkait dengan permohonan (untuk `LEAVE_CHANGE`, memuat adjustment cuti asal; untuk `TERMINATION`, memuat adjustment termination dan adjustment lain yang terdampak). Adjustment otomatis `source = 'STUDENT_LEVEL_CHANGE'` memiliki `requestId = null` dan tidak terkait baris permohonan.

## 6. Dampak ke Modul Lain

### 6.1 Sesi Les & Absensi (SPEC 07)

- `lesson_sessions.schedule_adjustment_id` mencatat adjustment yang dipakai saat sesi dibuat.
- Validasi absensi memakai `resolveEffectiveSchedule`:
  - tanggal pada masa `LEAVE`/`TERMINATION` ditolak `409`;
  - hari sesi harus sesuai hari efektif; start/end disalin dari jam efektif;
  - `schedule_adjustment_id` diisi bila berasal dari adjustment, null bila pola asal.
- `GET /assignments/:assignmentId/schedule` dan `GET /schedules` menampilkan adjustment `ACTIVE` per slot serta status efektif: `ACTIVE` (pola asal), `CHANGED` (perubahan jadwal berlaku hari ini), `ON_LEAVE` (cuti berlaku hari ini), `STOPPED` (berhenti berlaku hari ini), serta status akan datang `UPCOMING_CHANGE`, `UPCOMING_LEAVE`, `UPCOMING_TERMINATION`. Slot yang sudah terterminasi tidak ditampilkan sebagai aktif efektif.
- Semua aturan absensi, verifikasi, tagihan, honor, dan invoice/payout di SPEC 07/08 tetap berlaku.
- Tidak ada sesi yang dibuat/dihapus otomatis oleh persetujuan permohonan.

### 6.2 Pencocokan & Tawaran (SPEC 06)

- `tutor_offers.superseded_at` memungkinkan plotting ulang setelah tutor berhenti mengajar:
  - accepted offer lama tidak dihapus dan tetap tercatat;
  - partial unique accepted offer hanya berlaku untuk `superseded_at IS NULL`;
  - offer baru untuk `registration_slot_id` yang sama dapat dibuat ke tutor lain;
  - accept offer baru membuat/menambah assignment & jadwal rutin sesuai alur existing;
  - penolakan/accept setelah superseded mengikuti aturan SPEC 06.
- Slot lama tetap tersimpan dengan adjustment `TERMINATION`; absensi slot lama terblokir.
- Untuk berhenti oleh Wali Murid, accepted offer tidak di-supersede sehingga slot tidak dapat ditawarkan ulang.
- Perubahan jenjang oleh Admin (SPEC 12) membuat `TERMINATION` `source = STUDENT_LEVEL_CHANGE`; accepted offer di-supersede dan tawaran `PENDING` dibatalkan; Admin dapat menawarkan ulang slot ke tutor lain sesuai SPEC 06.

### 6.3 Billing (SPEC 08)

- Tidak ada perubahan skema/aturan billing.
- Sesi `COMPLETED` sebelum tanggal blokir tetap masuk invoice/payout; tidak ada sesi baru pada tanggal blokir.

### 6.4 Master Data & Auth

- Tidak ada perubahan pada master data/tarif/auth.
- `user_role` dipakai untuk `lesson_requests.requester_role`.

## 7. Test yang Disyaratkan

### 7.1 Create & Validasi

- Wali dapat membuat permohonan untuk siswa miliknya; Wali lain ditolak `403`; Tutor hanya untuk slot assignment miliknya; Admin tidak dapat membuat.
- Satu pending per slot: create kedua saat masih pending → `409`.
- Tanggal mundur ditolak `400`; `TEMPORARY` tanpa `effective_to`, `effective_to < effective_from`, `PERMANENT` dengan `effective_to`, `LEAVE` `endDate < startDate` ditolak `400`.
- `new_end_time` dihitung dari durasi slot asal; `new_day_of_week` di luar 1–7 ditolak.
- Perubahan jadwal dengan hari & jam sama persis ditolak `400`.
- Overlap adjustment `ACTIVE` pada slot yang sama ditolak `409`; adjustment yang bersebelahan tanggal diperbolehkan.
- Sesi `PENDING_VERIFICATION`/`COMPLETED` dalam rentang permohonan menolak create/accept (`409`); sesi `ABSENT`/`CANCELLED` tidak menghalangi.
- Slot nonaktif/terterminasi ditolak sesuai aturan; permohonan yang berakhir sebelum tanggal termination diperbolehkan.
- `LEAVE_CHANGE` hanya untuk `LEAVE` `APPROVED` pada slot sama dengan adjustment aktif; target lain/sudah berakhir ditolak `409`.

### 7.2 Alur Persetujuan & Negosiasi

- `SCHEDULE_CHANGE`/`LEAVE`/`LEAVE_CHANGE`: pemohon → pihak lawan; pemohon tidak dapat accept permohonannya sendiri (`403`).
- Accept menerapkan adjustment dalam transaksi dan mengubah status `APPROVED`; reject tanpa note ditolak `400`; reject dengan note tersimpan di request dan activity.
- Perubahan jenjang Admin menerapkan penghentian otomatis (3.5 D.7) tanpa permohonan; hasilnya sama dengan slot terblokir `TERMINATION` efektif tanggal perubahan, ditambah pembatalan tawaran pending dan permohonan pending.
- Counter-offer memperbarui terms, memindahkan responder, dapat berulang; pemohon dapat accept counter-offer; validasi ulang berjalan; note opsional tersimpan.
- Counter-offer pada `TERMINATION` ditolak `409`; pihak lawan tidak dapat accept/reject termination.
- `TERMINATION` hanya Admin yang dapat approve/admin-reject; reject tanpa note ditolak.
- Cancel oleh pemohon saat pending mengubah status `CANCELLED`; cancel oleh bukan pemohon ditolak; cancel setelah terminal ditolak `409`.
- Revoke Admin hanya untuk `SCHEDULE_CHANGE`/`LEAVE` `APPROVED` yang belum mulai; note wajib; adjustment menjadi `CANCELLED`; revoke saat `effective_from <= hari ini` ditolak `409`.
- Expiry lazy: pending dengan `effective_from` sudah lewat menjadi `EXPIRED` saat list/detail/aksi; aksi setelah expired ditolak; activity `REQUEST_EXPIRED` tercatat dengan actor `SYSTEM`.
- `LEAVE_CHANGE` pending kedaluwarsa bila cuti asal berakhir/dibatalkan.

### 7.3 Efek Jadwal & Kejadian

- Temporary change: dalam rentang, hari lama terblokir, hari baru dapat absensi dengan jam baru; setelah `effective_to`, pola asal kembali.
- Permanent change: mulai `effective_from`, hari lama terblokir dan hari baru berlaku seterusnya.
- Permanent change yang disetujui dengan `effective_from` di masa depan belum mengubah pola efektif sebelum tanggal tersebut.
- Leave: absensi dalam rentang ditolak `409`; setelah `endDate` absensi normal kembali; tidak ada sesi otomatis dibuat.
- Leave change `SHORTEN`: `effective_to` cuti berubah; tanggal setelah end baru dapat absensi; sebelum end baru tetap terblokir.
- Leave change `CANCEL`: cuti belum mulai → adjustment `CANCELLED`; cuti sedang berjalan → `effective_to = hari ini - 1`; cuti sudah berakhir ditolak `409`.
- Termination oleh Wali: Admin approve membuat adjustment `TERMINATION`; absensi sejak `effectiveDate` ditolak; accepted offer tidak di-supersede.
- Termination oleh Tutor: accepted offer diisi `superseded_at`; activity `TUTOR_OFFER_SUPERSEDED`; Admin dapat membuat offer baru untuk registration slot yang sama ke tutor lain; accept offer baru membuat assignment/schedule/slot baru.
- Termination menyetujui saat ada adjustment future: adjustment mulai >= tanggal termination menjadi `CANCELLED`; adjustment yang melintasi tanggal termination dipangkas `effective_to = effectiveDate - 1`; semuanya tercatat di activity.
- Sesi sebelum tanggal termination tetap dapat divertifikasi; sesi `COMPLETED` sebelum termination tetap masuk billing/payout.
- Absensi memakai `scheduleAdjustmentId` yang benar; sesi pola asal bernilai null.
- Perubahan jenjang Admin membuat `TERMINATION` `source = STUDENT_LEVEL_CHANGE` pada seluruh jadwal rutin aktif siswa efektif hari ini; absensi tanggal itu dan seterusnya ditolak; accepted offer ter-supersede; tawaran `PENDING` menjadi `CANCELLED`; permohonan pending slot terkait menjadi `CANCELLED`; seluruh activity terkait tercatat dalam transaksi yang sama.
- Perubahan jenjang gagal validasi tidak membuat adjustment/offer/request berubah (rollback).

### 7.4 Peringatan & Activity Log

- Bentrok dengan slot siswa lain, slot tutor lain, atau di luar ketersediaan tutor menghasilkan warnings tetapi permohonan tetap dapat disetujui.
- Warnings muncul di response detail dan tersimpan di metadata activity saat create/counter/accept.
- Semua aksi create/counter/accept/reject/cancel/approve/admin-reject/revoke/expire/adjustment effect/supersede/cancel offer/perubahan jenjang siswa menghasilkan activity log.
- Reject/admin reject/revoke selalu memiliki `note`; activity log `note` dan `resolution_note` request terisi.
- Metadata menyimpan before/after terms atau adjustment yang berubah.
- Activity log append-only (tidak ada endpoint ubah/hapus).
- Visibility: Admin melihat semua; Wali hanya activity siswa miliknya; Tutor hanya activity slot assignment miliknya; filter `requestId` dkk tetap menghormati scope.
- Timeline pada `GET /lesson-requests/:id` berisi activity permohonan urut waktu.

### 7.5 Regresi & Integrasi

- Alur pendaftaran, matching, tawaran (termasuk aturan duplikasi tutor dan pending per slot), sesi, verifikasi, billing, payout, laporan tetap berjalan.
- `GET /schedules` dan `GET /assignments/:assignmentId/schedule` menampilkan pola efektif/adjustment dengan benar untuk slot temporary/permanent/leave/termination.
- Endpoint pihak lain (`PARENT`/`TUTOR` lain) mengembalikan `403`/`404`; tidak ada kebocoran data permohonan/activity.
