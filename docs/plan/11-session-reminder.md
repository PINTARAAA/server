# Plan — Implementasi Pengingat Sesi Les

**Modul:** `14-session-reminder` (baru), integrasi ke `11-scheduled-jobs`, `notifications`, dan `10-mail`
**Fase:** 10
**Rujukan:** `../PRD.md` §9, §11.5, §15; `../spec/14-session-reminder.md`, `../spec/13-whatsapp.md`, `../spec/11-scheduled-jobs.md`

## 1. Ringkasan

Plan ini menjelaskan implementasi pengingat sesi les (SPEC 14):

- tipe notifikasi baru `SESSION_REMINDER`;
- job terjadwal yang menghitung kejadian les dari jadwal rutin aktif + adjustment efektif;
- pengiriman pengingat 60 menit sebelum sesi mulai (dapat dikonfigurasi) kepada Wali Murid dan Tutor aktif;
- pengiriman melalui in-app, email template baru `session-reminder`, dan WhatsApp (SPEC 13);
- CronJob kedua berinterval 5 menit dengan advisory lock yang sama, membuat outbox lalu dispatch.

Implementasi bergantung pada Plan 10 (kanal WhatsApp) untuk pengiriman WA, dan hanya dimulai setelah SPEC 14 disetujui.

## 2. Ruang Lingkup

### Termasuk

- Enum `SESSION_REMINDER` pada `notification_type` + migrasi.
- Konfigurasi baru di `reminders.config.ts`: enabled, cron, lead minutes, timezone.
- Utilitas timezone/perhitungan waktu lokal di `session-reminder.util.ts`.
- Service `SessionRemindersService.createReminders(db, now)` untuk menghitung kandidat dan insert outbox.
- CronJob kedua di `ScheduledJobsScheduler` dan orkestrasi `ScheduledJobsService.runSessionReminders()`.
- Perluasan `NotificationOutboxDispatcher` untuk tipe `SESSION_REMINDER`.
- Konten notifikasi in-app dan email template `session-reminder`.
- Aktivasi WhatsApp untuk `SESSION_REMINDER` melalui mekanisme Plan 10.
- Unit test, pembaruan test existing, dan update `.env.example`/docs.

### Tidak termasuk

- Membuat atau mengubah `lesson_sessions`, absensi, jadwal, invoice, atau honor.
- Pengingat untuk `TUTOR_OFFER` atau `LESSON_REQUEST_*`.
- Pengingat berulang selain satu lead time yang dikonfigurasi.
- Retry otomatis untuk pengiriman yang gagal.
- UI preferensi/opt-in pengguna.

## 3. Keputusan Desain Kunci

| Keputusan | Implementasi |
| --- | --- |
| Sumber kejadian | Jadwal rutin aktif (`lesson_schedules.is_active` + `lesson_schedule_slots.is_active`) karena `lesson_sessions` baru dibuat saat absensi |
| Penyesuaian jadwal | Resolve per tanggal dengan `resolveEffectiveForDate` existing; `LEAVE`/`TERMINATION` dilewati; perubahan sementara/permanen menggeser hari/jam |
| Timezone | Jam slot adalah waktu lokal `SESSION_REMINDER_TIMEZONE` (default `Asia/Jakarta`), dikonversi ke UTC; cron memakai UTC |
| Lead time | `SESSION_REMINDER_LEAD_MINUTES` default `60`; kandidat jika `startUtc > now && startUtc <= now + lead` |
| Presisi | CronJob kedua `*/5 * * * *` (configurable) → terkirim sekitar 55–60 menit sebelum mulai |
| Dedupe | Unique `notification_outbox.dedupe_key` dengan key `session-reminder:{slotId}:{sessionDate}:{startTime}:{recipientId}` |
| Penerima | Wali Murid + Tutor, masing-masing hanya jika `status = 'ACTIVE'`; satu baris outbox per penerima |
| Skip kondisi | Slot/schedule nonaktif, tanggal diblokir cuti/berhenti, atau sudah ada `lesson_sessions` untuk slot+tanggal |
| Lock | Advisory lock scheduler existing agar tick session reminder tidak paralel dengan tick `reminders`/instance lain |
| Pengiriman | Outbox → dispatcher existing → in-app + email + WA; tanpa tabel/queue baru |
| Konten | Judul/isi generik "akan segera dimulai" agar tidak terikat nilai lead |

