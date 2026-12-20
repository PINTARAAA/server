# SPEC — Pintara Server

Dokumen ini adalah pintu masuk (**gate**) untuk seluruh spesifikasi teknis backend. Isi produk dan aturan bisnis ada di [`../PRD.md`](../PRD.md); dokumen di folder ini menjelaskan bagaimana aturan tersebut diimplementasikan.

## Gate Modul

Setiap modul punya satu file SPEC dengan status yang jelas. Implementasi sebuah modul hanya boleh dimulai setelah SPEC modul tersebut berstatus **Approved/Planned** dan disetujui; setelah implementasi selesai dan teruji, status diubah menjadi **Implemented**.

| Modul | File | Status | Fase PRD |
| --- | --- | --- | --- |
| Autentikasi & sesi | [`01-auth.md`](./01-auth.md) | Implemented | Fase 1 |
| Pengelolaan akun | [`02-users.md`](./02-users.md) | Implemented | Fase 1 |
| Master data & tarif | [`03-master-data.md`](./03-master-data.md) | Implemented | Fase 5 (prasyarat Fase 2–3) |
| Pendaftaran siswa | [`04-student-registration.md`](./04-student-registration.md) | Implemented (revisi SPEC 12) | Fase 2 |
| Profil tutor | [`05-tutor-profile.md`](./05-tutor-profile.md) | Implemented | Fase 3 |
| Pencocokan & tawaran tutor | [`06-tutor-matching.md`](./06-tutor-matching.md) | Implemented (revisi SPEC 12) | Fase 4 |
| Sesi les, absensi, tagihan & honor | [`07-lesson-sessions.md`](./07-lesson-sessions.md) | Implemented (revisi SPEC 12) | Fase 5 |
| Tagihan bulanan, invoice & honor tutor | [`08-billing.md`](./08-billing.md) | Implemented | Fase 5 |
| Permohonan perubahan jadwal, cuti, berhenti les & activity log | [`09-permohonan.md`](./09-permohonan.md) | Implemented (revisi SPEC 12) | Fase 6 |
| Infrastruktur email & template | [`10-mail.md`](./10-mail.md) | Implemented | Lintas fase |
| Otomasi terjadwal (worker/cron) | [`11-scheduled-jobs.md`](./11-scheduled-jobs.md) | Implemented | Fase 7 |
| Data siswa | [`12-student-data.md`](./12-student-data.md) | Implemented | Fase 2 |
| Notifikasi WhatsApp (WAHA) | [`13-whatsapp.md`](./13-whatsapp.md) | Implemented | Fase 9 |
| Pengingat sesi les | [`14-session-reminder.md`](./14-session-reminder.md) | Implemented | Fase 10 |
| Antrean email (BullMQ) | [`15-mail-queue.md`](./15-mail-queue.md) | Implemented | Lintas fase |

> SPEC 15 berstatus **Implemented** dan merevisi perilaku pengiriman email di SPEC 10, orkestrasi dispatch di SPEC 11, serta urutan transaksi pengingat sesi di SPEC 14. Worker email dijalankan sebagai proses terpisah (`bun run start:worker`).

Arti status:

- **Draft** — masih dibahas, belum menjadi acuan implementasi.
- **Planned** — desain teknis sudah lengkap dan disetujui, belum diimplementasikan.
- **In Progress** — sedang diimplementasikan; perubahan perilaku wajib mengikuti SPEC.
- **Implemented** — sudah ada di kode dan teruji; SPEC menjadi dokumentasi perilaku aktual.

## Konvensi Bersama

### Stack

- Runtime & package manager: Bun.
- Framework: NestJS 12 (ESM, import memakai akhiran `.js`).
- Database: PostgreSQL, query builder/ORM Drizzle (`drizzle-orm`, `drizzle-kit`), driver `pg`.
- Validasi: `class-validator` + `class-transformer`, global `ValidationPipe({ whitelist: true, transform: true })`.
- Dokumentasi API: Swagger + Scalar di `/docs` (aktif jika `ENABLE_API_DOCS=true` atau bukan production).
- Test: Vitest (`bun run test`, `bun run test:e2e`).

