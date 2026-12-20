# Plan — Implementasi Antrean Email (BullMQ)

**Modul:** `15-mail-queue` (baru), revisi `10-mail`, integrasi `notifications`, `auth`, dan `scheduled-jobs`
**Fase:** Lintas fase (pasca Fase 10)
**Rujukan:** `../spec/15-mail-queue.md`, `../spec/10-mail.md`, `../spec/11-scheduled-jobs.md`, `../spec/14-session-reminder.md`

## 1. Ringkasan

Plan ini menjelaskan pemindahan pengiriman email dari request path ke antrean berbasis **BullMQ + Redis**:

- `MailService` tetap menjadi API pemanggil, tetapi hanya merender email lalu memasukkan job ke BullMQ;
- SMTP hanya dipanggil oleh worker BullMQ di proses terpisah;
- request API tidak lagi menunggu koneksi atau pengiriman SMTP;
- email yang gagal dikirim dicoba ulang dengan exponential backoff hingga batas percobaan;
- status pengiriman tetap memakai kolom `notifications.email_sent_at` dan `notifications.email_error` yang sudah ada;
- **tidak ada perubahan skema database dan tidak ada migrasi**;
- Redis untuk cache tetap terpisah dari Redis queue; implementasi cache sendiri tidak termasuk plan ini.

Implementasi hanya dimulai setelah SPEC 15 berstatus `Planned`/`In Progress`.

## 2. Ruang Lingkup

### Termasuk

- Dependency `bullmq` dan `ioredis`.
- Konfigurasi queue dan koneksi Redis queue dengan validasi startup.
- `MailQueueService` sebagai producer BullMQ dan abstraksi enqueue.
- Refactor `MailService` menjadi renderer + enqueue; transport SMTP tidak lagi dipakai di proses API.
- Worker BullMQ standalone (`src/mail-worker.ts`) dengan retry, backoff, expiry, dan graceful shutdown.
- Update status `notifications.emailSentAt`/`emailError` dari worker.
- Refactor `NotificationsService.notify()` agar tidak menunggu SMTP.
- Refactor `AuthService.forgotPassword()` agar email reset masuk queue.
- Refactor `NotificationOutboxDispatcher`/`ScheduledJobsService` agar dispatch email tidak berada di dalam transaksi DB panjang.
- Update `.env.example`, test existing/baru, dan dokumentasi SPEC.
- Verifikasi manual dengan Redis dan worker.

### Tidak termasuk

- Perubahan skema/tabel/enum/index dan migrasi Drizzle.
- Implementasi cache Redis; Redis cache baru direncanakan terpisah.
- Queue untuk WhatsApp; pengiriman WA tetap mengikuti perilaku existing.
- Bull Board, dashboard operasional, atau endpoint admin untuk queue.
- Fallback outbox DB jika Redis mati saat enqueue.
- Perubahan template email, penerima, konten, atau aturan retry di sisi provider SMTP.
- Retry pengiriman WhatsApp dan perubahan DTO response API.
- Perubahan kontrak endpoint selain latency dan ketahanan terhadap kegagalan queue/SMTP.

## 3. Keputusan Desain Kunci

| Keputusan | Implementasi |
| --- | --- |
| Broker | BullMQ di atas Redis; tidak memakai RabbitMQ di plan ini |
| Topologi Redis | Rekomendasi: instance Redis khusus queue, terpisah dari Redis cache; mode satu instance didukung lewat konfigurasi dengan syarat `noeviction` + AOF |
| Producer | `MailService` merender email lalu `Queue.add`; tidak pernah memanggil SMTP |
| Worker | Proses standalone `node dist/mail-worker.js`, satu codebase/image dengan API |
| Request path | Enqueue gagal/timeout tidak menggagalkan request; error dicatat ke log dan `emailError` best-effort |
| Job payload | Snapshot email yang sudah dirender (`to`, `subject`, `html`, `text`) + metadata, tanpa data sensitif tambahan |
| Idempotensi enqueue | `jobId` deterministik untuk email notifikasi; enqueue ganda mengembalikan job yang sama selama job masih ada |
| Retry | Exponential backoff, attempts terbatas; email reset password dibatasi `expiresAt` 60 menit |
| Status pengiriman | `emailSentAt` diisi worker setelah SMTP sukses; `emailError` diisi saat enqueue gagal atau percobaan terakhir gagal |
| At-least-once | Crash setelah SMTP menerima email tetapi sebelum job selesai dapat menyebabkan kirim ulang |
| Database | Tidak ada migration; hanya update kolom existing `notifications.email_sent_at`/`email_error` |
| Scheduler | Pembuatan data/outbox dalam transaksi, dispatch/enqueue di luar transaksi; dedupe existing menjaga retry |

