# Plan — Implementasi Pemisahan Data Siswa dari Pendaftaran

**Modul:** `12-student-data` (baru), revisi `04-student-registration`, `06-tutor-matching`, `07-lesson-sessions`, `09-permohonan`
**Fase:** 2 (berdampak ke modul Fase 4–6)
**Rujukan:** `../PRD.md` §5, §7, §9, §10, §13; `../spec/12-student-data.md`, `../spec/04-student-registration.md`, `../spec/06-tutor-matching.md`, `../spec/07-lesson-sessions.md`, `../spec/09-permohonan.md`

## 1. Ringkasan dan Keputusan Final

- **Data siswa menjadi entitas mandiri** dari pendaftaran. Wali Murid memiliki menu **Anak Saya**; Admin memiliki menu **Data Siswa**.
- Wali Murid dan Admin dapat membuat serta mengubah profil siswa sesuai kewenangan. Satu siswa dapat memiliki **banyak pendaftaran** sepanjang waktu.
- Form pendaftaran memiliki dua mode:
  - **Anak Terdaftar**: memilih `studentId` yang sudah ada; tidak membuat siswa baru.
  - **Anak Baru**: membuat profil siswa + pendaftaran dalam satu transaksi.
- Perubahan kelas dalam **jenjang yang sama** tidak memerlukan pendaftaran baru dan tidak menghentikan jadwal les.
- Perubahan **jenjang** (mis. SD → SMP):
  - oleh Wali Murid hanya boleh bila siswa belum memiliki pendaftaran `VERIFIED`;
  - setelah ada les aktif hanya Admin yang boleh;
  - sebelum Admin mengonfirmasi, UI menampilkan **alert dampak** (jumlah jadwal rutin aktif, tawaran pending, permohonan pending);
  - saat dikonfirmasi, seluruh jadwal rutin aktif siswa **otomatis dihentikan efektif hari perubahan** melalui adjustment `TERMINATION` (`source = STUDENT_LEVEL_CHANGE`), accepted offer ditandai `superseded`, tawaran `PENDING` dibatalkan (`CANCELLED`), permohonan pending pada slot terdampak dibatalkan, dan slot pendaftaran divalidasi/dihitung ulang terhadap jenjang baru;
  - seluruh perubahan berjalan atomik dan dicatat di activity log.
- Setiap catatan sesi menyimpan **snapshot jenjang** (`student_level_id`) saat absensi dicatat. Sesi `PENDING_VERIFICATION` yang diverifikasi setelah perubahan jenjang tetap memakai jenjang lama; sesi `COMPLETED` tidak berubah.
- Admin dapat memplot ulang tutor untuk jenjang baru memakai alur matching/tawaran yang sudah ada.

## 2. Ruang Lingkup

### Termasuk

- Perubahan schema + migrasi data (student_id non-unik, snapshot jenjang sesi, enum tawaran, source adjustment, activity action).
- Modul backend baru `students` (`/students`) dengan scoping `PARENT`/`ADMIN`.
- Revisi payload dan perilaku modul `registrations`.
- Perubahan transaksi perubahan jenjang di backend (auto-stop jadwal, pembatalan tawaran/permohonan, activity log).
- Perubahan modul `lesson-sessions` (snapshot jenjang saat absensi & verifikasi).
- Perubahan modul `lesson-requests` (adjustment `source`, `request_id` nullable, effect auto termination) dan `matching` (`CANCELLED`).
- Perubahan frontend: library/query/schema baru `students`, form pendaftaran 2 mode, halaman **Anak Saya** & **Data Siswa**, edit pendaftaran hanya jadwal, alert dampak perubahan jenjang, label/badge offer `CANCELLED`, sidebar.
- Update PRD, SPEC, dan test.

### Tidak termasuk

- Permohonan perubahan jenjang oleh Wali Murid setelah les aktif (Opsi A: hanya Admin).
- Penghapusan siswa, pemindahan siswa ke Wali Murid lain, atau perubahan `parent_id` via PATCH.
- Reassignment tutor otomatis; Admin memakai alur matching/tawaran manual yang sudah ada.
- Notifikasi email/push baru untuk pembatalan tawaran/jadwal (bisa ditambahkan terpisah bila diminta).
- Perubahan aturan billing/invoice/payout selain penggunaan snapshot jenjang sesi.

## 3. Perubahan Database & Migrasi