### Struktur Kode

```text
src/
  common/                     # guard, decorator, DTO, query helper, interface lintas modul
  infrastructure/
    database/
      schema/                 # definisi tabel Drizzle (satu file per domain)
      migrations/             # hasil drizzle-kit generate
      seed.ts                 # seed admin awal
    mail/                     # transport, layanan email, dan templates/
    docs/                     # setup Swagger/Scalar
  modules/
    <module>/                 # controller, service, module, dto/
```

Aturan:

- Modul baru berada di `src/modules/<nama-modul>` dan didaftarkan di `AppModule`.
- Akses database melalui token `DRIZZLE` yang di-inject ke service.
- Tabel Drizzle didefinisikan di `src/infrastructure/database/schema/<domain>.ts` lalu diekspor dari `schema/index.ts`.
- Perubahan skema dibuat lewat `bun run db:generate`, bukan edit manual SQL migrasi.

### Format API

- Base URL mengikuti `PORT` (default `3000`). Tidak ada prefix global; path diawali nama resource (`/auth`, `/users`, dst.).
- Request dan response berformat JSON; tanggal dikirim sebagai string ISO 8601 UTC.
- ID menggunakan UUID v4 acak (`gen_random_uuid()`).
- Error memakai format bawaan NestJS:

```json
{
  "statusCode": 400,
  "message": "Pesan error atau array pesan validasi",
  "error": "Bad Request"
}
```

- Endpoint list memakai pola paginasi yang sama:

