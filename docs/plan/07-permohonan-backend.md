# Plan — Implementasi Backend Permohonan & Activity Log

**Modul:** `09-permohonan` (baru), integrasi ke `06-tutor-matching`, `07-lesson-sessions`
**Fase:** 6
**Rujukan:** `../PRD.md` §10–§13; `../spec/09-permohonan.md`, `../spec/07-lesson-sessions.md`, `../spec/06-tutor-matching.md`

## 1. Ringkasan

Plan ini menjelaskan implementasi backend modul permohonan per slot jadwal rutin:

- perubahan jadwal sementara/permanen (hari & jam saja);
- cuti les serta perpendekan/pembatalan cuti;
- berhenti les (Wali Murid) / berhenti mengajar (Tutor) dengan persetujuan Admin;
- negosiasi dua pihak (accept/reject/counter-offer) dan keputusan Admin;
- penyesuaian jadwal efektif (`schedule_slot_adjustments`) yang dibaca absensi dan listing jadwal;
- plotting ulang tutor pengganti setelah tutor berhenti mengajar (`tutor_offers.superseded_at`);
- activity log append-only untuk seluruh pengajuan, keputusan, penolakan, penerapan efek, dan pencabutan.

Semua kontrak perilaku mengikuti SPEC 09 yang berstatus **Planned**. Plan ini hanya mencakup backend; frontend tidak termasuk.

## 2. Ruang Lingkup

### Termasuk
- Schema dan migrasi baru (enum, 3 tabel baru, perubahan 2 tabel existing).
- Modul baru `src/modules/lesson-requests` (controllers, services, DTO).
- Shared service resolusi jadwal efektif di modul sesi.
- Perubahan `LessonSessionsService` dan `LessonSchedulesService` untuk membaca adjustment.
- Perubahan `OffersService` untuk mendukung accepted offer `superseded` dan penawaran pengganti.
- Pendaftaran modul di `AppModule`.
- Unit test dan update test existing yang terdampak.

### Tidak termasuk
- UI/frontend.
- Notifikasi email/push.
- Perubahan perhitungan billing/payout (hanya membaca sesi yang valid).
- Perubahan mapel, penggantian tutor melalui request, atau permohonan gabungan multi-slot.
- Pembatalan `TERMINATION` yang sudah disetujui.
- Perpanjangan cuti (dibuat sebagai `LEAVE` baru).

## 3. Keputusan Desain Kunci

| Keputusan | Implementasi |
| --- | --- |
| Base slot tidak diubah | Semua efek permohonan disimpan di `schedule_slot_adjustments`; `lesson_schedule_slots` tetap menjadi pola asal/history |
| Permohonan per slot | `lesson_requests.schedule_slot_id` not null; satu pending per slot via partial unique |
| Persetujuan | `SCHEDULE_CHANGE`/`LEAVE`/`LEAVE_CHANGE` → `PENDING_RESPONSE` (Wali ↔ Tutor); `TERMINATION` → `PENDING_ADMIN` |
| Negosiasi | Terms terkini disimpan di `lesson_requests`; riwayat terms ada di `activity_logs.metadata`; `last_proposed_by` menentukan responder |
| Konflik non-blocking | Bentrok slot/ketersediaan tutor hanya `warnings` di response dan metadata log |
| Tanggal | Minimal hari ini (UTC); expiry lazy saat `hari ini > effective_from`; hari-H masih dapat diproses |
| Sesi existing | Hanya sesi `PENDING_VERIFICATION`/`COMPLETED` yang menghalangi permohonan pada tanggal terdampak |
| Sesi & absensi | Absensi membaca jadwal efektif; menyimpan `schedule_adjustment_id`; tanggal blokir ditolak `409` |
| Berhenti oleh Tutor | Accepted offer diisi `superseded_at` agar Admin bisa menawarkan tutor pengganti |
| Berhenti oleh Wali | Accepted offer tidak di-supersede; slot berhenti permanen |
| Activity log | Append-only; ditulis dalam transaksi yang sama dengan perubahan state/effect; note wajib untuk reject/revoke |

## 4. Perubahan Database