Semua perubahan lewat schema Drizzle lalu `bun run db:generate`; jangan edit SQL manual.

### 3.1 Enum (`src/infrastructure/database/schema/enums.ts`)

- `offer_status`: tambah `CANCELLED`.
- `slot_adjustment_source` (enum baru): `LESSON_REQUEST`, `STUDENT_LEVEL_CHANGE`.
- `activity_action`: tambah `STUDENT_CREATED`, `STUDENT_UPDATED`, `STUDENT_LEVEL_CHANGED`, `TUTOR_OFFER_CANCELLED`.

### 3.2 `student_registrations` (`schema/student-registration.ts`)

- Hapus `.unique()` pada `studentId`; tambah index non-unik `student_registrations_student_id_idx(studentId)`.
- Relasi menjadi one-to-many `students` → `student_registrations`.

### 3.3 `lesson_sessions` (`schema/lesson-sessions.ts`)

- Tambah `studentLevelId: uuid('student_level_id').notNull().references(() => educationLevels.id, { onDelete: 'restrict' })`.
- Tambah index `lesson_sessions_student_level_id_idx(studentLevelId)`.
- Migrasi data: backfill `student_level_id` baris lama dari `student_assignments -> student_registrations -> students -> grades -> level_id` sebelum set `NOT NULL` (gunakan migrasi kustom setelah generate atau alter bertahap; pastikan semua baris existing punya grade valid).
- `completed` snapshot tarif tetap seperti sekarang; snapshot jenjang dipakai untuk resolve tarif verifikasi.

### 3.4 `tutor_offers` (`schema/tutor-matching.ts`)

- Enum status sudah mencakup `CANCELLED`.
- Tidak ada kolom baru; pembatalan tawaran `PENDING` mengubah `status = 'CANCELLED'`, `updated_at = now`, `responded_at` tetap null.
- Partial unique existing tetap: `one_pending_per_slot` hanya status `PENDING`; `one_accepted_per_slot` hanya `ACCEPTED` dan `superseded_at IS NULL`.

### 3.5 `schedule_slot_adjustments` (`schema/lesson-requests.ts`)

- `requestId` diubah menjadi nullable (`uuid('request_id').references(...)`) tetap `.unique()`.
- Tambah `source: slotAdjustmentSourceEnum('source').notNull().default('LESSON_REQUEST')`.
- Tambah check:
  - `(source = 'LESSON_REQUEST' AND request_id IS NOT NULL) OR (source = 'STUDENT_LEVEL_CHANGE' AND request_id IS NULL)`.
- Backfill baris lama `source = 'LESSON_REQUEST'` (default kolom sudah menanganinya).
- Index `request_id` tetap; nullable unique di PostgreSQL mengizinkan banyak null.

### 3.6 `activity_logs`

- Tidak ada perubahan kolom; memakai enum action baru dan `entity_type` yang sudah longgar (`varchar(40)`).
- Untuk aksi otomatis perubahan jenjang, actor = Admin yang melakukan PATCH, actorRole `ADMIN`; `student_id`/`schedule_slot_id` diisi sesuai entitas.

## 4. Backend — Implementasi

### 4.1 Helper bersama

Ekstrak logika yang dipakai `RegistrationsService` dan `StudentsService` agar aturan validasi sama:

- `getGradeWithLevel(db, gradeId)`.
- `resolveActiveTariff(db, levelId, date)`.
- Validasi mapel slot per jenjang (`validateSubjectsForLevel`).
- `prepareSlots(inputs, durationMinutes)` — validasi jam, 24:00, overlap.
- Query/format slot per pendaftaran untuk recalculate `end_time`.

Opsi penempatan: `src/modules/registrations/registration-slot.helpers.ts` + `src/modules/students/student-slot.helpers.ts` atau satu helper netral di `common/`; pilih yang menghindari saling import service. Jangan ubah perilaku validasi existing tanpa test.

### 4.2 Modul baru `src/modules/students/`

```text
src/modules/students/
  students.module.ts
  students.controller.ts
  students.service.ts
  students.service.spec.ts
  students.controller.spec.ts (opsional)
  dto/
    create-student.dto.ts
    update-student.dto.ts
    list-students-query.dto.ts
    student-response.dto.ts
    level-change-impact.dto.ts
```

Daftarkan `StudentsModule` di `src/app.module.ts`.

Endpoint (semua `@Roles('PARENT', 'ADMIN')`):