```json
{
  "data": [],
  "total": 0,
  "page": 1,
  "limit": 20,
  "totalPages": 0
}
```

  - `page` minimal 1 (default 1).
  - `limit` 1–100 (default 20).
  - `search` melakukan pencarian teks pada kolom yang didukung endpoint dan meng-escape karakter `%`, `_`, `\`.
  - `sortBy` hanya menerima kolom yang diizinkan endpoint; `sortOrder` bernilai `asc` atau `desc`.
  - Nilai `sortBy` yang tidak diizinkan menghasilkan `400`.

### Autentikasi dan Otorisasi

- Access token dikirim lewat header `Authorization: Bearer <accessToken>`.
- Refresh token disimpan di cookie `refresh_token` (bukan di body response).
- Guard global berurutan: `ThrottlerGuard`, `JwtAuthGuard`, `RolesGuard`.
- Endpoint publik ditandai `@Public()`. Endpoint dengan role tertentu ditandai `@Roles(...)`.
- Semua endpoint selain `@Public()` wajib access token valid, akun `ACTIVE`, sesi aktif, dan `tokenVersion` cocok.
- Throttle global default: 100 request per 60 detik per klien. Endpoint tertentu dapat memakai `@Throttle` lebih ketat.

### Database

- Tabel dan kolom memakai `snake_case`; properti TypeScript memakai `camelCase`.
- Nama tabel: jamak (`users`, `sessions`, dst.).
- Primary key: `uuid` dengan `defaultRandom()`.
- Waktu: `timestamp with time zone`, default `now()`, dengan `created_at` dan `updated_at` pada tabel yang dapat diubah.
- Foreign key ke data master/transaksi memakai `onDelete: 'restrict'` atau `'cascade'` sesuai aturan modul.
- Data master yang sudah direferensi tidak dihapus permanen; gunakan `is_active`.
- Uang disimpan sebagai integer Rupiah (tanpa desimal).
- Enum PostgreSQL memakai `pgEnum` dan didefinisikan di `schema/enums.ts`.

### Environment

| Variabel | Wajib | Default | Keterangan |
| --- | --- | --- | --- |
| `NODE_ENV` | Tidak | — | `development` atau `production`; `production` membuat cookie refresh `secure` dan docs API nonaktif secara default |
| `PORT` | Tidak | `3000` | Port server |
| `FRONTEND_ORIGIN` | Tidak | `http://localhost:5173` | Basis link email/WA/payment (origin pertama dipakai); boleh dipisah koma |
| `CORS_ORIGINS` | Tidak | `FRONTEND_ORIGIN` | Origin yang diizinkan CORS; boleh dipisah koma. Kosong = fallback ke `FRONTEND_ORIGIN` |
| `ENABLE_API_DOCS` | Tidak | aktif di luar production | `true`/`false` untuk dokumentasi API |
| `DATABASE_URL` | Ya | — | Connection string PostgreSQL |
| `JWT_SECRET` | Ya | — | Secret JWT access token |
| `JWT_ACCESS_TTL_SECONDS` | Tidak | `900` | Masa berlaku access token (detik, > 0) |
| `REFRESH_TTL_DAYS` | Tidak | `14` | Masa berlaku refresh token (hari, > 0) |
| `MAIL_DRIVER` | Tidak | `log` | Enum `log` \| `smtp`; `smtp` untuk pengiriman nyata, `log` hanya mencatat metadata email |
| `SMTP_HOST` | Ya jika `smtp` | — | Host SMTP; untuk Resend: `smtp.resend.com` |
| `SMTP_PORT` | Tidak | `587` | Port SMTP (1–65535); untuk Resend umumnya `465` |
| `SMTP_SECURE` | Tidak | `true` jika port `465` | Boolean `true/1/yes` atau `false/0/no`; `true` untuk TLS langsung, `false` untuk STARTTLS |
| `SMTP_USER` | Tidak | — | Username SMTP; untuk Resend: `resend` |
| `SMTP_PASSWORD` | Tidak | — | Password SMTP; untuk Resend: API key |
| `MAIL_FROM_NAME` | Tidak | `Pintara` | Nama pengirim |
| `MAIL_FROM_EMAIL` | Ya jika `smtp` | — | Alamat pengirim pada domain yang terverifikasi di Resend |
| `MAIL_REPLY_TO` | Tidak | — | Alamat reply-to opsional |
| `MAIL_QUEUE_ENABLED` | Tidak | `true` | Boolean `true/1/yes` atau `false/0/no`; `false` menonaktifkan enqueue dan worker email (untuk test/lokal tanpa Redis) |
| `REDIS_QUEUE_URL` | Ya jika queue aktif | — | URL Redis khusus BullMQ (`redis://` atau `rediss://`) |
| `MAIL_QUEUE_CONCURRENCY` | Tidak | `5` | Jumlah job paralel di worker (1–50) |
| `MAIL_QUEUE_MAX_ATTEMPTS` | Tidak | `5` | Jumlah maksimal percobaan pengiriman per email (1–10) |
| `MAIL_QUEUE_BACKOFF_MS` | Tidak | `30000` | Delay dasar exponential backoff dalam milidetik (1000–3600000) |
| `MAIL_QUEUE_ENQUEUE_TIMEOUT_MS` | Tidak | `1000` | Batas waktu enqueue di request path dalam milidetik (100–10000) |
| `WHATSAPP_DRIVER` | Tidak | `log` | Enum `log` \| `waha`; `log` hanya mencatat metadata, `waha` mengirim ke WAHA |
| `WAHA_BASE_URL` | Ya jika `waha` | — | URL WAHA (http/https) tanpa trailing slash |
| `WAHA_API_KEY` | Tidak | — | Bila diisi, dikirim sebagai header `X-Api-Key` |
| `WAHA_SESSION` | Tidak | `default` | Nama sesi WAHA |
| `WHATSAPP_TIMEOUT_MS` | Tidak | `10000` | Batas waktu request HTTP ke WAHA (1–60000 ms) |
| `STORAGE_DRIVER` | Tidak | `local` | Enum `local` \| `s3`; `s3` wajib `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` |
| `STORAGE_DIR` | Tidak | `./storage` | Direktori penyimpanan untuk driver `local` |
| `S3_ENDPOINT` | Tidak | — | Endpoint S3-compatible; kosongkan untuk AWS default |
| `S3_REGION` | Tidak | `ap-southeast-1` | Region S3 |
| `S3_BUCKET` | Ya jika `s3` | — | Nama bucket S3 |
| `S3_ACCESS_KEY_ID` | Ya jika `s3` | — | Access key ID S3 |
| `S3_SECRET_ACCESS_KEY` | Ya jika `s3` | — | Secret access key S3 |
| `S3_FORCE_PATH_STYLE` | Tidak | `false` | `true`/`false`; hanya nilai `true` yang dianggap aktif |
| `REMINDERS_ENABLED` | Tidak | `true` | Boolean `true/1/yes` atau `false/0/no` (kosong = `true`); `false` menonaktifkan seluruh job otomasi terjadwal |
| `REMINDERS_CRON` | Tidak | `0 * * * *` | Ekspresi cron valid (5/6 field) untuk tick otomasi |
| `REMINDERS_START_DATE` | Tidak | tanggal UTC saat start | Batas bawah `due_date` invoice yang boleh diproses pengingat (`YYYY-MM-DD`) |
| `REMINDER_REQUEST_HOURS` | Tidak | `24` | Ambang jam tanpa respons sebelum pengingat permohonan dibuat (integer > 0) |
| `SESSION_REMINDER_ENABLED` | Tidak | `true` | Boolean `true/1/yes` atau `false/0/no` (kosong = `true`); `false` menonaktifkan job pengingat sesi les |
| `SESSION_REMINDER_LEAD_MINUTES` | Tidak | `60` | Jarak pengingat sebelum sesi mulai (1–1440 menit) |
| `SESSION_REMINDER_CRON` | Tidak | `*/5 * * * *` | Ekspresi cron valid (5/6 field) untuk tick pengingat sesi |
| `SESSION_REMINDER_TIMEZONE` | Tidak | `Asia/Jakarta` | IANA timezone untuk jam jadwal les |
| `ADMIN_NAME` | Seed | `Admin` | Nama admin awal |
| `ADMIN_EMAIL` | Seed* | — | Email admin awal |
| `ADMIN_PHONE` | Seed* | — | Telepon admin awal |
| `ADMIN_PASSWORD` | Seed | — | Password admin awal |
| `SEED_TARIFF_EFFECTIVE_FROM` | Tidak | `2026-01-01` | Tanggal efektif tarif awal seed master data (`YYYY-MM-DD`) |
| `MIDTRANS_SERVER_KEY` | Untuk pembayaran | — | Server key Midtrans; wajib saat membuat/mengecek transaksi pembayaran |
| `MIDTRANS_IS_PRODUCTION` | Tidak | `false` | Boolean `true/1/yes` atau `false/0/no`; `false` = sandbox |
| `MIDTRANS_SNAP_BASE_URL` | Tidak | sandbox: `https://app.sandbox.midtrans.com`; production: `https://app.midtrans.com` | Override base URL Snap |
| `MIDTRANS_API_BASE_URL` | Tidak | sandbox: `https://api.sandbox.midtrans.com`; production: `https://api.midtrans.com` | Override base URL API Midtrans |

\* Seed membutuhkan minimal salah satu dari `ADMIN_EMAIL` atau `ADMIN_PHONE`.

### Perintah Penting

```bash
bun run start:dev       # jalankan server mode watch
bun run start:worker    # jalankan worker antrean email (dist/mail-worker)
bun run start:worker:dev # jalankan worker antrean email mode watch
bun run build           # build produksi
bun run lint            # oxlint type-aware
bun run test            # unit test
bun run test:e2e        # e2e test
bun run db:generate     # generate migrasi dari schema
bun run db:migrate      # jalankan migrasi
bun run db:seed         # buat akun admin awal
```
