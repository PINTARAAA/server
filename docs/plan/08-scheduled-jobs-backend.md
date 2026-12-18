# Plan — Implementasi Backend Otomasi Terjadwal (Worker/Cron)

**Modul:** `11-scheduled-jobs` (baru), integrasi ke `09-permohonan` dan `08-billing`
**Fase:** 7
**Rujukan:** `../PRD.md` §11–§14; `../spec/11-scheduled-jobs.md`, `../spec/09-permohonan.md`, `../spec/08-billing.md`

## 1. Ringkasan

Plan ini menjelaskan implementasi backend Fase 7 (SPEC 11):

- scheduler in-process berbasis `@nestjs/schedule` dengan cron yang dapat dikonfigurasi;
- advisory lock PostgreSQL agar job hanya berjalan pada satu instance;
- job kedaluwarsa otomatis permohonan pending (`EXPIRED` + activity `SYSTEM`);
- job deteksi pengingat permohonan yang belum direspons 24 jam sejak proposal terakhir;
- job deteksi pengingat invoice belum dibayar pada H-3, H-1, dan lewat jatuh tempo;
- tabel outbox `notification_outbox` sebagai catatan pengingat siap kirim untuk Phase 8.

Phase ini **tidak mengirim email maupun notifikasi in-app**; seluruh pengiriman menjadi lingkup SPEC 12.

Semua kontrak perilaku mengikuti SPEC 11. Implementasi hanya dimulai setelah status SPEC 11 diubah dari `Draft` menjadi `Planned`/disetujui.

## 2. Ruang Lingkup

### Termasuk
- Dependency `@nestjs/schedule` dan `ScheduleModule`.
- Schema dan migrasi baru: enum `notification_type`, tabel `notification_outbox`, index/unique.
- Modul baru `src/modules/scheduled-jobs` (scheduler, orkestrasi, service pengingat permohonan dan invoice).
- Ekstraksi logika expiry permohonan menjadi service bersama yang dapat dipakai lazy expiry dan worker.
- Konfigurasi env dan validasinya.
- Unit test dan test service; verifikasi manual dengan database lokal.

### Tidak termasuk
- Pengiriman email, template email pengingat, notifikasi in-app, dan UI.
- Endpoint HTTP pemicu cron atau daftar outbox.
- Status pengiriman/konsumsi outbox (ditambahkan di SPEC 12).
- Pengingat `tutor_payouts` (tidak memiliki due date).
- Perubahan perilaku/response endpoint existing pada modul permohonan dan billing.

## 3. Keputusan Desain Kunci

| Keputusan | Implementasi |
| --- | --- |
| Scheduler | In-process di server NestJS; cron default `0 * * * *` tiap jam; tidak ada proses worker terpisah |
| Konfigurasi cron | Registrasi dinamis lewat `SchedulerRegistry` + `CronJob` di `onModuleInit`, sehingga `REMINDERS_CRON` dari `ConfigService` dipakai (bukan nilai statis decorator) |
| Multi-instance | Advisory lock sesi `pg_try_advisory_lock(hashtext('scheduled-jobs'))` pada koneksi khusus dari `PG_POOL`; lock dilepas di `finally` |
| Idempotensi | Unique `notification_outbox.dedupe_key` + `ON CONFLICT DO NOTHING`; update expiry bersyarat status pending |
| Timezone | Seluruh perhitungan tanggal memakai UTC (`todayUtcDateOnly()`) |
| Kedaluwarsa | Memakai logika yang sama dengan lazy expiry SPEC 09; lazy expiry existing tetap berjalan |
| Proposal anchor | Activity `REQUEST_CREATED`/`REQUEST_COUNTER_OFFERED` terakhir; fallback `updated_at` bila activity belum ada |
| Batas pengingat invoice | `due_date >= REMINDERS_START_DATE`; H-3/H-1 pada tanggal persis; overdue dapat menyusul |
| Penerima | Hanya user `ACTIVE`; satu baris outbox per penerima |
| Outbox | Append-only; tidak diubah/dihapus worker; phase 8 menambahkan status pengiriman |
| Kegagalan job | Tiap job dibungkus try/catch; error dicatat log dan tidak menghentikan job lain |