## 4. Perubahan Database

Tidak ada perubahan skema.

Kolom yang sudah ada dan tetap dipakai:

| Kolom | Perilaku baru |
| --- | --- |
| `notifications.email_sent_at` | Null saat enqueue; diisi worker setelah SMTP sukses |
| `notifications.email_error` | Diisi best-effort saat enqueue gagal atau job gagal final; dikosongkan worker saat sukses |

Catatan:

- `notifications` tetap dibuat secara sinkron di request path.
- Tidak ada tabel `mail_outbox` atau tabel queue baru.
- Tidak perlu menjalankan `bun run db:generate`/`db:migrate`.

## 5. Konfigurasi

Tambahkan ke `.env.example` pada bagian Email:

```dotenv
# Optional. true/false. Disable only for tests/local without Redis; disabled means email is skipped.
MAIL_QUEUE_ENABLED=true
# Required when MAIL_QUEUE_ENABLED=true. Dedicated Redis for BullMQ (redis:// or rediss://).
REDIS_QUEUE_URL=redis://localhost:6379/0
# Optional. Worker concurrency. Default: 5.
MAIL_QUEUE_CONCURRENCY=5
# Optional. Maximum delivery attempts per email. Default: 5.
MAIL_QUEUE_MAX_ATTEMPTS=5
# Optional. Base exponential backoff delay in ms. Default: 30000.
MAIL_QUEUE_BACKOFF_MS=30000
# Optional. Maximum time the request path waits for Redis enqueue in ms. Default: 1000.
MAIL_QUEUE_ENQUEUE_TIMEOUT_MS=1000
```

| Variabel | Default | Validasi |
| --- | --- | --- |
| `MAIL_QUEUE_ENABLED` | `true` | Boolean `true/false/1/0/yes/no`; nilai tidak valid gagal startup |
| `REDIS_QUEUE_URL` | — | Wajib jika queue aktif; harus URL `redis://` atau `rediss://`; nilai tidak valid gagal startup |
| `MAIL_QUEUE_CONCURRENCY` | `5` | Bilangan bulat 1–50; dipakai worker |
| `MAIL_QUEUE_MAX_ATTEMPTS` | `5` | Bilangan bulat 1–10 |
| `MAIL_QUEUE_BACKOFF_MS` | `30000` | Bilangan bulat 1000–3600000 ms |
| `MAIL_QUEUE_ENQUEUE_TIMEOUT_MS` | `1000` | Bilangan bulat 100–10000 ms |

Aturan:

- Jika `MAIL_QUEUE_ENABLED=false`, `MailModule` tidak membuat koneksi Redis; `MailService` tidak mengirim/mengantrekan email dan hanya log debug. Worker juga tidak memproses job. Ini dipakai untuk test e2e/lokal tanpa Redis.
- Jika `MAIL_QUEUE_ENABLED=true`, `REDIS_QUEUE_URL` wajib ada dan valid; koneksi tetap dibuat lazy/background sehingga Redis yang sedang mati tidak menggagalkan startup API, tetapi enqueue akan gagal cepat.
- Worker membaca konfigurasi yang sama. `MAIL_QUEUE_CONCURRENCY` hanya relevan untuk worker.
- `MAIL_QUEUE_ENABLED=false` tidak boleh dipakai di production tanpa disengaja; log warning saat startup jika queue nonaktif.

### 5.1 Topologi Redis

**Rekomendasi (default): dua instance Redis**

1. Redis cache (nanti): boleh memakai `allkeys-lru`, tidak wajib persistence.
2. Redis queue: hanya BullMQ, `maxmemory-policy noeviction`, AOF/persistence aktif.

**Mode satu instance** (jika batasan infrastruktur):