## 4. Perubahan Database

### 4.1 Enum (`schema/enums.ts`)

Tambah nilai ke `notificationTypeEnum`:

- `SESSION_REMINDER`

Export tipe `NotificationType` otomatis mencakup nilai baru.

### 4.2 Migrasi

- Jalankan `bun run db:generate` setelah Plan 10 (atau sekaligus) untuk menghasilkan migrasi penambahan nilai enum.
- Pastikan migrasi hasil generate tidak menghapus/mengubah data existing.
- Jalankan `bun run db:migrate`.
- Tidak ada perubahan struktur `notification_outbox`; kolom status WA disiapkan Plan 10.

### 4.3 DTO

- Tambah `SESSION_REMINDER` pada daftar `enum` `NotificationDto.type` di `notification-response.dto.ts`.

## 5. Konfigurasi

Perluas `reminders.config.ts` (dan tabel `.env.example`):

```dotenv
SESSION_REMINDER_ENABLED=true
SESSION_REMINDER_LEAD_MINUTES=60
SESSION_REMINDER_CRON=*/5 * * * *
SESSION_REMINDER_TIMEZONE=Asia/Jakarta
```

| Variabel | Default | Validasi |
| --- | --- | --- |
| `SESSION_REMINDER_ENABLED` | `true` | Boolean `true/false/1/0/yes/no` seperti `REMINDERS_ENABLED` |
| `SESSION_REMINDER_LEAD_MINUTES` | `60` | Bilangan bulat 1–1440 |
| `SESSION_REMINDER_CRON` | `*/5 * * * *` | Cron 6 field valid via `CronTime`; tidak valid gagal startup |
| `SESSION_REMINDER_TIMEZONE` | `Asia/Jakarta` | IANA timezone valid via `Intl.DateTimeFormat`; tidak valid gagal startup |

- `RemindersConfig` ditambah field `sessionEnabled`, `sessionLeadMinutes`, `sessionCron`, `sessionTimezone`.
- `REMINDERS_ENABLED=false` tetap menonaktifkan seluruh job, termasuk pengingat sesi.
- Update tabel Environment `docs/spec/README.md` setelah SPEC 14 berstatus `Implemented`.

## 6. Struktur Modul & File Map

```text
src/modules/scheduled-jobs/
  reminders.config.ts                  # + konfigurasi session reminder
  reminders.config.spec.ts             # + test validasi
  session-reminder.util.ts             # baru: timezone, tanggal lokal, dayOfWeek
  session-reminder.util.spec.ts        # baru
  session-reminders.service.ts         # baru: kandidat + insert outbox
  session-reminders.service.spec.ts    # baru
  scheduled-jobs.scheduler.ts          # + CronJob kedua session-reminders
  scheduled-jobs.scheduler.spec.ts     # update test
  scheduled-jobs.service.ts            # + runSessionReminders()
  scheduled-jobs.service.spec.ts       # update test
  scheduled-jobs.module.ts             # + provider, import LessonSessionsModule

src/modules/notifications/
  notification-content.ts              # + buildSessionReminderContent
  services/notification-outbox.dispatcher.ts      # + case SESSION_REMINDER
  services/notification-outbox.dispatcher.spec.ts # update test
  dto/notification-response.dto.ts     # + SESSION_REMINDER di enum Swagger

src/infrastructure/database/schema/
  enums.ts                             # + SESSION_REMINDER
  migrations/<generated>.sql           # hasil db:generate

src/infrastructure/mail/
  mail.types.ts                        # + SessionReminderMailData + template map
  mail.service.ts                      # + sendSessionReminder + switch
  templates/index.ts                   # + renderSessionReminder
  templates/session-reminder.ts        # baru

.env.example
docs/spec/README.md                    # gate sudah ditambah; env setelah implementasi
```

Tidak ada controller, endpoint, atau halaman dashboard baru.

## 7. Detail Implementasi