### 4.1 Enum (`schema/enums.ts`)
Tambah:
- `lesson_request_type`: `SCHEDULE_CHANGE`, `LEAVE`, `LEAVE_CHANGE`, `TERMINATION`
- `lesson_request_status`: `PENDING_RESPONSE`, `PENDING_ADMIN`, `APPROVED`, `REJECTED`, `CANCELLED`, `EXPIRED`
- `schedule_change_mode`: `TEMPORARY`, `PERMANENT`
- `leave_change_action`: `SHORTEN`, `CANCEL`
- `slot_adjustment_kind`: `TEMPORARY_CHANGE`, `PERMANENT_CHANGE`, `LEAVE`, `TERMINATION`
- `slot_adjustment_status`: `ACTIVE`, `CANCELLED`
- `activity_actor_role`: `ADMIN`, `TUTOR`, `PARENT`, `SYSTEM`
- `activity_action`: `REQUEST_CREATED`, `REQUEST_COUNTER_OFFERED`, `REQUEST_ACCEPTED`, `REQUEST_REJECTED`, `REQUEST_CANCELLED`, `REQUEST_EXPIRED`, `REQUEST_ADMIN_APPROVED`, `REQUEST_ADMIN_REJECTED`, `REQUEST_REVOKED`, `ADJUSTMENT_CREATED`, `ADJUSTMENT_UPDATED`, `ADJUSTMENT_CANCELLED`, `TUTOR_OFFER_SUPERSEDED`

Export tipe TypeScript setiap enum mengikuti pola existing.

### 4.2 File schema baru: `schema/lesson-requests.ts`

**`lesson_requests`**
- Kolom: `id`, `type`, `status`, `schedule_slot_id`, `requester_id`, `requester_role`, `reason`, `change_mode`, `new_day_of_week`, `new_start_time`, `new_end_time`, `effective_from`, `effective_to`, `leave_change_action`, `target_request_id`, `last_proposed_by`, `resolution_note`, `resolved_by`, `resolved_at`, `created_at`, `updated_at`.
- FK `schedule_slot_id` → `lesson_schedule_slots.id` (restrict).
- FK `requester_id`, `last_proposed_by`, `resolved_by` → `users.id` (restrict).
- FK `target_request_id` → self `lesson_requests.id` (restrict).
- Check per tipe sesuai SPEC 09 §2 (field wajib/null, `effective_to >= effective_from`, `new_end_time > new_start_time`, `new_day_of_week` 1–7).
- Partial unique index `lesson_requests_one_pending_per_slot` pada `(schedule_slot_id)` dengan `status IN ('PENDING_RESPONSE', 'PENDING_ADMIN')`.
- Index: slot, status, type, requester, effective_from.

**`schedule_slot_adjustments`**
- Kolom: `id`, `schedule_slot_id`, `request_id` (unique), `kind`, `status`, `effective_from`, `effective_to`, `new_day_of_week`, `new_start_time`, `new_end_time`, `cancelled_by`, `cancelled_at`, `cancel_reason`, `created_at`, `updated_at`.
- FK ke `lesson_schedule_slots` dan `lesson_requests` (restrict), `cancelled_by` → `users` (set null).
- Check per `kind` dan konsistensi status pembatalan.
- Index: slot, request, effective range, status.

**`activity_logs`**
- Kolom: `id`, `actor_id`, `actor_role`, `action`, `entity_type`, `entity_id`, `request_id`, `student_id`, `schedule_slot_id`, `summary`, `note`, `metadata` (jsonb default `{}`), `created_at`.
- FK: `actor_id` users set null; `request_id` lesson_requests restrict; `student_id` students restrict; `schedule_slot_id` lesson_schedule_slots restrict.
- Index: created_at, request_id, entity, student_id, schedule_slot_id, actor_id.
- Tidak ada `updated_at`; tidak ada endpoint ubah/hapus.

### 4.3 Perubahan schema existing

- `schema/lesson-sessions.ts`
  - Tambah `schedule_adjustment_id` nullable FK `schedule_slot_adjustments.id` (set null) + index.
- `schema/tutor-matching.ts`
  - Tambah `superseded_at` nullable pada `tutor_offers`.
  - Ubah partial unique `tutor_offers_one_accepted_per_slot` menjadi `status = 'ACCEPTED' AND superseded_at IS NULL`.
- `schema/index.ts`
  - Export `lesson-requests.js`.

### 4.4 Migrasi

1. Setelah schema diubah, jalankan `bun run db:generate`.
2. Review migration: pastikan drop/recreate partial index `tutor_offers_one_accepted_per_slot` sesuai kondisi baru dan semua check/FK/index terbentuk.
3. Jalankan `bun run db:migrate` saat implementasi; tidak ada migrasi data khusus karena modul baru.

## 5. Struktur Modul & File Map