- `REDIS_QUEUE_URL` menunjuk Redis yang sama dengan cache.
- Queue memakai logical DB 0; cache nanti wajib memakai logical DB lain (mis. DB 1).
- `maxmemory-policy` tetap `noeviction` untuk seluruh instance; cache tidak boleh mengandalkan eviction LRU, semua key cache wajib TTL dan dibatasi ukurannya.
- AOF aktif untuk seluruh instance.
- Tidak ada perbedaan kode; hanya nilai `REDIS_QUEUE_URL` dan konfigurasi Redis/cache.

## 6. Struktur Modul & File Map

```text
src/infrastructure/mail/
  mail.module.ts                       # global producer module; tidak lagi menyediakan transport ke API
  mail.service.ts                      # render + enqueue; error queue dilempar ke call site
  mail.types.ts                        # + tipe MailJobData/MailEnqueueOptions
  mask-email.ts                        # util mask email dipakai service & worker/log
  queue/
    mail-queue.config.ts               # loadMailQueueConfig + validasi
    mail-queue.config.spec.ts          # baru
    mail-queue.constants.ts            # nama queue/job, default retention
    mail-queue.service.ts              # producer BullMQ + timeout + lifecycle
    mail-queue.service.spec.ts         # baru
    mail-job-status.service.ts         # update status notifikasi + cek sudah terkirim
    mail-job-status.service.spec.ts    # baru
    mail-worker.service.ts             # consumer BullMQ, retry/expiry/ack, graceful shutdown
    mail-worker.service.spec.ts        # baru
  worker/
    mail-worker.module.ts              # ConfigModule + DatabaseModule + transport + worker
  transport/                           # existing, dipakai worker
    mail-transport.interface.ts
    smtp.transport.ts
    log.transport.ts

src/mail-worker.ts                     # entrypoint standalone `NestFactory.createApplicationContext`
src/infrastructure/mail/templates/     # tidak berubah

src/modules/notifications/services/
  notifications.service.ts             # enqueue email, tidak menunggu SMTP
  notifications.service.spec.ts        # update test
  notification-outbox.dispatcher.ts    # tetap memanggil notify; tidak butuh perubahan besar
  notification-outbox.dispatcher.spec.ts # update test bila perlu

src/modules/auth/auth.service.ts       # forgotPassword: catch error queue, response tetap generik
src/modules/auth/auth.service.spec.ts  # + test queue failure

src/modules/scheduled-jobs/
  scheduled-jobs.service.ts            # dispatch di luar transaksi
  scheduled-jobs.service.spec.ts       # update test
  scheduled-jobs.module.ts             # bila perlu wiring tetap

src/app.module.ts                      # tetap import MailModule; tidak mengimpor worker
test/app.e2e-spec.ts                   # set MAIL_QUEUE_ENABLED=false di hoisted env
package.json                           # dependency + script worker:mail / worker:mail:dev
.env.example
docs/spec/15-mail-queue.md
docs/spec/10-mail.md
docs/spec/11-scheduled-jobs.md
docs/spec/14-session-reminder.md
docs/spec/README.md
```

Tidak ada controller, endpoint, atau DTO API baru.

## 7. Detail Implementasi

### 7.1 Konfigurasi Queue (`mail-queue.config.ts`)

- `loadMailQueueConfig(configService): MailQueueConfig` mengembalikan `{ enabled, redisUrl, concurrency, maxAttempts, backoffMs, enqueueTimeoutMs }`.
- Helper parsing boolean mengikuti pola `reminders.config.ts`.
- Validasi URL memakai `new URL(redisUrl)` dan memastikan protocol `redis:` atau `rediss:` serta host tidak kosong.
- Nilai numerik di-parse dengan `Number`, harus integer dan dalam rentang.
- Jangan pernah log `REDIS_QUEUE_URL` lengkap karena bisa memuat password.
- `mail-queue.constants.ts`: nama queue `mail`, nama job `send`, versi payload `1`, retention selesai 24 jam/1000 job, retention gagal 7 hari/5000 job.

### 7.2 Producer (`MailQueueService`)