## 4. Perubahan Database

### 4.1 Enum (`schema/enums.ts`)

Tambah:

- `notificationTypeEnum = pgEnum('notification_type', ['LESSON_REQUEST_REMINDER', 'INVOICE_DUE_SOON', 'INVOICE_OVERDUE'])`
- Export tipe `NotificationType`.

### 4.2 File schema baru: `schema/notifications.ts`

**`notificationOutbox`** — tabel `notification_outbox`:

- Kolom:
  - `id` uuid PK default random;
  - `recipientId` uuid not null FK `users.id` (restrict), kolom `recipient_id`;
  - `type` `notificationTypeEnum` not null;
  - `stage` varchar(30) nullable (`DUE_SOON_3`, `DUE_SOON_1`, `OVERDUE`, atau null);
  - `entityType` varchar(40) not null (`entity_type`);
  - `entityId` uuid not null (`entity_id`);
  - `dedupeKey` varchar(200) not null (`dedupe_key`);
  - `payload` jsonb not null default `'{}'::jsonb` (pakai `sql` seperti `activity_logs.metadata`);
  - `createdAt` timestamp with timezone not null default now (`created_at`).
- Constraint:
  - unique `notification_outbox_dedupe_key_unique(dedupe_key)`.
- Index:
  - `notification_outbox_recipient_id_idx(recipient_id)`
  - `notification_outbox_type_idx(type)`
  - `notification_outbox_entity_idx(entity_type, entity_id)`
  - `notification_outbox_created_at_idx(created_at)`

### 4.3 Schema Index & Migrasi

- Export `notifications.js` dari `schema/index.ts`.
- Jalankan `bun run db:generate`, review migrasi (enum + tabel + unique + index), lalu `bun run db:migrate`.
- Tidak ada backfill data; outbox mulai kosong.

## 5. Konfigurasi

Buat `src/modules/scheduled-jobs/reminders.config.ts` dengan `loadRemindersConfig(configService)` mengikuti pola `mail.config.ts`:

| Variabel | Default | Validasi |
| --- | --- | --- |
| `REMINDERS_ENABLED` | `true` | `true`/`false` (case-insensitive; terima `1`/`0`/`yes`/`no` opsional) |
| `REMINDERS_CRON` | `0 * * * *` | string cron 6 field valid (`CronTime`); tidak valid → gagal startup |
| `REMINDERS_START_DATE` | tanggal UTC saat config dibaca | format `YYYY-MM-DD` valid dengan `isValidDateOnly`; tidak valid → gagal startup |
| `REMINDER_REQUEST_HOURS` | `24` | bilangan positif (boleh desimal? utamakan integer > 0) |

- `REMINDERS_START_DATE` default dihitung sekali saat service/config dibuat (proses start) dan disimpan sebagai string `YYYY-MM-DD`.
- Tambahkan variabel baru ke `.env.example` dengan komentar singkat (nilai default/kosong).
- Update tabel Environment di `docs/spec/README.md` setelah SPEC 11 berstatus `Implemented`.

## 6. Struktur Modul & File Map

```text
src/infrastructure/database/schema/
  enums.ts                # + notificationTypeEnum
  notifications.ts        # notificationOutbox
  index.ts                # export notifications

src/modules/lesson-requests/
  services/
    lesson-request-expiry.service.ts   # baru: expiry bersama (lazy + worker)
    lesson-request-expiry.service.spec.ts
    lesson-requests.service.ts         # delegasi ke expiry service
  lesson-requests.module.ts            # export LessonRequestExpiryService

src/modules/scheduled-jobs/
  scheduled-jobs.module.ts
  reminders.config.ts
  scheduled-jobs.lock.ts               # helper acquire/release advisory lock (opsional dipisah)
  scheduled-jobs.scheduler.ts          # registrasi CronJob dinamis
  scheduled-jobs.service.ts            # orkestrasi tick
  lesson-request-reminders.service.ts
  invoice-reminders.service.ts
  *.spec.ts
```