### 7.1 Konfigurasi (`reminders.config.ts`)

- Tambah parsing `SESSION_REMINDER_ENABLED` dengan helper boolean existing.
- `SESSION_REMINDER_LEAD_MINUTES`: trim, `Number`, validasi `Number.isInteger && value >= 1 && value <= 1440`; default `60`.
- `SESSION_REMINDER_CRON`: default `*/5 * * * *`; validasi `new CronTime(cron)`; error → throw dengan pesan jelas.
- `SESSION_REMINDER_TIMEZONE`: default `Asia/Jakarta`; validasi `new Intl.DateTimeFormat('en-US', { timeZone })` di try/catch; error → throw.
- Kembalikan field baru dalam `RemindersConfig`.

### 7.2 Utilitas Timezone (`session-reminder.util.ts`)

- `dayOfWeekFromDateOnly(dateOnly)`: `new Date(`${dateOnly}T00:00:00Z`).getUTCDay()`; `0` → `7` (Senin=1).
- `localDateOnly(instant, timeZone)`: gunakan `Intl.DateTimeFormat('en-CA', { timeZone, year:'numeric', month:'2-digit', day:'2-digit' })` atau `formatToParts`; hasil `YYYY-MM-DD`.
- `localDateTimeToUtc(dateOnly, time, timeZone)`:
  - parse `YYYY-MM-DD` dan `HH:MM`;
  - tentukan offset zona waktu untuk tanggal tersebut (format bagian waktu `Intl.DateTimeFormat` dengan `timeZoneName`/`hourCycle: 'h23'`);
  - hitung instant UTC `Date.UTC(y, m-1, d, h, min) - offsetMs`, lakukan koreksi bila hasil format balik berbeda (aman untuk DST);
  - hasil `Date`.
- `isValidTimeZone(timeZone)`: cek `Intl.DateTimeFormat`.
- Normalisasi jam `HH:MM:SS` → `HH:MM` memakai `normalizeTime` existing.
- Unit test wajib: `Asia/Jakarta` (UTC+7), tanggal biasa, sesi 00:15 (diingatkan 23:15 hari sebelumnya), akhir bulan/tahun.

### 7.3 Scheduler Kedua (`scheduled-jobs.scheduler.ts`)

- Konstanta `SESSION_REMINDER_CRON_JOB = 'session-reminders'`.
- Di `onModuleInit`: buat `CronJob(this.config.sessionCron, () => void this.scheduledJobsService.runSessionReminders().catch(log))`; daftarkan via `schedulerRegistry.addCronJob(SESSION_REMINDER_CRON_JOB, job)`; `job.start()`; log konfigurasi.
- Di `onModuleDestroy`: hentikan/hapus kedua cron job; tangani error penghapusan dengan warning.
- Pastikan test tidak menggantung: `onModuleDestroy` menghapus job; test bootstrap memakai `REMINDERS_ENABLED=false`.

### 7.4 Orkestrasi (`scheduled-jobs.service.ts`)

- Tambah method `runSessionReminders(): Promise<void>`:
  - Jika `!config.enabled || !config.sessionEnabled`: log debug dan return.
  - Ambil advisory lock scheduler existing (`acquireSchedulerLock(pool)`); jika tidak didapat, log warning, release, return.
  - Dalam try/finally:
    - `now = new Date()`;
    - transaksi `this.db.transaction(async (tx) => { const created = await this.sessionRemindersService.createReminders(tx, now); const processed = await this.outboxDispatcher.dispatch(tx, now); ... })`;
    - log jumlah outbox baru dan diproses serta durasi;
    - tangkap error agar tidak crash proses cron;
    - release lock.
- Tick `reminders` existing tetap berjalan; lock yang sama mencegah dua tick berjalan bersamaan.

### 7.5 Perhitungan Kandidat (`session-reminders.service.ts`)