```text
src/modules/lesson-requests/
  lesson-requests.module.ts
  lesson-request.util.ts
  controllers/
    lesson-requests.controller.ts
    activities.controller.ts
  dto/
    create-lesson-request.dto.ts
    lesson-request-action.dto.ts
    counter-offer.dto.ts
    list-lesson-requests-query.dto.ts
    list-activities-query.dto.ts
    lesson-request-response.dto.ts
    activity-log-response.dto.ts
  services/
    lesson-requests.service.ts
    lesson-request-decisions.service.ts
    lesson-request-context.service.ts
    lesson-request-validation.service.ts
    activity-logs.service.ts

src/modules/lesson-sessions/
  services/effective-schedule.service.ts   (baru)
  services/lesson-sessions.service.ts      (ubah)
  services/lesson-schedules.service.ts     (ubah)
  dto/lesson-schedule.dto.ts               (ubah)
  dto/schedule-response.dto.ts             (ubah)
  dto/session-response.dto.ts              (ubah)
  lesson-sessions.module.ts                (ubah: provider + export)

src/modules/matching/
  services/offers.service.ts               (ubah)
  dto/offer-response.dto.ts                (ubah)

src/app.module.ts                          (ubah: daftarkan LessonRequestsModule)
src/infrastructure/database/schema/
  enums.ts                                 (ubah)
  lesson-requests.ts                       (baru)
  lesson-sessions.ts                       (ubah)
  tutor-matching.ts                        (ubah)
  index.ts                                 (ubah)
```

## 6. Detail Implementasi

### 6.1 Helper domain (`lesson-request.util.ts`)

Fungsi murni yang diuji terpisah:
- tanggal UTC: `todayUtcDateOnly`, validasi format `YYYY-MM-DD`, perbandingan tanggal, `addDays`, `isDateInRange`.
- interval: `rangesOverlap({ from, to })` dengan `to = null` berarti tak terhingga; dukung interval sebelum/sesudah.
- waktu: konversi `HH:mm` ↔ menit, hitung `endTime = startTime + durasi slot asal`, tolak hasil melewati 24:00 atau tidak valid.
- pola slot: deteksi overlap hari+jam untuk warnings (`slotsOverlap` dapat dibuat shared atau utility baru).
- mapping terms request ↔ kolom DB ↔ bentuk response.

Catatan: `todayDateOnly()` existing memakai waktu lokal; modul permohonan wajib memakai tanggal UTC sesuai SPEC. Jangan mengubah perilaku absensi existing tanpa alasan.

### 6.2 Resolver jadwal efektif (`EffectiveScheduleService`)

Diletakkan di modul `lesson-sessions` dan diekspor agar dapat dipakai modul permohonan serta sesi.

Methods:
- `resolveForSlotDate(dbOrTx, scheduleSlotId, date)`:
  - query adjustment `ACTIVE` pada slot dengan `effective_from <= date` dan (`effective_to IS NULL` atau `date <= effective_to`);
  - tidak ada → pola asal;
  - `LEAVE`/`TERMINATION` → `{ blocked: true, reason }`;
  - `TEMPORARY_CHANGE`/`PERMANENT_CHANGE` → `{ blocked: false, dayOfWeek: newDay, startTime: newStart, endTime: newEnd, adjustmentId }`.
- `loadActiveAdjustments(slotIds)` dan `computeEffectiveState(slot, adjustments, today)` untuk listing:
  - `ACTIVE`, `CHANGED`, `ON_LEAVE`, `STOPPED`, atau `UPCOMING_CHANGE`/`UPCOMING_LEAVE`/`UPCOMING_TERMINATION`.
- Semua query menerima `DB` atau `tx` agar dapat dipanggil di dalam transaksi permohonan maupun absensi.

### 6.3 Activity Log (`ActivityLogsService`)

- `write(tx, entry)`: insert `activity_logs` dalam transaksi pemanggil. Field wajib: `actorRole`, `action`, `entityType`, `entityId`, `summary`; opsional `actorId`, `requestId`, `studentId`, `scheduleSlotId`, `note`, `metadata`.
- `findForRequest(requestId)`: timeline urut `created_at asc`.
- `findAll(user, query)`: paginasi + filter `requestId`, `studentId`, `scheduleSlotId`, `action`, `entityType`, `dateFrom`, `dateTo`; scoping:
  - `ADMIN`: semua;
  - `PARENT`: `student_id` milik siswa `students.parent_id = user.id` (atau request terkait siswa);
  - `TUTOR`: `schedule_slot_id` pada assignment milik tutor;
  - activity tanpa student/slot hanya untuk Admin.