- Membuat BullMQ `Queue('mail', { connection })` dengan koneksi ioredis producer yang fail-fast:
  - `enableOfflineQueue: false`;
  - `connectTimeout` pendek (mis. 2000 ms);
  - `maxRetriesPerRequest` kecil;
  - error listener terpasang agar error koneksi tidak menjadi unhandled error;
  - koneksi dibuat lazy/background dan tidak ditunggu di request.
- `enqueue(mail: OutgoingMail, options)`:
  - jika `!enabled`: log debug, return tanpa error;
  - bentuk `MailJobData`:

```ts
interface MailJobData {
  version: 1;
  kind: 'notification' | 'password-reset';
  template: MailTemplateName;
  mail: OutgoingMail;
  notificationId?: string;
  expiresAt?: string; // ISO 8601, opsional
}
```

  - `jobId`:
    - email notifikasi: `notification-${notificationId}` (tanpa karakter `:`);
    - reset password: `password-reset-${randomUUID()}`.
  - opsi job: `attempts`, `backoff: { type: 'exponential', delay: backoffMs }`, `removeOnComplete`, `removeOnFail`.
  - `queue.add` dibungkus timeout `enqueueTimeoutMs` dengan `Promise.race` + pembersihan timer; error/timeout dilempar ke pemanggil (`MailService` → call site).
  - Timeout tidak membatalkan publish yang mungkin sudah diterima Redis; ini konsekuensi at-least-once dan dicatat di log.
- Lifecycle: `OnModuleDestroy` menutup queue/koneksi (`queue.close()`), tidak menunggu job.
- Producer tidak membuat Worker dan tidak membuka koneksi blocking.

### 7.3 `MailService`

- `MailService` tidak lagi meng-inject `MAIL_TRANSPORT`; inject `MailQueueService` dan `ConfigService`.
- Method existing (`sendPasswordReset`, `sendLessonRequestNotification`, `sendTutorOffer`, `sendInvoiceIssued`, `sendInvoicePaid`, `sendSessionAttendanceVerification`, `sendLessonRequestReminder`, `sendInvoiceDueSoon`, `sendInvoiceOverdue`, `sendSessionReminder`, `sendRequest`) tetap ada dan tetap melakukan render + resolve link.
- Perubahan internal:
  - email kosong → return tanpa enqueue;
  - render template → panggil `MailQueueService.enqueue(rendered, options)`;
  - tidak ada `try/catch` yang menelan error transport/queue; error queue dilempar agar call site dapat mencatat `emailError`/log.
- Tambahan opsi internal:
  - `sendRequest(email, request, options?: { notificationId?: string })`;
  - `sendPasswordReset` Otomatis men-set `kind = 'password-reset'`, `template = 'password-reset'`, `expiresAt = now + 60 menit`.
- Template dan `resolveLink` tidak berubah.
- `maskEmail` diekstrak ke util agar dipakai worker/log.

### 7.4 Worker (`MailWorkerModule`, `MailWorkerService`, `src/mail-worker.ts`)

- `src/mail-worker.ts`:
  - `NestFactory.createApplicationContext(MailWorkerModule)`;
  - aktifkan shutdown hooks;
  - tangani `SIGINT`/`SIGTERM` → tutup context/worker dengan graceful.
- `MailWorkerModule` tidak diimpor `AppModule`; berisi:
  - `ConfigModule.forRoot({ isGlobal: true })`;
  - `DatabaseModule`;
  - provider `MAIL_QUEUE_CONFIG`;
  - provider `MAIL_TRANSPORT` (factory `loadMailConfig`: `SmtpTransport` atau `LogTransport`);
  - `MailJobStatusService`, `MailWorkerService`.
- `MailWorkerService`:
  - membuat BullMQ `Worker('mail', processor, { connection, concurrency, lockDuration: 60_000, maxStalledCount: 2 })`;
  - koneksi worker terpisah dari producer/cache dengan `maxRetriesPerRequest: null`;
  - `processor(job)`:
    1. validasi `job.data.version === 1` dan struktur `mail`; jika tidak valid lempar `UnrecoverableError`;
    2. jika `expiresAt` ada dan sudah lewat: log, return (job selesai tanpa kirim);
    3. jika `notificationId` ada: cek status notifikasi; jika query gagal lempar agar retry tanpa mengirim; jika `emailSentAt` sudah terisi log + return (skip duplikat);
    4. panggil `transport.send(mail)`; error dibiarkan naik ke BullMQ untuk retry;
    5. setelah sukses: update `notifications` (`emailSentAt = now`, `emailError = null`) bila `notificationId` ada; error update hanya di-log dan tidak dilempar;
    6. return.
  - event `failed`: log error dengan jobId, attempt, kind, template, penerima disamarkan; jika `job.attemptsMade >= job.opts.attempts` (percobaan final), update `emailError` best-effort untuk `notificationId` yang ada. Error handler tidak boleh melempar unhandled rejection.
  - event `completed`/`error` worker: log operasional tanpa payload email/token.
  - `OnApplicationShutdown`: `await worker.close()` untuk menunggu job aktif selesai; job yang belum selesai akan diambil ulang setelah lock/stalled.