Tidak ada controller/DTO/endpoint baru.

## 7. Detail Implementasi

### 7.1 Ekstraksi Layanan Expiry (`LessonRequestExpiryService`)

- Pindahkan isi `LessonRequestsService.expireStalePending(db, scope)` ke service baru `LessonRequestExpiryService` yang di-inject:
  - `ActivityLogsService` (untuk menulis `REQUEST_EXPIRED`);
  - tidak perlu `DRIZZLE` untuk method ini karena memakai `db: DbExecutor` parameter, tetapi boleh inject `DRIZZLE` bila ada method lain.
- Pertahankan signature `expireStalePending(db: DbExecutor, scope?: { requestId?: string; scheduleSlotId?: string }): Promise<number>`; kembalikan jumlah baris yang berhasil diubah menjadi `EXPIRED` (untuk log worker), tanpa mengubah perilaku pemanggil existing yang mengabaikan return value.
- Logika mengikuti pemindahan apa adanya: query pending join slot → assignment → registration → students; evaluasi `LEAVE_CHANGE` terhadap adjustment cuti asal; update bersyarat status pending; tulis activity `REQUEST_EXPIRED` dengan `actor_role = 'SYSTEM'`, `actor_id = null`, metadata `expiredAt`, `effectiveFrom`, `effectiveTo`.
- `LessonRequestsService`:
  - inject `LessonRequestExpiryService`;
  - sediakan method delegasi `expireStalePending(db, scope)` agar pemanggil existing (`LessonRequestDecisionsService` dan method lain di `LessonRequestsService`) tidak perlu berubah banyak, atau update pemanggil langsung ke service baru;
  - hapus duplikasi logika lama.
- `LessonRequestsModule`: tambahkan provider dan export `LessonRequestExpiryService`.
- Pastikan transaksi lazy expiry remaining sama; service tidak membuka transaksi sendiri agar bisa dipanggil di dalam transaksi pemanggil maupun transaksi worker.

### 7.2 Konfigurasi & Scheduler Dinamis

- `ScheduledJobsScheduler` implements `OnModuleInit`, `OnModuleDestroy`:
  - `onModuleInit`: baca `loadRemindersConfig(ConfigService)`; buat `CronJob` dengan `cronTime = config.cron` dan callback `() => void this.scheduledJobsService.runAll().catch(...)`; daftarkan lewat `schedulerRegistry.addCronJob('reminders', job)`; `job.start()`.
  - `onModuleDestroy`: stop dan hapus job.
  - Jangan memakai decorator `@Cron` statis karena ekspresi harus mengikuti env.
- `ScheduledJobsService.runAll()`:
  - Jika `REMINDERS_ENABLED = false`, log debug/skip dan return.
  - Acquire advisory lock pada koneksi pool `PG_POOL`:
    - `const client = await pool.connect();`
    - `SELECT pg_try_advisory_lock(hashtext('scheduled-jobs')) AS locked`
    - bila `false`, log, release client, return.
  - Dalam `try`: jalankan berurutan:
    1. expiry: `await this.db.transaction(async (tx) => this.expiryService.expireStalePending(tx))` (transaksi hanya bila service tidak dijalankan di tx pemanggil; worker membungkus agar atomik dan hemat koneksi).
    2. `lessonRequestRemindersService.createReminders()` (transaksi internal).
    3. `invoiceRemindersService.createReminders()` (transaksi internal).
  - Setiap langkah dalam try/catch terpisah; log jumlah hasil/error. Job tetap dilanjutkan bila salah satu gagal.
  - `finally`: bila lock didapat, `SELECT pg_advisory_unlock(hashtext('scheduled-jobs'))`; `client.release()`. Pastikan error unlock tidak menutupi error job dan koneksi tetap dilepas.