- `GET /students`
  - PARENT: scope `students.parent_id = user.id`; ADMIN: semua.
  - Query: `page`, `limit` (1–100), `search` (nama siswa/sekolah), `gradeId`, `sortBy` (`name`/`createdAt`/`updatedAt`), `sortOrder`.
  - Response envelope paginasi berisi `StudentSummary` sesuai SPEC 12 §4 (profil + grade/level + `registrationCount` + `latestRegistration`).
- `GET /students/:id`
  - Scope ownership PARENT (milik lain → `404`), ADMIN semua.
  - Response `StudentDetail`: profil + parent + `registrations` riwayat (id, status, workflowStatus, sessionsPerWeek, submittedAt, reviewedAt, createdAt, updatedAt) urut terbaru.
  - `workflowStatus` dapat memakai helper yang sama dengan daftar pendaftaran atau dihitung dari slot terplot.
- `POST /students`
  - PARENT: `parentId = user.id`.
  - ADMIN: wajib `parentId`; validasi user role `PARENT` aktif (tidak ada → `404`, invalid → `400`).
  - Validasi field siswa & grade; insert `students`; tidak membuat pendaftaran; log `STUDENT_CREATED`.
- `PATCH /students/:id`
  - Partial fields (tanpa `parentId`); minimal satu field.
  - Cek ownership; validasi grade bila berubah.
  - Jika `gradeId` beda jenjang:
    - PARENT + siswa punya `VERIFIED` → `409`.
    - PARENT + belum ada `VERIFIED` → langsung, validasi semua pendaftaran `PENDING`/`VERIFIED`.
    - ADMIN → jalankan transaksi auto-stop (4.3).
  - Non-jenjang: update langsung, log `STUDENT_UPDATED`.
- `GET /students/:id/level-change-impact?gradeId=...`
  - Scope ownership; menghitung:
    - `activeScheduleCount`: `lesson_schedule_slots` aktif (schedule & slot aktif) pada assignment milik siswa dengan pendaftaran `VERIFIED`, yang belum punya `TERMINATION ACTIVE` dengan `effective_from <= today`.
    - `pendingOfferCount`: `tutor_offers` `PENDING` pada `registration_schedule_slots` milik pendaftaran `VERIFIED` siswa.
    - `pendingRequestCount`: `lesson_requests` status pending pada `lesson_schedule_slots` terdampak.
  - PARENT tidak eligible → `409`; grade/level sama → `levelChanged=false`, count 0.
  - Dipakai frontend untuk dialog konfirmasi alert.

### 4.3 Transaksi perubahan jenjang Admin (`StudentsService.update`)

Dalam `db.transaction` (pasang advisory lock per siswa bila perlu, misal `hashtext('student:' || studentId)`):

1. Load student + grade lama + level lama.
2. Validasi field profil dan grade baru; resolve tariff aktif jenjang baru.
3. Ambil semua pendaftaran `PENDING`/`VERIFIED` milik siswa; untuk setiap pendaftaran ambil slot + mapel. Validasi mapel tersedia untuk jenjang baru, hitung ulang `endTime`, tolak overlap/24:00/tarif hilang. Simpan hasil slot final untuk update.
4. Jika jenjang berubah (`newLevelId != oldLevelId`):
   - Kunci/ambil seluruh `lesson_schedule_slots` aktif siswa pada pendaftaran `VERIFIED` (`lesson_schedules.is_active` dan `lesson_schedule_slots.is_active`, belum terterminasi efektif hari ini).
   - Untuk tiap slot: buat adjustment `TERMINATION` (`source='STUDENT_LEVEL_CHANGE'`, `requestId=null`, `status='ACTIVE'`, `effectiveFrom=today`, `effectiveTo=null`); bila sudah ada termination future majukan `effectiveFrom=today`; tangani adjustment aktif lain seperti `LessonRequestDecisionsService.approve` termination (cancel mulai >= today, trim yang melintasi today). Bisa ekstrak helper bersama fungsi penerapan termination agar konsisten.
   - Untuk tiap `lesson_schedule_slots` yang dihentikan: set `tutor_offers.superseded_at = now` (accepted offer terkait) bila belum.
   - Cari semua `registration_schedule_slots` milik pendaftaran `VERIFIED` siswa; update `tutor_offers` `PENDING` menjadi `CANCELLED`.
   - Cari semua `lesson_requests` pending (`PENDING_RESPONSE`, `PENDING_ADMIN`) pada slot yang dihentikan; set `CANCELLED`, `resolved_by = user.id`, `resolved_at = now`, `resolution_note = 'Dibatalkan otomatis karena perubahan jenjang siswa'`.
   - Catat activity log untuk `STUDENT_LEVEL_CHANGED`, adjustment (`ADJUSTMENT_CREATED`/`CANCELLED`/`UPDATED`), `TUTOR_OFFER_SUPERSEDED`, `TUTOR_OFFER_CANCELLED`, `REQUEST_CANCELLED` dengan metadata before/after memadai.