- `createReminders(db: DbExecutor, now: Date = new Date()): Promise<number>`.
- `localToday = localDateOnly(now, timezone)`; `dates = [localToday, addDays(localToday, 1)]` (gunakan `addDays` existing).
- Query slot aktif:
  - `lesson_schedule_slots` join `lesson_schedules` (`is_active` keduanya true), `student_assignments`, `student_registrations`, `students`, alias `parentUsers`, alias `tutorUsers`, `lesson_schedule_slot_subjects`, `subjects`.
  - Field: slotId, assignmentId, dayOfWeek, startTime, endTime, studentName, parentId/name/email/phone/status, tutorId/name/email/phone/status, subjectNames (agregasi/query terpisah).
  - Filter akun aktif saat memilih penerima (jangan buang slot hanya karena salah satu nonaktif; penerima lain tetap dapat).
- Batch mapel: query `lessonScheduleSlotSubjects` + `subjects` untuk seluruh slotIds; group by slotId.
- Adjustment: gunakan `EffectiveScheduleService.loadActiveAdjustments(db, slotIds)` (import `LessonSessionsModule` yang sudah mengekspor service) dan group by slotId; resolve per tanggal dengan fungsi exported `resolveEffectiveForDate(base, adjustments, date)`.
- Sesi existing: query `lesson_sessions` untuk `scheduleSlotId in slotIds` dan `sessionDate in dates`; buat set `${slotId}:${date}`; skip jika ada.
- Untuk setiap slot, tanggal, cek:
  1. `resolved.blocked` → skip.
  2. `resolved.dayOfWeek !== dayOfWeekFromDateOnly(date)` → skip.
  3. `startTime = normalizeTime(resolved.startTime)`, `endTime = normalizeTime(resolved.endTime)`.
  4. `startUtc = localDateTimeToUtc(date, startTime, timezone)`.
  5. `startUtc <= now || startUtc > new Date(now.getTime() + leadMinutes * 60_000)` → skip.
  6. existing session set → skip.
- Penerima: array `{ id, phone, email, name }` dari parent/tutor bila status `ACTIVE`; dedupe id (jika parent dan tutor id sama, jarang).
- Outbox row per penerima:
  - `type: 'SESSION_REMINDER'`, `stage: null`, `entityType: 'SCHEDULE_SLOT'`, `entityId: slot.id`;
  - `dedupeKey: session-reminder:${slot.id}:${date}:${startTime}:${recipient.id}` dipotong 200;
  - `payload`: `{ scheduleSlotId, assignmentId, studentName, tutorName, dayOfWeek: resolved.dayOfWeek, sessionDate: date, startTime, endTime, subjectNames, linkPath: /dashboard/schedule/${slot.id} }`.
- Insert via `insertOutboxRows(db, rows)` (helper existing `ON CONFLICT DO NOTHING`) atau insert batch langsung; return jumlah baris baru.

### 7.6 Konten & Dispatcher

- `notification-content.ts`:

```ts
buildSessionReminderContent({
  studentName, tutorName, dayOfWeek, sessionDate, startTime, endTime, subjectNames, linkPath
})
```

  - title: `Pengingat sesi les ${studentName}`
  - body: `${studentName} dijadwalkan les bersama ${tutorName} pada ${formatSchedule(dayOfWeek, startTime, endTime)} tanggal ${formatDateId(sessionDate)}. Mapel: ${subjectNames.join(', ') || '-'}. Sesi akan segera dimulai.`
  - linkPath sesuai payload.

- `NotificationOutboxDispatcher.buildReminder`:
  - tambah case `SESSION_REMINDER` yang membaca payload dan memanggil builder di atas;
  - `requestFor` mengembalikan `{ template: 'session-reminder', data: { recipientName, studentName, tutorName, dayOfWeek, sessionDate, startTime, endTime, subjectNames, linkPath } }`;
  - `notify` dipanggil dengan `sendWhatsApp: true` bila `row.user.role !== 'ADMIN'` (penerima session reminder selalu PARENT/TUTOR) dan `phone: row.user.phone` (lihat Plan 10);
  - dedupe key memakai `outbox.dedupeKey`.
- `mail.types.ts` tambah `SessionReminderMailData` dan entry `'session-reminder'` di `MailTemplatePayloadMap`.
- `mail.service.ts` tambah `sendSessionReminder` dan case di `sendRequest`.
- `templates/session-reminder.ts` render HTML + teks dengan detail Siswa, Tutor, Tanggal, Jam, Mapel, CTA link; daftarkan di `templates/index.ts`.
- DTO Swagger: tambah `SESSION_REMINDER`.