- Mapping respons dengan join `users` untuk `actor` (null untuk `SYSTEM`).

### 6.4 Context, validasi, dan warning

**`LessonRequestContextService`**
- Load konteks slot: `lesson_schedule_slots` + `lesson_schedules` + `student_assignments` + `student_registrations` + `students` + tutor user (`users`).
- Helper:
  - `ensureSlotExists` → `404`;
  - `ensureCanView(user, context)` → Admin / parent pemilik / tutor pemilik, selain itu `403`;
  - `ensureRequester(user, context, role)` → hanya `PARENT`/`TUTOR` pemilik; Admin tidak dapat create;
  - `getCounterparty(context)` dan `isResponder(...)` berdasarkan `last_proposed_by`;
  - `availableActions(user, request, context)` → daftar `ACCEPT|REJECT|COUNTER_OFFER|CANCEL|APPROVE|REVOKE`.

**`LessonRequestValidationService`**
- `validateTerms(type, terms, context, requestId?)` untuk create/counter-offer:
  - tanggal minimal hari ini; per tipe sesuai SPEC 09 §3.2;
  - hitung `new_end_time` dari durasi slot;
  - tolak hari & jam sama persis dengan pola efektif slot saat pengajuan;
  - `LEAVE_CHANGE`: target harus `LEAVE` `APPROVED` slot sama, adjustment `ACTIVE`, cuti belum berakhir; aturan `SHORTEN`/`CANCEL`.
- `validateForApply(tx, type, terms, context, requestId?)` di dalam lock:
  - slot & schedule aktif; tidak ada `TERMINATION` aktif yang membuat rentang terlarang;
  - satu pending per slot (create);
  - overlap adjustment `ACTIVE` (kecuali termination/leave change);
  - sesi `PENDING_VERIFICATION`/`COMPLETED` pada tanggal terdampak;
  - tutor `ACTIVE` dan registrasi `VERIFIED`.
- `buildWarnings(tx, context, terms)` untuk `SCHEDULE_CHANGE`:
  - `STUDENT_SLOT_CONFLICT`: bandingkan pola baru dengan jadwal efektif slot lain milik siswa;
  - `TUTOR_SLOT_CONFLICT`: bandingkan dengan jadwal efektif slot lain milik tutor;
  - `TUTOR_UNAVAILABLE`: tidak ada `tutor_availabilities` yang mencakup hari + rentang jam baru.
  - Warnings tidak melempar error; dikembalikan di response dan disimpan di metadata log saat create/counter/accept.

### 6.5 Service permohonan (`LessonRequestsService`)

Tanggung jawab: list, detail, create, counter-offer, cancel, expiry lazy.

- **Expiry lazy** `expireStalePending(tx/db, scope?)`:
  - cari pending `PENDING_RESPONSE`/`PENDING_ADMIN` yang `today > effective_from` (atau `LEAVE_CHANGE` dengan target cuti tidak aktif/berakhir);
  - update status `EXPIRED`, `resolved_at`, log `REQUEST_EXPIRED` dengan `actor_role = SYSTEM`, `actor_id = null`;
  - dipanggil sebelum list/detail dan di dalam lock sebelum aksi.
- **`create(user, dto)`**
  - load context & `ensureRequester`;
  - ambil lock per slot dalam transaksi (`pg_advisory_xact_lock(hashtext('schedule-slot:' || slotId))`);
  - validasi terms + aturan apply-create; hitung warnings;
  - insert `lesson_requests` (`status` `PENDING_RESPONSE` atau `PENDING_ADMIN`, `last_proposed_by = requester`, `resolved_by/at` null);
  - log `REQUEST_CREATED` + metadata terms & warnings;
  - tangkap `23505` partial unique pending → `409`.
- **`counterOffer(user, id, dto)`**
  - load request + context, expiry check, lock slot;
  - pastikan status `PENDING_RESPONSE`, tipe bukan `TERMINATION`, dan `user.id` adalah responder aktif;
  - validasi terms baru (tanpa membuat request baru), hitung warnings;
  - update terms + `last_proposed_by = user.id`, `updated_at`;
  - log `REQUEST_COUNTER_OFFERED` dengan `previousTerms`, `newTerms`, `warnings`.
- **`cancel(user, id, dto)`**
  - hanya `requester_id`, status pending;
  - update `CANCELLED`, `resolved_by = user`, `resolved_at`, `resolution_note = note ?? null`; log `REQUEST_CANCELLED`.