5. Update `students` dan `registration_schedule_slots.end_time` hasil hitung ulang; catat `STUDENT_UPDATED`/`STUDENT_LEVEL_CHANGED`.
6. Transaksi rollback total jika salah satu langkah gagal. Setelah commit, return `StudentDetail`.

Catatan: `LessonRequestDecisionsService`/`ActivityLogsService` saat ini tidak diekspor. Pilihan implementasi: ekstrak helper termination/adjustment + log writer ke service/utility yang bisa diimpor, atau tulis operasi DB langsung di `StudentsService` mengikuti format log SPEC 09. Jangan menimbulkan circular dependency; `LessonRequestsModule` mengimpor `LessonSessionsModule`, jadi `StudentsModule` sebaiknya tidak diimpor oleh `LessonRequestsModule`.

### 4.4 Modul `registrations`

- `CreateRegistrationDto`:
  - Ganti `student` wajib menjadi `studentId?: UUID` dan `student?: StudentDto`; gunakan validasi kelas/explicit check di service (atau custom validator) agar tepat salah satu; error `400` jika keduanya/ketiadaan.
  - `StudentDto` bisa dipindah/diimpor dari DTO siswa bersama (`StudentProfileDto`) agar tidak duplikasi validasi.
- `RegistrationsService.create`:
  - PARENT: mode existing cek `student.parentId === user.id` (gagal → `404`); mode new insert student parent `user.id`.
  - ADMIN: mode new wajib `parentId` aktif; mode existing pilih student siapa pun, `parentId` opsional harus cocok jika dikirim (mismatch `400`).
  - Resolve grade/level & tariff dari student existing atau input student baru; validasi slots; insert registrations + slots (+ student untuk mode new) dalam transaksi.
  - Hapus asumsi unique studentId; buset banyak pendaftaran untuk siswa yang sama.
- `UpdateRegistrationDto`:
  - Hapus field `student`; hanya `scheduleSlots?: ScheduleSlotDto[]`.
  - `RegistrationsService.update`: hanya update slots; `sessionsPerWeek`; validasi mapel/endTime/overlap dengan jenjang siswa saat ini; jangan update `students`.
  - Aturan PARENT status PENDING/REJECTED dan ADMIN semua status tetap.
- `resubmit`: tambahkan validasi slot terhadap jenjang/tarif aktif + recalc `endTime`; gagal → `400`/`409` status tetap `REJECTED`.
- Tests `registrations.spec.ts` disesuaikan.

### 4.5 Modul `lesson-sessions`

- `LessonSessionsService`:
  - `submitAttendance`: ambil level siswa saat absensi (`student -> grade -> level`), simpan ke `lessonSessions.studentLevelId` untuk semua status baru.
  - `getSessionContext`: join `educationLevels` untuk `student_level_id` snapshot (atau load dari `lessonSessions.studentLevelId`); verifikasi sesi & koreksi Admin memakai snapshot level, bukan level siswa terkini.
  - `verifySession` & `updateAttendance` saat menghitung tarif: `findTariff(tx, session.studentLevelId, sessionDate)`.
  - Response dapat tidak berubah (internal); pastikan laporan/billing tetap membaca snapshot tarif existing.
- Tests `lesson-sessions.service.spec.ts`: tambahkan kasus jenjang siswa berubah setelah absensi; verifikasi pending memakai level snapshot; completed tetap.

### 4.6 Modul `matching`

- `OffersService`:
  - Tipe enum/status respons sudah menerima `CANCELLED`; pastikan semua query yang menganggap `PENDING`/`ACCEPTED` tidak salah memperlakukan `CANCELLED` (partial unique DB menangani).
  - `accept`/`reject` hanya untuk status `PENDING`; tawaran `CANCELLED` ditolak `409` (otomatis dari check status).
  - `list` filter status `CANCELLED` didukung bila query DTO enum mengikuti `offerStatusEnum`.
