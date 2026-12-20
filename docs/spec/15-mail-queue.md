# 15 — Antrean Email (BullMQ)

**Status:** Implemented
**Fase:** Lintas fase (pasca Fase 10)
**Rujukan:** `10-mail.md`, `11-scheduled-jobs.md`, `14-session-reminder.md`, `../plan/12-mail-queue.md`

## 1. Ruang Lingkup

- Memindahkan pengiriman email transaksional dari request path ke antrean **BullMQ** di atas Redis.
- `MailService` tetap menjadi API untuk modul lain, tetapi hanya merender email lalu memasukkan job ke antrean; transport SMTP hanya dipanggil worker.
- Request API tidak menunggu koneksi atau pengiriman SMTP dan tetap sukses ketika Redis queue gagal menerima job.
- Email yang masuk antrean dikirim oleh worker proses terpisah dengan retry dan exponential backoff.
- Status pengiriman memakai kolom existing `notifications.email_sent_at` dan `notifications.email_error`; **tidak ada perubahan skema atau migrasi database**.
- Redis untuk cache tetap terpisah dari Redis queue; implementasi cache bukan bagian SPEC ini.

Di luar ruang lingkup:

- Perubahan template, penerima, isi, atau pemicu email existing.
- Queue untuk WhatsApp; pengiriman WA tetap sinkron mengikuti SPEC 13/14.
- Outbox DB atau jaminan pengiriman email ketika Redis menolak enqueue.
- Bull Board, endpoint admin queue, atau dashboard monitoring.
- Perubahan kontrak response endpoint, termasuk response `forgot-password`.
- Implementasi cache Redis.

## 2. Konfigurasi

| Variabel | Wajib | Default | Keterangan |
| --- | --- | --- | --- |
| `MAIL_QUEUE_ENABLED` | Tidak | `true` | Boolean `true/1/yes` atau `false/0/no`; `false` menonaktifkan enqueue dan worker |
| `REDIS_QUEUE_URL` | Ya jika queue aktif | — | URL Redis khusus BullMQ (`redis://` atau `rediss://`) |
| `MAIL_QUEUE_CONCURRENCY` | Tidak | `5` | Jumlah job paralel di worker (1–50) |
| `MAIL_QUEUE_MAX_ATTEMPTS` | Tidak | `5` | Jumlah maksimal percobaan pengiriman per email (1–10) |
| `MAIL_QUEUE_BACKOFF_MS` | Tidak | `30000` | Delay dasar exponential backoff dalam milidetik (1000–3600000) |
| `MAIL_QUEUE_ENQUEUE_TIMEOUT_MS` | Tidak | `1000` | Batas waktu enqueue di request path dalam milidetik (100–10000) |

Aturan validasi dan perilaku:

- `MAIL_QUEUE_ENABLED` diparse dengan aturan boolean yang sama seperti konfigurasi reminder; nilai tidak valid menggagalkan startup.
- Jika `MAIL_QUEUE_ENABLED=true`, `REDIS_QUEUE_URL` wajib ada dan valid; protocol harus `redis:` atau `rediss:`, host tidak kosong. Nilai tidak valid menggagalkan startup.
- Jika `MAIL_QUEUE_ENABLED=false`:
  - `MailModule` tidak membuat koneksi Redis;
  - `MailService` tidak mengantrekan email dan hanya mencatat log debug;
  - worker tidak memproses job;
  - dipakai untuk test/e2e atau lokal tanpa Redis; bukan mode production normal.
- Koneksi Redis dibuat lazy/background; Redis yang sedang mati tidak menggagalkan startup API, tetapi enqueue gagal cepat.
- `MAIL_QUEUE_CONCURRENCY` hanya dibaca worker.
- `REDIS_QUEUE_URL` tidak boleh dicatat ke log karena dapat memuat kredensial.

## 3. Arsitektur

### 3.1 Komponen

```text
src/infrastructure/mail/
  mail.service.ts                  # render + enqueue
  queue/
    mail-queue.config.ts           # validasi env queue
    mail-queue.constants.ts        # nama queue/job, retention
    mail-queue.service.ts          # producer BullMQ
    mail-job-status.service.ts     # baca/update status notifikasi
    mail-worker.service.ts         # consumer BullMQ
  worker/
    mail-worker.module.ts          # wiring worker standalone
  transport/                       # dipakai worker
    mail-transport.interface.ts
    smtp.transport.ts
    log.transport.ts
src/mail-worker.ts                 # entrypoint `node dist/mail-worker.js`
```