- **`findAll(user, query)`**
  - jalankan expiry lazy; query join context (student, slot, tutor, requester/lastProposedBy) dengan scoping role; filter `status`, `type`, `studentId`, `scheduleSlotId`, `createdFrom`, `createdTo`; paginasi dan sort default `created_at desc`.
  - mapping `LessonRequestSummary` (terms nullable sesuai tipe).
- **`findOne(user, id)`**
  - expiry lazy; `ensureCanView`; load detail:
    - counterparty, warnings terkini (hitung ulang untuk `SCHEDULE_CHANGE` pending),
    - `availableActions` untuk pemanggil,
    - adjustment terkait (termasuk untuk `LEAVE_CHANGE` cuti asal; untuk `TERMINATION` semua adjustment slot terdampak),
    - timeline `activity_logs` request.
  - mapping `LessonRequestDetail`.

### 6.6 Service keputusan & penerapan (`LessonRequestDecisionsService`)

Tanggung jawab: accept, reject, approve, admin-reject, revoke, penerapan efek. Semua mutasi dalam transaksi + lock slot + re-validasi.

- **`accept(user, id, dto)`**
  - expiry check, lock slot, pastikan `PENDING_RESPONSE` dan user = responder aktif (bukan `last_proposed_by`);
  - validasi ulang `validateForApply`;
  - terapkan sesuai tipe:
    - `SCHEDULE_CHANGE`: insert adjustment `TEMPORARY_CHANGE`/`PERMANENT_CHANGE` (`status ACTIVE`, `request_id`);
    - `LEAVE`: insert adjustment `LEAVE`;
    - `LEAVE_CHANGE`: update adjustment cuti asal:
      - `SHORTEN`: set `effective_to = newEndDate`;
      - `CANCEL`: jika `today <= effective_from` → status `CANCELLED` + `cancelled_by`, `cancelled_at`, `cancel_reason`; jika sudah berjalan → `effective_to = today - 1 hari`;
  - update request `APPROVED`, `resolved_by`, `resolved_at`, `resolution_note` (note opsional);
  - log `REQUEST_ACCEPTED`, lalu `ADJUSTMENT_CREATED`/`ADJUSTMENT_UPDATED`/`ADJUSTMENT_CANCELLED` dengan before/after.
- **`reject(user, id, dto)`**
  - note wajib;
  - `PENDING_RESPONSE`: responder aktif; `PENDING_ADMIN`: hanya Admin;
  - update `REJECTED`, `resolution_note`, `resolved_by/at`; log `REQUEST_REJECTED` atau `REQUEST_ADMIN_REJECTED`.
- **`approve(user, id, dto)`** (Admin)
  - hanya `TERMINATION` `PENDING_ADMIN`, belum expired;
  - validasi apply;
  - insert adjustment `TERMINATION`;
  - tangani adjustment `ACTIVE` lain pada slot:
    - `effective_from >= termination.effective_from` → ubah `CANCELLED` + log `ADJUSTMENT_CANCELLED`;
    - `effective_from < termination.effective_from` dan (`effective_to IS NULL` atau `effective_to >= termination.effective_from`) → set `effective_to = termination.effective_from - 1 hari` + log `ADJUSTMENT_UPDATED`;
  - jika `requester_role = 'TUTOR'` → ambil accepted offer slot (`lesson_schedule_slots.accepted_offer_id`), set `tutor_offers.superseded_at = now()`, log `TUTOR_OFFER_SUPERSEDED`;
  - jika `requester_role = 'PARENT'` → tidak supersede;
  - update request `APPROVED`; log `REQUEST_ADMIN_APPROVED`.
- **`revoke(user, id, dto)`** (Admin)
  - hanya `SCHEDULE_CHANGE`/`LEAVE` `APPROVED` dengan `effective_from > today`; note wajib;
  - set adjustment terkait `CANCELLED` (`cancelled_by = admin`, `cancelled_at`, `cancel_reason = note`);
  - request `CANCELLED`; log `REQUEST_REVOKED`.

### 6.7 Controller & endpoint