- Penulisan pembatalan tawaran dilakukan di transaksi `StudentsService`; tidak perlu endpoint khusus cancel.

### 4.7 Modul `lesson-requests` / activity

- Schema adjustment/action update di §3.
- `LessonRequestDecisionsService.approve` termination tetap membuat adjustment `source = 'LESSON_REQUEST'` (default) dan `request_id` terisi.
- Query/detail adjustment mapping menyertakan `source` dan `requestId` nullable pada response type (bila response DTO dipakai).
- Validasi overlap/apply termination harus mengabaikan/menangani adjustment `STUDENT_LEVEL_CHANGE` seperti adjustment `TERMINATION` biasa; pastikan `EffectiveScheduleService` tetap membaca semua adjustment `ACTIVE` berdasarkan slot (tidak bergantung `request_id`).
- Activity log action enum/tipe disesuaikan.
- Test `lesson-request-decisions.service.spec.ts` tetap lulus dengan `source` default; tambah test auto termination effect.

## 5. Frontend — Implementasi (`web-dashboard`)

### 5.1 Library, schema, query

- `src/lib/students.ts` (baru):
  - Tipe `StudentGender` (reuse/export), `StudentSummary`, `StudentDetail`, `StudentRegistrationHistoryItem`, `StudentsListParams`, `CreateStudentInput`, `UpdateStudentInput`, `LevelChangeImpact`.
  - Fungsi API: `listStudents`, `getStudent`, `createStudent`, `updateStudent`, `getLevelChangeImpact`.
  - `studentsQuery(params)`, `studentQuery(id)`, `levelChangeImpactQuery(id, gradeId)`.
- `src/lib/schemas/students.ts` (baru):
  - Ekstrak schema field profil siswa (`studentProfileFieldsSchema`) dari `schemas/registrations.ts`; schema create/update student; reuse `dateOnlySchema`, `coordinateSchema`, `requiredText`.
- `src/lib/schemas/registrations.ts`:
  - `registrationFormSchema` mendukung mode: `studentMode: 'EXISTING' | 'NEW'`, `studentId` untuk existing, field `student` hanya wajib untuk NEW; `scheduleSlots` sama.
- `src/lib/registrations.ts`:
  - `CreateRegistrationInput` menjadi union:
    - `{ parentId?: string; studentId: string; scheduleSlots: ScheduleSlotInput[] }`
    - `{ parentId?: string; student: CreateStudentInput; scheduleSlots: ScheduleSlotInput[] }`
  - `UpdateRegistrationInput = { scheduleSlots?: ScheduleSlotInput[] }`.
- `src/lib/search.ts`: tambah `studentsSearchSchema` (page/limit/search/gradeId/sortBy/sortOrder).
- `src/lib/offers.ts`: tambah `CANCELLED` ke `OfferStatus` dan label `"Dibatalkan"`; `offer-columns`/badge menampilkan variant netral/destructive sesuai desain.

### 5.2 Form pendaftaran (`components/registrations/registration-form.tsx`)

- Mode create:
  - Tambah pilihan mode **Anak Terdaftar** / **Anak Baru**.
  - ADMIN tetap memilih Wali Murid terlebih dahulu; daftar anak existing mengikuti `parentId` tersebut (query `studentsQuery` dengan filter/parent id), PARENT memakai anak miliknya (`studentsQuery` scope otomatis).
  - Mode EXISTING:
    - Tampil combobox/select anak; tidak menampilkan field biodata/alamat.
    - Setelah anak dipilih, tampilkan ringkasan profil (nama, jenjang/kelas, sekolah) + link ke edit profil anak.
    - Slot mapel & rincian biaya memakai `levelId` dan data jenjang siswa terpilih (ambil dari `StudentSummary`/detail).
    - Submit payload `{ parentId (ADMIN), studentId, scheduleSlots }`.
  - Mode NEW:
    - Tampilkan field biodata + alamat/lokasi seperti sekarang.
    - Submit payload `{ parentId (ADMIN), student, scheduleSlots }`.
  - Handle loading/error daftar anak; jika belum ada anak, tampilkan arahan pindah ke mode Anak Baru.
  - Setelah sukses: invalidasi query `["registrations"]` dan `["students"]`; navigasi detail.