- `MailModule` tetap global dan diimpor `AppModule`; isinya hanya producer (`MailQueueService`, `MailService`) dan tidak membuka koneksi SMTP.
- `MailWorkerModule` tidak diimpor `AppModule`; dijalankan melalui application context standalone dengan `ConfigModule` dan `DatabaseModule`.
- BullMQ queue bernama `mail`, job bernama `send`.
- Producer dan worker memakai koneksi Redis terpisah. Worker memakai `maxRetriesPerRequest: null`; producer memakai koneksi fail-fast.

### 3.2 Alur Request

1. Modul bisnis menyimpan data dan memanggil `NotificationsService.notify()` atau `AuthService.forgotPassword()`.
2. `MailService` merender email.
3. `MailQueueService.enqueue()` menambahkan job ke BullMQ dengan batas waktu `MAIL_QUEUE_ENQUEUE_TIMEOUT_MS`.
4. Request selesai tanpa menunggu SMTP; pengiriman dilanjutkan worker.

### 3.3 Alur Worker

1. Worker mengambil job dari queue `mail`.
2. Validasi payload; payload tidak valid/tidak didukung menjadi kegagalan permanen tanpa retry.
3. Jika `expiresAt` sudah lewat, job diselesaikan tanpa mengirim.
4. Jika job memiliki `notificationId` dan notifikasi sudah `emailSentAt`, job diselesaikan tanpa mengirim.
5. Kirim email melalui `MAIL_TRANSPORT` (`SmtpTransport` atau `LogTransport`).
6. Sukses → update status notifikasi best-effort → job selesai.
7. Gagal → error dilempar ke BullMQ; BullMQ menjadwalkan retry dengan exponential backoff sampai `attempts` habis; percobaan final dicatat sebagai gagal dan `emailError` diisi best-effort.

## 4. Kontrak Job dan Retry

### 4.1 Data Job

```ts
interface MailJobData {
  version: 1;
  kind: 'notification' | 'password-reset';
  template: MailTemplateName;
  mail: {
    to: string;
    subject: string;
    html: string;
    text: string;
  };
  notificationId?: string;
  expiresAt?: string; // ISO 8601
}
```

- `mail` adalah snapshot email yang sudah dirender di producer; worker tidak merender ulang template.
- `notificationId` diisi untuk email yang berasal dari notifikasi in-app.
- `expiresAt` diisi untuk email reset password: `waktu enqueue + 60 menit`, sesuai masa berlaku token reset.
- Payload tidak menambah data sensitif selain yang memang diperlukan untuk mengirim email (email memuat link/token reset dan PII penerima).

### 4.2 Opsi Job

| Opsi | Nilai |
| --- | --- |
| `attempts` | `MAIL_QUEUE_MAX_ATTEMPTS` |
| `backoff` | `{ type: 'exponential', delay: MAIL_QUEUE_BACKOFF_MS }` |
| `jobId` notifikasi | `notification-{notificationId}` (tanpa karakter `:`) |
| `jobId` reset password | `password-reset-{randomUUID}` |
| `removeOnComplete` | umur 24 jam atau maksimal 1000 job |
| `removeOnFail` | umur 7 hari atau maksimal 5000 job |

- Enqueue email notifikasi yang sama dua kali selama job masih ada akan mengembalikan job dengan `jobId` yang sama; tidak membuat job kedua.
- Custom `jobId` tidak boleh memuat karakter `:`.
- Retry memakai exponential backoff dari BullMQ; tidak ada retry manual tambahan.
- Job reset password yang sudah melewati `expiresAt` tidak dikirim; job diselesaikan dan dicatat di log.

### 4.3 Idempotensi dan Duplikasi

- Pengiriman bersifat **at-least-once**.
- Untuk email notifikasi, sebelum mengirim worker memeriksa `notifications.email_sent_at`. Jika sudah terisi, job diselesaikan tanpa mengirim ulang.
- Jika query status notifikasi gagal, worker tidak mengirim email dan melempar error agar job di-retry.
- Jika email sudah terkirim tetapi update status DB gagal, worker hanya mencatat log dan tetap menyelesaikan job; email tidak di-retry hanya karena update status gagal.
- Crash setelah SMTP menerima email tetapi sebelum job selesai dapat menyebabkan pengiriman ulang; pengecekan status mengurangi risiko ini tetapi tidak menjamin exactly-once.