**`LessonRequestsController`** (`@Controller('lesson-requests')`, `@ApiBearerAuth`, `@Roles` per endpoint):
- `POST /lesson-requests` — `PARENT`, `TUTOR`
- `GET /lesson-requests` — `ADMIN`, `PARENT`, `TUTOR`
- `GET /lesson-requests/:id` — `ADMIN`, `PARENT`, `TUTOR`
- `POST /lesson-requests/:id/accept` — `PARENT`, `TUTOR`
- `POST /lesson-requests/:id/reject` — `PARENT`, `TUTOR`, `ADMIN`
- `POST /lesson-requests/:id/counter-offer` — `PARENT`, `TUTOR`
- `POST /lesson-requests/:id/cancel` — `PARENT`, `TUTOR`
- `POST /lesson-requests/:id/approve` — `ADMIN`
- `POST /lesson-requests/:id/revoke` — `ADMIN`
- Semua param id memakai `ParseUUIDPipe`; Swagger `@ApiOperation/@ApiResponse/@ApiParam` lengkap.

**`ActivitiesController`** (`@Controller('activities')`):
- `GET /activities` — `ADMIN`, `PARENT`, `TUTOR`; query paginasi + filter; scoping di service.

### 6.8 DTO

- `CreateLessonRequestDto`: `type` + field kondisional; gunakan `@ValidateIf`/`@IsOptional`/`@IsIn`/`@IsInt`/`@Min`/`@Max`/`@Matches` (`HH:mm`)/`@IsDateOnly` (validator existing) dan `@MaxLength`. Service tetap memvalidasi aturan per tipe secara eksplisit.
- Action DTO:
  - `note` opsional untuk accept/cancel/approve;
  - `note` wajib non-kosong (trim) untuk reject/admin reject/revoke — tiru pola `RejectRegistrationDto`.
- `CounterOfferDto`: field terms sesuai tipe (`changeMode`, `newDayOfWeek`, `newStartTime`, `effectiveFrom`, `effectiveTo`; atau `startDate`/`endDate`; atau `action`/`newEndDate`) + `note` opsional.
- List query DTO memperluas `PaginationQueryDto`/`ListQueryDto` sesuai konvensi.
- Response DTO sesuai SPEC 09 §5; `@ApiProperty` lengkap termasuk nullable.

### 6.9 Integrasi Sesi Les & Listing Jadwal (SPEC 07)

**`LessonSessionsService.submitAttendance`**
- Setelah validasi file, material, dan load slot/ownership:
  - panggil `EffectiveScheduleService.resolveForSlotDate(db, scheduleSlotId, dto.sessionDate)`;
  - jika `blocked` (`LEAVE`/`TERMINATION`) → `ConflictException` `409`;
  - bandingkan hari `sessionDate` dengan `dayOfWeek` efektif (bukan hanya `slot.dayOfWeek`);
  - snapshot `start_time`/`end_time` memakai jam efektif;
  - insert `schedule_adjustment_id` = adjustment id (atau null untuk pola asal).
- Audit dan update mapping `LessonSessionDto` di `loadDetail`, `findAll`, dan DTO `session-response.dto.ts` agar menyertakan `scheduleAdjustmentId`.

**`LessonSchedulesService`**
- `getForAssignment`: load adjustment `ACTIVE` per slot; response `slots[]` tambah `adjustments` dan `effectiveState`.
- `findAll`: load adjustment batch untuk slot yang dikembalikan; slot dengan `effectiveState = 'STOPPED'` tidak ditampilkan sebagai aktif efektif; tambahkan `adjustments`/`effectiveState` ke `ScheduleSlotItemDto`.
- `findOne`: tambahkan `adjustments`/`effectiveState` pada detail slot.
- Update `lesson-schedule.dto.ts`, `schedule-response.dto.ts`.

### 6.10 Integrasi Matching (SPEC 06)

**`OffersService`**
- `createOffer`:
  - pengecekan accepted offer: tambah `isNull(tutorOffers.supersededAt)` pada query accepted;
  - pengecekan active slot untuk `registrationSlotId`: hanya blokir bila ada `lesson_schedule_slots` aktif yang accepted offer-nya belum `superseded` (join `tutor_offers` pada `acceptedOfferId` + `isNull(supersededAt)`);
  - aturan duplikasi `(registration_slot_id, tutor_id)` tetap.
- `accept`:
  - query accepted offer memakai `status = 'ACCEPTED' AND superseded_at IS NULL`;
  - query active slot/konflik jadwal hanya mempertimbangkan slot yang accepted offer-nya belum `superseded` (join `tutor_offers` on `lessonScheduleSlots.acceptedOfferId` dan `isNull(tutorOffers.supersededAt)`);
  - pembuatan assignment/schedule/slot baru tetap; slot lama tidak dihapus.