- Mode edit:
  - Hapus input biodata/alamat; tampilkan ringkasan siswa read-only + link "Edit profil anak" (jika boleh); hanya ScheduleSlotEditor + rincian biaya yang bisa diubah.
  - Payload `UpdateRegistrationInput` hanya `{ scheduleSlots }`.
- `routes/_authenticated/dashboard/registrations/new.tsx`:
  - Tambah `validateSearch` opsional `studentId`/mode untuk prefill dari menu Anak Saya/Data Siswa (tombol "Daftarkan Les").
- Ekstrak komponen field profil siswa (`components/students/student-profile-fields.tsx` atau di `components/registrations/`) untuk reuse di form siswa baru/edit.

### 5.3 Halaman Anak Saya / Data Siswa

Route baru di `src/routes/_authenticated/dashboard/students/`:

| Route | Fungsi |
| --- | --- |
| `index.tsx` | PARENT: **Anak Saya** (daftar anak + status pendaftaran terbaru, aksi lihat/edit/daftarkan les/tambah anak). ADMIN: **Data Siswa** (semua siswa + kolom wali, filter kelas, aksi yang sama + tambah siswa). Guard role PARENT/ADMIN. |
| `new.tsx` | Tambah profil siswa; ADMIN menampilkan `ParentCombobox`, PARENT otomatis dirinya. |
| `$studentId/index.tsx` | Detail profil + data wali + riwayat pendaftaran (tautan ke detail pendaftaran) + tombol edit & daftarkan les. PARENT hanya anak sendiri (404 redirect ke daftar). |
| `$studentId/edit.tsx` | Edit profil siswa. Untuk ADMIN, saat jenjang baru dipilih: panggil level-change-impact, tampilkan dialog peringatan dampak (jumlah jadwal aktif/tawaran pending/permohonan pending) sebelum submit. PARENT: bila siswa punya pendaftaran `VERIFIED` dan memilih jenjang berbeda, tampilkan pesan "hanya Admin" (disable/validasi + error 409 dari server). Untuk kenaikan kelas dalam jenjang sama tanpa dialog stop. |

Komponen pendukung `src/components/students/`:

- `student-columns.tsx` (tabel daftar; kolom nama, wali (ADMIN), jenjang/kelas, sekolah, status pendaftaran terakhir, aksi).
- `student-profile-fields.tsx` (form field reusable: nama, gender, birthDate, schoolName, levelId/gradeId, address, LocationInput, identityNotes).
- `level-change-impact-dialog.tsx` (alert konfirmasi sebelum PATCH jenjang; menampilkan count + penjelasan jadwal akan dihentikan dan tutor perlu diplot ulang; tombol Batal/Lanjutkan).
- `student-form.tsx` (create/edit form).

Sidebar `app-sidebar.tsx`:

- PARENT section "Anak & Les": tambah **Anak Saya** → `/dashboard/students` (sebelum Pendaftaran Siswa).
- ADMIN section "Data Master" atau "Operasional": tambah **Data Siswa** → `/dashboard/students`.
- Guard route juga di `beforeLoad` (hanya PARENT/ADMIN; halaman detail/edit cek kepemilikan/redirect).

### 5.4 Cache & UX

- Invalidasi `["students"]` dan `["registrations"]` setelah create/update siswa, create pendaftaran, dan perubahan jenjang.
- Setelah perubahan jenjang Admin sukses: toast ringkasan (mis. "Jenjang diperbarui. 3 jadwal dihentikan otomatis; plot ulang tutor untuk jenjang baru.") dan arahkan/beri link ke daftar pendaftaran/tawaran.
- Tawaran berstatus `CANCELLED` tampil di daftar offer dengan badge/label yang jelas; tidak ada tombol respond di detail.
- Form edit pendaftaran tidak lagi memuat data siswa; reset error keys yang terkait.

## 6. Test

### 6.1 Server

- `students.spec.ts` baru:
  - list/detail scoping PARENT/ADMIN; siswa milik wali lain → `404`.
  - create: PARENT parent otomatis; ADMIN wajib parent aktif (`404`/`400`); tidak membuat pendaftaran.
  - update non-jenjang oleh PARENT setelah VERIFIED berhasil.
  - update kelas dalam jenjang sama tidak membuat adjustment termination.
  - update jenjang PARENT tanpa VERIFIED berhasil; dengan VERIFIED → `409`.
  - update jenjang ADMIN: validasi mapel/overlap/24:00/tarif gagal → rollback total.
  - update jenjang ADMIN sukses: adjustment TERMINATION source level change, accepted offer superseded, pending offer CANCELLED, pending request CANCELLED, endTime updated, activity log; idempoten terhadap slot yang sudah terterminasi.
  - impact endpoint counts benar; jenjang sama `levelChanged=false`.