Catatan lock helper: pisahkan kecil (`acquireSchedulerLock`/`releaseSchedulerLock`) agar mudah di-mock di test.

### 7.3 Job Pengingat Permohonan (`LessonRequestRemindersService`)

Method `createReminders(db: DbExecutor = this.db): Promise<number>` (atau membungkus transaksi sendiri):

1. **Ambil kandidat pending**:
   - `lesson_requests` status `PENDING_RESPONSE`/`PENDING_ADMIN`.
   - Join relasi slot untuk data tampilan & pihak: `lesson_schedule_slots` → `lesson_schedules` → `student_assignments` → `student_registrations` → `students`; join user parent (`students.parent_id` → `users`), tutor (`student_assignments.tutor_id` → `users`), requester (`last_proposed_by`/`requester_id` seperlu).
   - Select field yang dibutuhkan: id, type, status, requesterId, requesterRole, lastProposedBy, targetRequestId, terms (`changeMode`, `newDayOfWeek`, `newStartTime`, `newEndTime`, `effectiveFrom`, `effectiveTo`, `leaveChangeAction`), studentId/name, parentId, tutorId/name, slot `dayOfWeek`/`startTime`/`endTime` (normalize time).
2. **Proposal anchor**:
   - Query batch activity terbaru per request untuk `action IN ('REQUEST_CREATED','REQUEST_COUNTER_OFFERED')`, urut `created_at desc, id desc`; ambil satu terbaru per `request_id` (mis. window function `row_number()` atau query terpisah per request untuk implementasi awal yang sederhana).
   - Anchor = `{ proposalAt: activity.createdAt, proposalAnchor: activity.id }`; bila tidak ada activity, fallback `proposalAt = lesson_requests.updatedAt`, `proposalAnchor = 'legacy-' + updatedAt epoch` (tetap deterministik untuk dedupe).
   - Filter `now.getTime() - proposalAt.getTime() >= config.requestHours * 3_600_000` (inklusif).
3. **Tentukan penerima**:
   - `PENDING_ADMIN`: query semua `users` `role = 'ADMIN' AND status = 'ACTIVE'`.
   - `PENDING_RESPONSE`:
     - bila `lastProposedBy === requesterId`: counterparty = `requesterRole === 'PARENT' ? tutor : parent`;
     - else: penerima = requester (pemohon awal).
     - Ambil data user penerima; skip bila tidak ditemukan atau `status !== 'ACTIVE'`.
   - De-duplikasi penerima per request (set id).
4. **Bangun baris outbox** per penerima:
   - `recipientId`, `type: 'LESSON_REQUEST_REMINDER'`, `stage: null`, `entityType: 'LESSON_REQUEST'`, `entityId: requestId`;
   - `dedupeKey = \`lesson-request-reminder:${requestId}:${proposalAnchor}:${recipientId}\``;
   - `payload`:
     - `requestType`, `studentName`, `tutorName`;
     - jadwal: bila terms memiliki `newDayOfWeek`, `newStartTime`, `newEndTime` lengkap (khas `SCHEDULE_CHANGE`), pakai nilai usulan; selain itu pakai jadwal slot (`dayOfWeek`, `startTime`, `endTime`); `normalizeTime` untuk string waktu;
     - `linkPath: \`/dashboard/lesson-requests/${requestId}\``.
5. **Insert idempoten**:
   - `db.insert(notificationOutbox).values(rows).onConflictDoNothing({ target: notificationOutbox.dedupeKey }).returning({ id: notificationOutbox.id })`;
   - return jumlah baris yang dikembalikan.
   - Bila `rows` kosong, skip insert.
   - Bungkus `createReminders` dalam transaksi (atau terima executor transaksi dari orkestrator; putuskan satu pola dan konsisten untuk kedua service — disarankan service menerima `db` executor dan orkestrator membungkus dengan `this.db.transaction`).