- Worker tidak membungkus pengiriman dalam transaksi DB; update status adalah query tunggal autocommit.
- `MailJobStatusService` menyediakan method:
  - `getNotificationEmailStatus(notificationId)` untuk cek `emailSentAt`;
  - `markSent(notificationId, sentAt)` update sukses;
  - `markError(notificationId, message)` update error (truncate 1000 karakter).
  Semua method menerima/memakai Drizzle existing tanpa tabel baru.

### 7.5 `NotificationsService.notify()`

- Tetap insert notifikasi in-app dengan `onConflictDoNothing` dan hanya memproses recipient yang benar-benar baru di-insert.
- Untuk setiap notifikasi baru yang punya email dan `sendEmail`:
  - render request lewat `input.sendEmail(recipient)`;
  - panggil `mailService.sendRequest(email, request, { notificationId: insertedRow.id })`;
  - tidak ada update `emailSentAt` di sini;
  - bungkus per recipient dengan `try/catch`: jika enqueue gagal, `MailJobStatusService.markError` best-effort dengan prefix `QUEUE_ENQUEUE_FAILED: ...`, log error, dan lanjut tanpa melempar.
- WhatsApp tetap berjalan seperti existing (`whatsappTask`) dan independen; kegagalan email/queue tidak menggagalkan WA maupun notifikasi in-app.
- `NotifyResult.failed` tetap menandakan kegagalan insert notifikasi in-app, bukan kegagalan enqueue email.
- Email untuk notifikasi yang sudah pernah dibuat (conflict) tidak di-enqueue ulang.
- `Promise.all([emailTask, whatsappTask])` tetap menunggu semua task selesai, tetapi `emailTask` hanya berisi operasi Redis yang dibatasi timeout dan tidak memanggil SMTP.

### 7.6 `AuthService.forgotPassword()`

- Alur pembuatan token dan transaksi DB tetap sama.
- Panggil `mailService.sendPasswordReset(email, resetLink, user.name)` di dalam `try/catch`.
- Jika enqueue gagal (Redis mati/timeout), catat log terstruktur (email disamarkan) dan tetap kembalikan pesan generik `Jika email terdaftar, tautan reset password sudah dikirim`.
- Tidak ada perubahan response, rate limit, atau masa berlaku token.

### 7.7 Scheduler dan Dispatcher

- Saat ini `NotificationOutboxDispatcher.dispatch()` dipanggil di dalam transaksi `ScheduledJobsService`. Setelah perubahan:
  - `runAll()` tetap membungkus job expiry/pembuatan pengingat dalam transaksi masing-masing, tetapi langkah `pengiriman notifikasi` memanggil `outboxDispatcher.dispatch(this.db, now)` **di luar** `db.transaction` (tidak ada transaksi yang menunggu Redis/WA).
  - `runSessionReminders()`: transaksi pertama hanya menjalankan `sessionRemindersService.createReminders(tx, now)`; setelah commit, panggil `outboxDispatcher.dispatch(this.db, now)` sambil tetap memegang advisory lock sampai selesai.
  - `NotificationOutboxDispatcher` tetap menandai `processedAt` setelah `notify()` selesai; notifikasi in-app/outbox dedupe existing mencegah duplikasi bila proses crash di tengah dispatch dan tick berikutnya mengulang.
  - Kegagalan enqueue email di dalam `notify` dicatat ke `emailError` dan tidak membuat `notify` melempar, sehingga outbox tetap dapat ditandai selesai; email yang gagal karena Redis mati tidak otomatis di-retry dari DB (sesuai kebijakan request sukses).