- `registrations.spec.ts`:
  - mode `studentId` tidak insert students; PARENT hanya anak sendiri; ADMIN tanpa/mismatch parent; siswa sama dapat multiple registrations.
  - mode `student` transaksi insert student+registration; validasi exactly one XOR (`400`).
  - update hanya scheduleSlots; student tidak berubah; resubmit validasi slot.
- `matching`/`offers` test: `CANCELLED` tidak bisa accept/reject; pending index bebas; new offer setelah superseded/cancelled.
- `lesson-sessions.service.spec.ts`: snapshot jenjang saat absensi; verifikasi pending memakai snapshot setelah jenjang siswa berubah; completed tetap.
- `lesson-requests` test: adjustment `source` default `LESSON_REQUEST`; auto termination `STUDENT_LEVEL_CHANGE` dikenali effective schedule; activity baru; existing test `effectiveSchedule` tetap lulus.
- Migrasi: jalankan pada DB lokal dengan data existing; pastikan backfill `student_level_id`/`source` sukses dan drop unique constraint berhasil.

### 6.2 Frontend

- `bun run typecheck`/`bun run build` memastikan route tree baru & tipe API sinkron.
- Manual test checklist:
  - PARENT buat anak baru mandiri → muncul di Anak Saya → daftar les mode Anak Terdaftar → payload `studentId` tidak membuat siswa ganda.
  - PARENT mode Anak Baru → siswa + pendaftaran muncul; edit pendaftaran hanya jadwal.
  - ADMIN buat siswa untuk parent; edit profil; ubah kelas sejenjang tanpa dialog stop; ubah jenjang dengan jadwal aktif → dialog alert menampilkan jumlah dan after confirm jadwal berhenti/tawaran pending dibatalkan.
  - Offer CANCELLED tidak bisa direspons dan slot bisa ditawari ulang.
  - Persetujuan sesi pending setelah perubahan jenjang memakai tarif jenjang lama.
- Lint/format: `bun run lint`, `bun run format` bila perlu.

## 7. Dokumentasi

- Update PRD (`docs/PRD.md`): §2 aktor, §3 ruang lingkup, §4.3 hak akses, §5 alur data siswa & pendaftaran (termasuk 5.3 perubahan jenjang), §7 pencocokan, §9 sesi les/snapshot jenjang, §10 permohonan, §12 status tawaran `CANCELLED`, §13 aturan bisnis, §14 roadmap.
- Update SPEC:
  - `docs/spec/12-student-data.md` baru (status Planned).
  - `docs/spec/04-student-registration.md` (mode Anak Terdaftar/Anak Baru, student_id non-unik, PATCH hanya jadwal, resubmit validasi).
  - `docs/spec/06-tutor-matching.md` (`CANCELLED`, auto supersede/cancel).
  - `docs/spec/07-lesson-sessions.md` (`student_level_id` snapshot, verifikasi memakai snapshot).
  - `docs/spec/09-permohonan.md` (`slot_adjustment_source`, `request_id` nullable, auto termination, activity action baru).
  - `docs/spec/08-billing.md` catatan snapshot jenjang.
  - `docs/spec/README.md` tabel modul + status revisi.
- Setelah implementasi selesai dan test lulus: ubah status SPEC 12 dan catatan revisi di README/SPEC 04/06/07/09 menjadi Implemented.

## 8. Urutan Eksekusi (Milestone)