### 7.4 Job Pengingat Invoice (`InvoiceRemindersService`)

Method `createReminders(db: DbExecutor): Promise<number>`:

1. Hitung `today = todayUtcDateOnly()`; pakai helper `addDays`/`compareDateOnly` dari `lesson-request.util.ts` atau helper tanggal lokal.
2. Query invoice:
   - `invoices.status = 'ISSUED'` dan `invoices.dueDate >= config.startDate`.
   - Join parent `users` untuk `parentName` dan status parent.
   - Hitung `sessionCount` dengan subquery count `invoice_items` per invoice (pola seperti `InvoicesService.listInvoices`).
   - Muat daftar Admin `ACTIVE` sekali (hanya diperlukan untuk invoice overdue; boleh query lazy bila ada kandidat overdue).
3. Tentukan stage per invoice:
   - `dueSoon3Date = dueDate - 3 hari`; `dueSoon1Date = dueDate - 1 hari`.
   - `today === dueSoon3Date` → stage `DUE_SOON_3`;
   - `today === dueSoon1Date` → stage `DUE_SOON_1`;
   - `today > dueDate` → stage `OVERDUE`;
   - else skip.
4. Penerima & baris:
   - Semua stage: Wali Murid (`parentId`) bila user `ACTIVE`.
   - `OVERDUE`: tambah seluruh Admin `ACTIVE`.
   - Per penerima buat baris:
     - `type`: `DUE_SOON_3`/`DUE_SOON_1` → `'INVOICE_DUE_SOON'`; `OVERDUE` → `'INVOICE_OVERDUE'`;
     - `stage`, `entityType: 'INVOICE'`, `entityId: invoice.id`;
     - `dedupeKey = \`invoice-reminder:${invoice.id}:${stage}:${recipientId}\``;
     - `payload`: `{ invoiceNumber, period, total, dueDate, sessionCount, parentName, linkPath: \`/dashboard/invoices/${invoice.id}\` }`.
5. Insert dengan `onConflictDoNothing` + `returning` seperti §7.3; return jumlah baris baru.
6. Tanpa memanggil email/notifikasi dan tanpa mengubah status invoice.

### 7.5 Wiring

- `ScheduledJobsModule`:
  - imports: `LessonRequestsModule` (untuk `LessonRequestExpiryService`); database dan config sudah global.
  - providers: `ScheduledJobsScheduler`, `ScheduledJobsService`, `LessonRequestRemindersService`, `InvoiceRemindersService`, provider config/helper lock.
  - tidak ada controllers.
- `AppModule`: tambah `ScheduleModule.forRoot()` dan `ScheduledJobsModule` di imports.
- `package.json`: tambah `@nestjs/schedule` versi yang kompatibel dengan Nest 12 (cek saat install), lalu lockfile ikut terupdate.
- `LessonRequestsModule`: provider + export `LessonRequestExpiryService`; pastikan tidak circular dependency.

## 8. Kasus Khusus yang Wajib Ditangani

- Permohonan dengan `effective_from` kemarin/hari ini: kemarin expired, hari ini tetap diproses dan masih bisa dapat pengingat bila memenuhi 24 jam.
- `LEAVE_CHANGE` tanpa adjustment cuti asal atau cuti asal `CANCELLED`/berakhir → `EXPIRED`.
- Update expiry bersyarat `status IN (...)`: bila user merespons bersamaan, data user tidak tertimpa dan activity `REQUEST_EXPIRED` tidak ditulis ganda.
- Counter-offer berubah anchor → dedupe key baru dan timer 24 jam reset; pengingat lawan sebelumnya tidak diulang.
- `last_proposed_by` sama dengan requester → penerima counterparty; berbeda → penerima requester awal.
- `PENDING_ADMIN` → penerima semua Admin aktif; bila admin ganda/email tak relevan tetap satu baris per `recipient_id`.
- Penerima `SUSPENDED` dilewati; tidak ada baris outbox dibuat.
- Invoice `PAID` tidak diproses; invoice dengan `due_date` sebelum `REMINDERS_START_DATE` diabaikan; H-3/H-1 hanya pada tanggal persis; overdue dapat menyusul dan tidak dobel.
- Dua instance/tick bersamaan: hanya satu yang memegang advisory lock; unique dedupe key tetap menjadi pengaman.
- `REMINDERS_ENABLED=false`: tidak ada query/data berubah.
- Tidak ada payload yang memuat catatan pribadi berlebihan; waktu selalu string, nominal integer.