- Lock scheduler tetap dipegang selama create + dispatch agar tidak ada tick ganda; namun transaksi DB tidak lagi mencakup panggilan jaringan.
- WhatsApp masih dijalankan sinkron di dalam dispatch di luar transaksi; tidak diubah di plan ini.

### 7.8 Kebijakan Kegagalan dan Status

| Kejadian | Perilaku |
| --- | --- |
| Redis queue mati saat request | `Queue.add` gagal cepat/timeout; request tetap sukses; `emailError` best-effort diisi; log error |
| Redis penuh/noeviction menolak write | Sama seperti Redis mati; email tidak masuk queue dan tidak di-retry otomatis |
| Enqueue sukses, worker mati | Job tetap di Redis (dengan AOF); diproses saat worker hidup |
| SMTP gagal sementara | Worker melempar error; BullMQ retry dengan exponential backoff |
| SMTP gagal permanen/attempts habis | Job masuk failed; `emailError` diisi best-effort; log final; tidak ada retry lagi |
| Email reset password kedaluwarsa (>60 menit) | Worker skip dan menandai job selesai; tidak mengirim link kedaluwarsa |
| SMTP sukses tetapi update status DB gagal | Log error; job tetap selesai; tidak kirim ulang |
| Worker crash setelah SMTP sukses sebelum selesai | BullMQ stalled recovery dapat mengirim ulang (at-least-once) |
| Notifikasi sudah `emailSentAt` saat job diproses ulang | Worker skip dan selesaikan job |

## 8. Pengujian

- `mail-queue.config.spec.ts`: default, parsing boolean, validasi URL `redis`/`rediss`, nilai numerik invalid/rentang, queue nonaktif tanpa URL.
- `mail-queue.service.spec.ts` (mock BullMQ Queue/connection):
  - `enqueue` mengirim `MailJobData` lengkap, `attempts`, backoff, retention;
  - `jobId` notifikasi deterministik dan tidak memuat `:`;
  - reset password memakai `expiresAt` ~60 menit;
  - `queue.add` reject/timeout → error dilempar dan timer dibersihkan;
  - `enabled=false` → tidak memanggil queue.
- `mail.service.spec.ts`:
  - render semua template dan prefix link tetap benar;
  - email kosong tidak enqueue;
  - error queue dilempar (tidak ditelan);
  - tidak ada pemanggilan transport SMTP.
- `mail-worker.service.spec.ts` (mock transport, status service, Worker):
  - sukses → transport dipanggil, status `markSent` dipanggil;
  - transport error → error dilempar agar retry; status belum dianggap terkirim;
  - notifikasi sudah `emailSentAt` → skip tanpa memanggil transport;
  - `expiresAt` lewat → skip tanpa memanggil transport;
  - payload invalid → `UnrecoverableError`;
  - update status gagal setelah sukses → tidak melempar;
  - failed final memanggil `markError`, failed non-final tidak;
  - cek status DB gagal → error dilempar tanpa memanggil transport.
- `mail-job-status.service.spec.ts`: query/update status dan pemotongan error 1000 karakter.
- `notifications.service.spec.ts`:
  - update existing: email hanya di-enqueue untuk notifikasi baru; `emailSentAt` tidak diubah di `notify`;
  - email dan WA tetap independen;
  - enqueue gagal → `emailError` diisi best-effort, `notify` tidak melempar, `failed` tetap sesuai insert notifikasi;
  - duplikat notifikasi tidak enqueue ulang.
- `auth.service.spec.ts`: `forgotPassword` tetap sukses saat `sendPasswordReset` melempar; token tetap tersimpan.
- `scheduled-jobs.service.spec.ts`:
  - dispatch dipanggil di luar transaksi (tidak ada `db.transaction` yang membungkus dispatch/pengiriman);
  - `runSessionReminders`: create dalam transaksi, dispatch setelah commit, lock tetap dipegang sampai selesai;
  - kegagalan satu langkah tidak menghentikan langkah lain sesuai perilaku existing.