- `findAll`/`loadDetail`/`mapSummary`: tambah `supersededAt`; DTO `OfferSummaryDto` tambah field nullable.
- Pastikan skenario lama (pending/accepted normal) tidak berubah.

### 6.11 Wiring

- `LessonRequestsModule`:
  - `imports: [LessonSessionsModule]` (untuk `EffectiveScheduleService`);
  - controllers: `LessonRequestsController`, `ActivitiesController`;
  - providers: semua service modul;
  - exports bila diperlukan.
- `LessonSessionsModule`: tambah `EffectiveScheduleService` di providers dan exports.
- `AppModule`: tambah `LessonRequestsModule` imports.
- Cek tidak ada circular dependency.

## 7. Checklist Kasus Khusus

Implementasi wajib menangani (detail di SPEC 09 §3 & §7):
- Satu pending per slot; partial unique + lock; `23505` → `409`.
- Create/counter/apply menolak tanggal mundur, format salah, `TEMPORARY` tanpa `effectiveTo`, `PERMANENT` dengan `effectiveTo`, `leave end < start`, jadwal baru sama persis.
- Expiry lazy: `today > effective_from`; hari-H masih dapat diproses; `LEAVE_CHANGE` expired bila cuti asal berakhir/dibatalkan.
- Sesi existing `PENDING_VERIFICATION`/`COMPLETED` menghalangi; `SCHEDULED`/`ABSENT`/`CANCELLED` tidak.
- Overlap adjustment aktif pada slot ditolak; terminal/berhenti boleh memangkas/membatalkan adjustment lain; `LEAVE_CHANGE` mengubah cuti asal.
- Temporary change: dalam rentang hanya pola baru; setelah `endDate` pola asal kembali; permanent berlaku sejak `effectiveFrom` seterusnya.
- Leave: blokir absensi inklusif rentang; tidak ada sesi/tagihan/honor; cuti berakhir otomatis kembali normal.
- Leave change `SHORTEN`: validasi batas tanggal (belum mulai vs sedang berjalan); `CANCEL`: belum mulai → adjustment `CANCELLED`, sedang berjalan → `effective_to = hari ini - 1`.
- Termination: hanya Admin; reject note wajib; sesi sebelum efektif tetap sah; future adjustment dibatalkan/dipotong; `PENDING_VERIFICATION` sebelum efektif tetap bisa diverifikasi.
- Termination Tutor → `superseded_at` accepted offer + log; re-offer/re-accept tutor pengganti; Termination Wali → tidak supersede.
- Admin revoke hanya `SCHEDULE_CHANGE`/`LEAVE` approved yang `effective_from > today`; `LEAVE_CHANGE` dan `TERMINATION` tidak dapat di-revoke.
- Conflict warnings muncul tanpa memblokir; disimpan di metadata activity saat create/counter/accept.
- Semua penolakan/pencabutan Admin wajib `note`; tersimpan di `activity_logs.note` dan `lesson_requests.resolution_note`.
- Activity log append-only, role scoping, metadata before/after; timeline detail di `GET /lesson-requests/:id`.
- Absensi memakai `schedule_adjustment_id` yang benar; listing jadwal menampilkan adjustment/effectiveState; slot stopped tidak tampil sebagai aktif efektif.

## 8. Strategi Test

Mengikuti gaya existing: unit test Vitest dengan mock query chain Drizzle dan `AuthUser` fixtures. Sebaiknya buat factory mock select/insert/update/transaction yang reusable di test modul baru untuk mengurangi boilerplate.

### Test baru
- `lesson-request.util.spec.ts`: tanggal UTC, interval overlap (termasuk open-ended), hitung endTime, validasi format, warning pattern overlap.
- `effective-schedule.service.spec.ts`: resolusi base/temporary/permanent/leave/termination; `effectiveState` semua nilai.
- `lesson-requests.service.spec.ts`: create per tipe, ownership 403/404, validasi tanggal/sesi/overlap, satu pending, warnings non-blocking, counter-offer (responder berpindah, terms lama/baru), cancel, expiry lazy, list/detail scoping.
- `lesson-request-decisions.service.spec.ts`: accept semua tipe, reject note wajib, approve/admin reject termination, trim/cancel adjustment, supersede (tutor) vs non-supersede (parent), leave change shorten/cancel (sebelum & saat berjalan), revoke admin, activity log dipanggil dalam transaksi.
- `activity-logs.service.spec.ts`: write, list filter, scoping role, metadata, actor SYSTEM.
- DTO validation tests bila diperlukan (note wajib, field kondisional).