| Milestone | Deliverable | Verifikasi |
| --- | --- | --- |
| M1 — Schema & Migrasi | Enum baru, perubahan kolom/index/check, migrasi generate + backfill script/migration, update seed bila perlu | `bun run db:generate`, review migrasi, `bun run db:migrate` di DB lokal, `bun run build` |
| M2 — Backend Students | Modul `students` + helper slot/tarif bersama, endpoint list/detail/create/update/impact, scoping | Unit test `students.spec.ts` |
| M3 — Registrations revisi | DTO payload XOR, service create existing/new, update hanya slots, resubmit validasi | Update/tambah test registrations |
| M4 — Auto-stop & snapshot | Transaksi level change Admin (termination adjustment, supersede/cancel offer, cancel request, log), `lesson_sessions.student_level_id` + verifikasi snapshot | Test students/lesson sessions/lesson requests/matching |
| M5 — Frontend students & form | Lib/schema/query, halaman Anak Saya/Data Siswa, form 2 mode, edit form, sidebar, dialog alert dampak, offer CANCELLED | `bun run typecheck`, `bun run lint`, manual checklist |
| M6 — Docs & Verifikasi Akhir | PRD/SPEC sinkron, status spec, jalankan seluruh test/lint/build, cek migrasi DB bersih | Semua perintah verifikasi lulus |

## 9. Verifikasi & Kriteria Selesai

Perintah server:

```bash
bun run db:generate
bun run db:migrate
bun run lint
bun run build
bun run test
bun run test:e2e   # bila environment DB e2e tersedia
```

Perintah web-dashboard:

```bash
bun run lint
bun run typecheck
bun run build
```

Kriteria selesai:

- Semua poin SPEC 12 dan revisi SPEC 04/06/07/09 terimplementasi dan teruji.
- Tidak ada siswa/registrasi duplikat yang tercipta dari mode Anak Terdaftar.
- Perubahan jenjang Admin bersifat atomik: gagal validasi = tidak ada perubahan siswa/jadwal/tawaran/permohonan; sukses = seluruh jadwal aktif berhenti, tawaran pending dibatalkan, accepted offer di-supersede, permohonan pending ditutup, activity log lengkap.
- Sesi `PENDING_VERIFICATION` sebelum perubahan jenjang dapat diverifikasi dengan snapshot jenjang lama; sesi `COMPLETED` dan billing/payout historic tidak berubah.
- PARENT tidak dapat mengubah jenjang siswa yang sudah `VERIFIED` dan tidak dapat mengakses data siswa wali lain.
- Semua test/lint/build lulus; migrasi berjalan bersih pada data existing.

## 10. Risiko & Catatan Implementasi

- **Migrasi enum PostgreSQL**: menambah nilai enum tidak boleh dijalankan dalam transaksi yang sama dengan pemakaian nilai baru di beberapa versi PostgreSQL; biarkan `db:migrate` menangani statement terpisah dan review SQL generated.
- **Backfill `student_level_id` NOT NULL**: lakukan add nullable → backfill dari relasi student/grade/level → alter NOT NULL dalam migrasi; pastikan tidak ada sesi dengan relasi rusak.
- **Banyak null pada unique `request_id`**: PostgreSQL mengizinkan banyak null; pastikan Drizzle schema memakai `.unique()` pada kolom nullable tetap sesuai.
- **Atomicity & locking**: gunakan transaksi dan advisory lock per `schedule_slot_id`/`student_id` saat auto termination untuk menghindari balapan dengan persetujuan tawaran/permohonan.
- **Dependency modul**: hindari circular import `StudentsModule` ↔ `LessonRequestsModule`; ekstrak helper aktivitas/termination atau tulis query langsung di `StudentsService`.
- **Offer `CANCELLED`**: pastikan semua filter UI/backend yang menghitung offer aktif tidak menganggap `CANCELLED` sebagai pending/accepted; partial unique hanya PENDING/ACCEPTED.
- **Snapshot jenjang sesi**: semua jalur pembuatan sesi (`PRESENT`, `ABSENT`, `CANCELLED`) harus mengisi `student_level_id`; koreksi Admin memakai snapshot sesi, bukan jenjang terkini.
- **Validasi perubahan jenjang**: jangan hanya cek mapel; hitung ulang `end_time` dan cek overlap/24:00 untuk seluruh slot pendaftaran `PENDING`/`VERIFIED`; lakukan sebelum efek samping apa pun.
- **Resubmit pendaftaran `REJECTED`**: setelah jenjang diubah, slot lama bisa tidak valid; validasi saat resubmit wajib agar pendaftaran tidak masuk `PENDING` dalam keadaan rusak.
- **Guard route frontend**: halaman `/dashboard/students` harus dibatasi role PARENT/ADMIN; PARENT hanya melihat anaknya (backend sudah enforce `404`).
- **Status SPEC**: SPEC 12 berstatus Planned dan catatan revisi SPEC 04/06/07/09 belum implemented; jangan mengubah status menjadi Implemented sebelum kode dan test selesai.