- `notification-outbox.dispatcher.spec.ts`: sesuaikan mock `notify`/MailService dengan kontrak enqueue; tidak ada perubahan aturan penerima.
- `test/app.e2e-spec.ts`: set `MAIL_QUEUE_ENABLED=false` di blok `vi.hoisted` agar test tidak membutuhkan Redis.
- Verifikasi manual dengan Redis lokal + worker:
  1. Jalankan API dan worker; panggil endpoint yang memicu email, pastikan respons cepat dan log worker menunjukkan pengiriman.
  2. Matikan SMTP sementara (atau gunakan host salah): job retry sesuai backoff; setelah attempts habis `emailError` terisi.
  3. Matikan Redis: request tetap sukses, `emailError` terisi, log error; tidak ada request yang menggantung > timeout.
  4. Restart worker saat job antre: job tetap diproses setelah worker hidup.
  5. Kirim reset password: link masuk email, retry tidak melewati masa berlaku token.

## 9. Perintah Verifikasi

```bash
cd server
bun run test
bun run lint
bun run build
bun run start:worker   # setelah script ditambahkan; atau: bun run start:worker:dev
```

Tidak ada `db:generate`/`db:migrate` untuk plan ini.

## 10. Kriteria Selesai

- Tidak ada perubahan skema/tabel dan tidak ada file migrasi baru.
- Request path tidak pernah memanggil SMTP; `MailService` hanya merender dan enqueue ke BullMQ.
- Enqueue gagal/timeout tidak menggagalkan request; error tercatat dan `emailError` diisi best-effort.
- Worker standalone mengirim email, melakukan retry/backoff, menghormati expiry reset password, memperbarui status notifikasi, dan shutdown dengan aman.
- Worker terpisah dapat dijalankan dengan `node dist/mail-worker.js`; API tidak mengimpor worker.
- `NotificationOutboxDispatcher`/scheduler tidak menunggu SMTP di dalam transaksi DB.
- Email notifikasi dan reset password tidak lagi menambah latency request karena SMTP.
- Test baru dan existing lulus; lint dan build lulus.
- Setelah implementasi: ubah status SPEC 15 menjadi `Implemented`, perbarui referensi di SPEC 10/11/14 dan gate `docs/spec/README.md`, lalu tambahkan variabel env baru ke tabel Environment README.

## 11. Risiko & Catatan Implementasi

- **Dual write DB–Redis**: notifikasi in-app bisa tersimpan walau enqueue Redis gagal. Tanpa outbox DB, email tersebut hilang dan hanya tercatat di `emailError`/log. Ini disengaja karena prioritas utama adalah request sukses.
- **Redis co-location**: jika memakai satu Redis dengan cache, `maxmemory-policy` wajib `noeviction` dan AOF aktif; cache harus disiplin TTL. Jika tidak, key BullMQ dapat terbuang atau queue gagal saat memori penuh.
- **At-least-once**: crash setelah SMTP sukses sebelum job ditandai selesai dapat mengirim ulang. Pengecekan `emailSentAt` mengurangi duplikasi tetapi tidak menghilangkan race sepenuhnya.
- **Payload sensitif**: job reset password memuat link/token dan email memuat PII. Batasi retensi, amankan Redis (password/ACL/TLS/jaringan privat), dan jangan log payload. Link reset kedaluwarsa dalam 60 menit.
- **WhatsApp masih sinkron**: request yang mengirim WA tetap menunggu WAHA; plan ini hanya memindahkan email. Queue WA dapat dipertimbangkan terpisah.
- **Deployment**: worker adalah proses tambahan yang wajib dijalankan dan dipantau. Jika hanya API yang dijalankan, email akan menumpuk di Redis dan tidak terkirim.
- **Koneksi producer**: jangan memakai koneksi blocking worker atau koneksi cache untuk producer. `enableOfflineQueue: false` dan timeout wajib agar Redis mati tidak menggantung request.
- **BullMQ `jobId`**: karakter `:` tidak boleh dipakai dalam custom job id.
- **Test env**: unit test memakai mock; e2e harus menonaktifkan queue atau menyediakan Redis. Jangan membuat unit test bergantung pada Redis nyata.
- **Job retry dan expiry**: backoff besar dapat membuat email notifikasi tertunda lama; konfigurasi default 30 detik dengan 5 attempts tetap wajar. Reset password selalu dibatasi `expiresAt` agar tidak mengirim link mati.