## 8. Pengujian

- `reminders.config.spec.ts`: default session config, nilai valid, lead/timezone/cron invalid gagal.
- `session-reminder.util.spec.ts`: konversi lokal→UTC (termasuk 00:15 → hari sebelumnya 23:15), `localDateOnly`, `dayOfWeekFromDateOnly`.
- `session-reminders.service.spec.ts` dengan fake `now` dan mock DB chain (ikuti pola spec scheduled-jobs existing):
  - kejadian normal masuk jendela → outbox untuk parent dan tutor;
  - kejadian di luar jendela → tidak ada outbox;
  - adjustment `TEMPORARY_CHANGE`/`PERMANENT_CHANGE` menghasilkan hari/jam efektif;
  - `LEAVE`, `TERMINATION`, slot/schedule nonaktif, sesi sudah ada → skip;
  - akun ditangguhkan → penerima tersebut dilewati;
  - tick berulang/dedupe → tidak duplikat;
  - payload dan dedupe key sesuai.
- `notification-outbox.dispatcher.spec.ts`: case `SESSION_REMINDER` menghasilkan konten, email template `session-reminder`, dan `sendWhatsApp: true` untuk non-admin.
- `mail.service.spec.ts` dan render template: escaping, link, format tanggal/jam/mapel.
- `scheduled-jobs.scheduler.spec.ts` dan `scheduled-jobs.service.spec.ts`: registrasi/penghapusan CronJob kedua, flag disabled, lock, orkestrasi create + dispatch.
- Verifikasi manual: atur lead 60, buat jadwal aktif yang mulai ~60 menit dari sekarang (perhatikan timezone), jalankan tick manual/service test atau tunggu cron; periksa `notification_outbox`, baris `notifications`, email log/WA log; pastikan tidak ada duplikat saat tick kedua.

## 9. Perintah Verifikasi

```bash
cd server
bun run test
bun run lint
bun run build
bun run db:generate
bun run db:migrate
```

## 10. Kriteria Selesai

- Semua aturan SPEC 14 §1–§6 terimplementasi dan teruji.
- Pengingat terkirim ke Wali Murid dan Tutor aktif sekitar 60 menit sebelum sesi mulai melalui in-app, email, dan WhatsApp; tidak terkirim untuk slot cuti/berhenti/nonaktif atau sesi yang sudah tercatat.
- Idempotensi terjaga (unique dedupe key + advisory lock); tidak ada duplikat antar tick atau instance.
- Test baru dan existing lulus; lint dan build lulus; migrasi bersih.
- Setelah implementasi: status SPEC 14 di header dan `docs/spec/README.md` menjadi `Implemented`; env baru ditambahkan ke tabel Environment README.

## 11. Risiko & Catatan Implementasi

- **Timezone**: kesalahan konversi lokal↔UTC dapat menggeser pengingat 7 jam; wajib test lintas tengah malam dan tanggal/bulan/tahun. Jangan memakai tanggal lokal server.
- **Presisi cron**: dengan cron 5 menit pengingat terkirim 55–60 menit sebelum mulai; jika server mati sesaat, tick berikutnya menyusul selama sesi belum mulai; jika sesi sudah mulai, lewati (jangan kirim terlambat).
- **Double tick**: CronJob `reminders` dan `session-reminders` dapat berjalan bersamaan; gunakan advisory lock yang sama untuk mencegah dispatch/insert ganda dan race dengan outbox existing.
- **Data skala**: hindari query N+1; batch mapel, adjustment, dan pengecekan sesi existing.
- **Session vs operator**: `SESSION_REMINDER` penamaannya konsisten di enum, DTO, outbox payload, dan test.
- **Dependensi modul**: `ScheduledJobsModule` mengimpor `LessonSessionsModule` untuk `EffectiveScheduleService`; pastikan tidak menimbulkan circular dependency.
- **Log**: jangan mencatat payload yang memuat data pribadi berlebih; log jumlah dan ID saja sesuai kebiasaan existing.