## 9. Strategi Test

Mengikuti gaya existing: Vitest unit test dengan mock query chain Drizzle; untuk service yang kompleks boleh memisahkan helper pure (penentuan stage invoice, pemilihan penerima, pembuatan dedupe/payload) agar mudah diuji tanpa mock rumit.

### Test baru
- `reminders.config.spec.ts`: default, parsing `REMINDERS_ENABLED`, validasi cron/format tanggal/jam positif.
- `lesson-request-expiry.service.spec.ts`: semua tipe expiry, hari-H tidak expired, `LEAVE_CHANGE` cuti asal batal/berakhir, return count, activity `SYSTEM`, idempotensi status terminal.
- `lesson-request-reminders.service.spec.ts`:
  - kandidat <24 jam vs >=24 jam;
  - anchor dari activity `REQUEST_CREATED`/`REQUEST_COUNTER_OFFERED`, fallback `updated_at`;
  - counter-offer mengganti anchor dan dedupe;
  - responder `PENDING_RESPONSE` sebelum/sesudah counter-offer;
  - penerima Admin `PENDING_ADMIN`, skip `SUSPENDED`;
  - payload jadwal usulan vs jadwal slot;
  - insert `onConflictDoNothing` dan return count.
- `invoice-reminders.service.spec.ts`:
  - stage H-3/H-1/overdue pada batas tanggal UTC;
  - skip `PAID`, guard `REMINDERS_START_DATE`;
  - penerima Wali Murid vs tambahan Admin untuk overdue;
  - payload & `sessionCount`, dedupe key per recipient/stage;
  - insert idempoten.
- `scheduled-jobs.service.spec.ts`:
  - enabled false skip total;
  - lock gagal → job tidak dipanggil;
  - urutan expiry → reminder → invoice;
  - error satu job tidak menghentikan job lain;
  - lock selalu di-unlock dan client di-release saat sukses/gagal.
- `scheduled-jobs.scheduler.spec.ts` (bila perlu): registrasi/penghapusan CronJob dinamis dan validasi config saat init.

### Test existing yang diupdate
- `lesson-requests.service.spec.ts` dan `lesson-request-decisions.service.spec.ts`: sesuaikan mock constructor `LessonRequestsService` karena delegasi expiry; pastikan test lazy expiry existing tetap lulus tanpa perubahan perilaku.
- Test modul `AppModule`/e2e yang mengompilasi module: pastikan dependency baru dan `@nestjs/schedule` tidak memicu timer tak terduga di test (`REMINDERS_ENABLED=false` pada environment test bila diperlukan).

### Matriks minimal
- Semua poin SPEC 11 §8.1–§8.4 tercakup.
- Batas waktu diuji pada UTC: sebelum, tepat, sesudah ambang.

## 10. Urutan Eksekusi (Milestone)