## 5. Integrasi Modul

### 5.1 `MailService`

- Tetap menyediakan method template existing dan `sendRequest`.
- Tidak lagi memanggil transport dan tidak lagi menelan error enqueue.
- Email kosong/null dilewati tanpa enqueue.
- `sendRequest(email, request, { notificationId? })` merender request lalu enqueue dengan `kind = 'notification'`.
- `sendPasswordReset()` enqueue dengan `kind = 'password-reset'` dan `expiresAt` 60 menit.
- Error dari `MailQueueService` dilempar ke pemanggil; kebijakan gagal ditentukan call site.

### 5.2 `NotificationsService.notify()`

- Notifikasi in-app tetap di-insert secara sinkron dengan `onConflictDoNothing`; hanya recipient yang baru di-insert yang diproses.
- Untuk setiap notifikasi baru yang memiliki email dan `sendEmail`, email di-enqueue dengan `notificationId` baris notifikasi.
- `emailSentAt` tidak diubah saat enqueue; hanya worker yang mengisinya setelah pengiriman sukses.
- Kegagalan enqueue per penerima ditangkap:
  - dicatat ke log;
  - `notifications.email_error` diisi best-effort dengan pesan berawalan `QUEUE_ENQUEUE_FAILED:` (maks. 1000 karakter);
  - tidak menggagalkan notifikasi in-app, pengiriman WhatsApp, atau response request.
- `NotifyResult.failed` tetap hanya menandakan kegagalan insert notifikasi in-app.
- Notifikasi duplikat (konflik `dedupeKey`) tidak di-enqueue ulang.
- WhatsApp tetap dikirim independen dari email; kegagalan email/queue tidak memengaruhi WA dan sebaliknya.

### 5.3 `AuthService.forgotPassword()`

- Token reset tetap dibuat dan disimpan seperti existing.
- Enqueue email reset dilakukan setelah transaksi token selesai.
- Kegagalan enqueue ditangkap dan dicatat ke log; response tetap `Jika email terdaftar, tautan reset password sudah dikirim`.
- Masa berlaku token dan template tetap 60 menit.

### 5.4 Scheduler dan Outbox

- `NotificationOutboxDispatcher` tetap membuat notifikasi in-app dan memanggil `notify`, lalu menandai `notification_outbox.processed_at`.
- `ScheduledJobsService` tidak lagi membungkus langkah dispatch dengan transaksi DB:
  - `runAll()`: job expiry dan pembuatan pengingat tetap dalam transaksi masing-masing; dispatch pengingat dijalankan di luar transaksi;
  - `runSessionReminders()`: transaksi hanya untuk `createReminders`; setelah commit, dispatch dijalankan di luar transaksi;
  - advisory lock scheduler tetap dipegang sampai create + dispatch selesai.
- Tidak ada panggilan SMTP atau Redis di dalam transaksi DB.
- Jika proses berhenti setelah notifikasi dibuat tetapi sebelum outbox ditandai selesai, tick berikutnya mengulang dispatch; dedupe notifikasi existing mencegah notifikasi/email ganda.
- Kegagalan enqueue email dicatat ke `emailError` dan tidak membuat `notify` melempar; outbox tetap ditandai selesai.

### 5.5 Status Notifikasi

| Kolom | Saat enqueue sukses | Saat enqueue gagal | Saat worker sukses | Saat worker gagal final |
| --- | --- | --- | --- | --- |
| `email_sent_at` | tetap null | tetap null | diisi waktu kirim | tetap null |
| `email_error` | tetap null | diisi error enqueue | dikosongkan | diisi error terakhir (maks. 1000 karakter) |

- Update status dari worker dilakukan best-effort di luar transaksi panjang.
- Untuk email reset password tidak ada baris notifikasi; status hanya ada pada job/log.

## 6. Redis, Keamanan, dan Operasional

### 6.1 Topologi Redis

**Rekomendasi:** dua instance Redis.

1. **Redis cache** (nanti): boleh memakai eviction LRU dan tidak wajib persistence.
2. **Redis queue**: hanya untuk BullMQ, `maxmemory-policy noeviction`, AOF/persistence aktif.