### Test existing yang diupdate
- `lesson-sessions.service.spec.ts`: absensi blocked leave/termination (`409`), hari efektif, jam efektif, `scheduleAdjustmentId`; existing tests tetap lulus.
- `lesson-schedules.service.spec.ts`: adjustment/effectiveState di `getForAssignment`/`findOne`/`findAll`; exclusion `STOPPED` di listing.
- `offers.service.spec.ts`: accepted superseded diabaikan, re-offer/re-accept berhasil, duplikasi tutor tetap ditolak, regresi pending/accepted biasa.

### Matriks minimal yang harus tercakup
- Semua poin SPEC 09 §7.1–§7.5:
  - create/validasi, alur persetujuan & negosiasi, efek jadwal & kejadian, warning & activity log, regresi & integrasi.
- Pastikan billing/payout tidak berubah: sesi sebelum blokir tetap dihitung; sesi tanggal blokir tidak bisa dibuat.

## 9. Urutan Eksekusi (Milestone)

| Milestone | Deliverable | Verifikasi |
| --- | --- | --- |
| M1 — Schema | Enum, 3 tabel baru, kolom existing, migrasi | `bun run db:generate`, review migration, `bun run build` |
| M2 — Helper & Effective Schedule | `lesson-request.util.ts`, `EffectiveScheduleService`, unit test | test util + effective schedule |
| M3 — Activity Log | `ActivityLogsService`, DTO, controller, scoping | test activity log |
| M4 — Core Permohonan | Context, validation, `LessonRequestsService`, controller create/list/detail/counter/cancel | unit test service |
| M5 — Keputusan & Efek | `LessonRequestDecisionsService` (accept/reject/approve/revoke/apply) | unit test decisions |
| M6 — Integrasi Sesi/Jadwal | `LessonSessionsService`, `LessonSchedulesService`, DTO, update test | test sesi + jadwal |
| M7 — Integrasi Matching | `OffersService` superseded + DTO + test | test offers |
| M8 — Wiring & Verifikasi Akhir | `AppModule`, module wiring, lint/build/test penuh | semua perintah verifikasi |

Urutan disarankan tidak dilompati karena M6/M7 bergantung pada schema dan resolver di M1–M2.

## 10. Verifikasi & Kriteria Selesai

Perintah:
```bash
bun run db:generate
bun run db:migrate
bun run lint
bun run build
bun run test
bun run test:e2e   # bila environment database e2e tersedia
```

Kriteria selesai:
- Semua endpoint SPEC 09 §4 terimplementasi dengan guard/role/Swagger.
- Seluruh aturan dan kasus khusus SPEC 09 §3 tertangani.
- Test baru dan test existing lulus; lint/build lulus; migrasi dapat dijalankan bersih.
- Tidak ada perubahan perilaku billing/payout di luar blokir sesi yang diharapkan.
- Integrasi absensi, listing jadwal, dan matching berjalan sesuai SPEC 06/07/09.
- Setelah terimplementasi dan teruji, status SPEC 09 di `spec/README.md` dan header SPEC diubah dari `Planned` menjadi `Implemented`.

## 11. Risiko & Catatan Implementasi

- **Partial unique index existing**: perubahan kondisi `tutor_offers_one_accepted_per_slot` harus direview di migration agar tidak menghapus data; index hanya dibuat ulang.
- **Locking**: semua aksi final permohonan memakai advisory lock per slot + re-validasi di dalam transaksi untuk mencegah race antara dua permohonan/penerimaan.
- **Expiry lazy** menulis ke DB saat read; bungkus dalam transaksi dan hindari log ganda bila request sudah `EXPIRED`/terminal.
- **Timezone**: modul permohonan memakai tanggal UTC (`todayUtcDateOnly`), sementara helper existing `todayDateOnly` memakai waktu lokal; jangan mencampur keduanya.
- **Matching re-offer**: pengecekan active slot/konflik di `OffersService` harus mengabaikan slot yang accepted offer-nya `superseded`, tetapi absensi tetap memblokir slot lama melalui adjustment `TERMINATION`.
- **Response existing**: penambahan field (`scheduleAdjustmentId`, `adjustments`, `effectiveState`, `supersededAt`) bersifat aditif; pastikan seluruh mapper/DTO konsisten agar test lama tidak gagal karena shape berubah.
- **JSON metadata**: gunakan tipe yang aman untuk Drizzle `jsonb`; pastikan nilai dapat di-serialize (tanggal sebagai string).