| Milestone | Deliverable | Verifikasi |
| --- | --- | --- |
| M1 — Schema & Config | Enum, tabel outbox, index, migrasi, `reminders.config.ts`, update `.env.example` | `bun run db:generate`, review migration, `bun run build`; test config |
| M2 — Expiry Bersama | `LessonRequestExpiryService`, refactor `LessonRequestsService`, export dari module | test expiry + test lazy expiry existing |
| M3 — Modul Scheduler | Install `@nestjs/schedule`, `ScheduledJobsModule`, scheduler dinamis, helper lock, orkestrator | test scheduler/orchestrator |
| M4 — Pengingat Permohonan | `LessonRequestRemindersService` + test | test reminder permohonan |
| M5 — Pengingat Invoice | `InvoiceRemindersService` + test | test reminder invoice |
| M6 — Wiring & Verifikasi Akhir | `AppModule`, update test/e2e yang terdampak, lint/build/test, cek manual DB lokal | semua perintah verifikasi |

Urutan M1–M2 sebaiknya tidak dilompati; M3–M5 bergantung pada schema dan config.

## 11. Verifikasi & Kriteria Selesai

Perintah:
```bash
bun run db:generate
bun run db:migrate
bun run lint
bun run build
bun run test
bun run test:e2e   # bila environment database e2e tersedia
```

Cek manual lokal (opsional, dengan DB yang sudah dimigrasi):
- Set `MAIL_DRIVER=log`; tidak ada email yang boleh terkirim dari job ini.
- Buat/ubah data uji dengan tanggal yang memenuhi ambang; panggil `ScheduledJobsService.runAll()` atau tunggu cron; periksa `notification_outbox` dan `activity_logs`.
- Jalankan `runAll()` dua kali atau dua proses bersamaan dan pastikan jumlah baris outbox tidak bertambah ganda.

Kriteria selesai:
- Semua aturan SPEC 11 §5–§6 terimplementasi: scheduler, lock, expiry, dua job outbox, konfigurasi.
- Tidak ada email/in-app/endpoint baru yang terkirim/dibuat pada phase ini.
- Test baru dan test existing lulus; lint/build lulus; migrasi bersih.
- Perilaku lazy expiry permohonan dan billing tidak berubah.
- Setelah terimplementasi dan teruji, ubah status SPEC 11 di header dan `docs/spec/README.md` dari `Planned` menjadi `Implemented`, dan tambahkan env baru ke tabel Environment README.

## 12. Risiko & Catatan Implementasi

- **Registrasi cron dinamis**: `ConfigModule` perlu siap sebelum config dibaca; gunakan `onModuleInit` (jangan `process.env` di decorator statis). Pastikan `CronJob` dihentikan saat shutdown agar proses test tidak menggantung.
- **Koneksi advisory lock**: wajib memakai satu client yang sama untuk lock dan unlock; jangan memakai `pool.query` terpisah karena advisory lock sesi terikat koneksi. Pastikan `client.release()` selalu dipanggil.
- **Transaksi expiry**: `expireStalePending` existing dapat dipanggil di dalam transaksi pemanggil; jangan bungkus dua kali secara tidak perlu. Worker memanggil di dalam `db.transaction` agar update + activity atomik.
- **Race dengan aksi pengguna**: update expiry dan insert outbox harus idempoten; unique `dedupe_key` wajib ada di migrasi.
- **Activity anchor**: semua create/counter-offer sudah menulis activity log, tetapi data lama/seeder bisa tidak punya; fallback `updated_at` harus deterministik dan tidak menghasilkan key yang mudah bertabrakan antarpenerima (sertakan recipientId).
- **Tanggal UTC**: jangan memakai tanggal lokal server; gunakan `todayUtcDateOnly()` dan aritmetika UTC untuk H-3/H-1.
- **Volume insert**: insert outbox dalam batch array; bila kandidat sangat banyak, pecah per batch (mis. 500 baris) tetapi tetap dalam transaksi yang sama.
- **Test AppModule**: `ScheduleModule.forRoot()` mendaftarkan scheduler; pastikan test yang bootstrap AppModule tidak terpicu job otomatis (matikan lewat `REMINDERS_ENABLED=false` atau mock scheduler).
- **Status SPEC**: saat ini SPEC 11 masih `Draft`; implementasi hanya dimulai setelah disetujui dan status diubah menjadi `Planned`.