**Mode satu instance Redis** diizinkan bila dibutuhkan:

- Queue memakai logical DB 0, cache nanti memakai logical DB lain (mis. DB 1).
- `maxmemory-policy` wajib `noeviction` untuk seluruh instance; cache tidak boleh mengandalkan eviction LRU dan semua key cache wajib TTL serta ukuran terbatas.
- AOF/persistence aktif untuk seluruh instance.
- Tidak ada perbedaan kode; hanya konfigurasi URL dan Redis.

Konsekuensi:

- Jika memori penuh dengan `noeviction`, penulisan Redis gagal; enqueue email gagal cepat dan request tetap sukses.
- Jika Redis queue tidak persisten, job yang belum diproses hilang saat Redis restart.
- Key BullMQ tidak boleh berada di instance dengan `allkeys-lru`/`volatile-lru` yang dapat membuangnya.

### 6.2 Koneksi dan Fail-Fast

- Producer:
  - `enableOfflineQueue: false`, timeout koneksi pendek, retry per request kecil;
  - error listener terpasang pada koneksi/queue;
  - `Queue.add` dibungkus timeout `MAIL_QUEUE_ENQUEUE_TIMEOUT_MS`;
  - tidak pernah menunggu koneksi Redis di request path.
- Worker:
  - koneksi terpisah dari producer/cache;
  - `maxRetriesPerRequest: null`;
  - graceful shutdown menutup worker dan koneksi; job aktif ditunggu, job belum selesai diambil ulang setelah stalled recovery.
- Worker memakai `lockDuration` yang lebih panjang dari total timeout SMTP (60 detik) dan `maxStalledCount` terbatas.

### 6.3 Keamanan

- Redis queue harus di jaringan privat, memakai password/ACL dan TLS (`rediss://`) bila tersedia.
- Job berisi alamat email, isi email, dan link reset password; jangan log payload atau token.
- Log hanya memuat job id, jenis/template, penerima yang disamarkan, percobaan, dan pesan error yang sudah dipotong.
- Retensi job selesai/gagal dibatasi agar data sensitif tidak tersimpan lama di Redis.

### 6.4 Monitoring

- Log worker mencatat job selesai, retry, kegagalan final, job kedaluwarsa, dan skip karena sudah terkirim.
- Operasional memantau panjang queue, jumlah job failed, koneksi Redis, dan error enqueue di log.
- Tidak ada UI monitoring queue di SPEC ini.

## 7. Pengujian

- Konfigurasi: default, boolean invalid, URL invalid, URL hilang saat queue aktif, mode nonaktif.
- Producer: payload job, opsi retry/backoff/retention, `jobId` deterministik, timeout/reject, mode nonaktif.
- `MailService`: semua template tetap dirender dengan link benar, email kosong dilewati, error enqueue dilempar, transport tidak dipanggil.
- Worker: sukses + update status, retry saat SMTP gagal, skip jika sudah terkirim, skip jika kedaluwarsa, payload invalid tanpa retry, update status gagal setelah sukses tidak melempar, failed final mengisi `emailError`.
- Notifikasi: tidak ada `emailSentAt` saat enqueue, enqueue gagal tidak menggagalkan notifikasi/WA/response, duplikat tidak enqueue ulang.
- Auth: `forgot-password` tetap sukses saat enqueue gagal.
- Scheduler: dispatch di luar transaksi, lock tetap dipegang, create + dispatch berurutan, tidak ada panggilan SMTP.
- E2E/bootstrap: `MAIL_QUEUE_ENABLED=false` sehingga test tidak membutuhkan Redis.
- Verifikasi manual dengan Redis dan worker untuk retry, Redis mati, worker restart, dan email reset password.

## 8. Kriteria Selesai

- Semua aturan §1–§6 terimplementasi dan teruji.
- Request API tidak memanggil SMTP dan tidak menggantung saat Redis queue bermasalah.
- Worker standalone mengirim email, melakukan retry/backoff, menghormati expiry, memperbarui status notifikasi, dan shutdown aman.
- Tidak ada migration atau perubahan skema DB.
- Test baru dan existing lulus; lint dan build lulus.
- Setelah implementasi dan teruji: status SPEC 15 menjadi `Implemented`, referensi di SPEC 10/11/14 diperbarui, gate `docs/spec/README.md` diperbarui, dan env baru ditambahkan ke tabel Environment README.
