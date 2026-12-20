# 11 — Otomasi Terjadwal (Worker/Cron)

**Status:** Implemented
**Fase:** 7
**Rujukan PRD:** Bagian 11

> **Revisi SPEC 15 (Implemented):** langkah dispatch notifikasi dijalankan di luar transaksi DB dan email dikirim melalui antrean BullMQ, bukan langsung di dalam tick scheduler.

## 1. Ruang Lingkup

1. **Scheduler in-process** di server NestJS yang menjalankan job otomatis secara berkala tanpa proses terpisah dan tanpa endpoint HTTP pemicu.
2. **Kedaluwarsa otomatis permohonan** (`lesson_requests`): permohonan pending yang melewati aturan kedaluwarsa diubah menjadi `EXPIRED` oleh sistem, bukan hanya saat endpoint dibaca.
3. **Deteksi pengingat permohonan**: permohonan pending yang belum direspons dalam 24 jam sejak pengajuan/counter-offer terakhir dicatat sebagai kandidat pengingat untuk responder aktif.
4. **Deteksi pengingat invoice**: invoice `ISSUED` yang belum dibayar dicatat sebagai kandidat pengingat H-3, H-1, dan lewat tenggat.
5. **Outbox pengingat** (`notification_outbox`): tabel append-only berisi pengingat yang siap dikirim. Phase ini hanya mencatat pengingat; pengiriman email dan notifikasi in-app dikerjakan pada Phase 8 (SPEC 12).

Di luar ruang lingkup phase ini:

- Pengiriman email, template email pengingat, dan notifikasi in-app.
- Endpoint HTTP untuk daftar/trigger pengingat.
- Perubahan aturan billing, permohonan, atau activity log selain yang disebut di dokumen ini.
- Pengingat rekap honor tutor (`tutor_payouts` belum memiliki jatuh tempo).
- Pengulangan pengingat harian; setiap tahap pengingat hanya dibuat satu kali.

## 2. Konfigurasi

| Variabel | Wajib | Default | Keterangan |
| --- | --- | --- | --- |
| `REMINDERS_ENABLED` | Tidak | `true` | `false` menonaktifkan seluruh job otomatis; scheduler tetap terdaftar tetapi tidak menjalankan job |
| `REMINDERS_CRON` | Tidak | `0 * * * *` | Ekspresi cron 6 field untuk menjalankan seluruh job; default setiap jam pada menit 0 |
| `REMINDERS_START_DATE` | Tidak | tanggal UTC saat proses aplikasi mulai | Batas bawah `invoices.due_date` yang boleh diproses agar invoice lama tidak dibanjiri pengingat saat pertama kali diaktifkan; format `YYYY-MM-DD` |
| `REMINDER_REQUEST_HOURS` | Tidak | `24` | Ambang waktu tanpa respons sebelum pengingat permohonan dibuat |

Aturan konfigurasi:

- Semua perhitungan tanggal dan waktu memakai **UTC**, konsisten dengan `todayUtcDateOnly()`, `due_date`, dan expiry permohonan.
- Nilai `REMINDER_REQUEST_HOURS` harus bilangan positif.
- `REMINDERS_START_DATE` divalidasi format `YYYY-MM-DD` saat startup/config dibaca; nilai tidak valid menggagalkan startup.
- Perubahan `REMINDERS_START_DATE` tidak memicu pengiriman mundur untuk invoice dengan `due_date` lebih lama.

## 3. Arsitektur Scheduler

### 3.1 Modul dan File

```text
src/modules/scheduled-jobs/
  scheduled-jobs.module.ts
  scheduled-jobs.scheduler.ts        # @Cron memanggil service
  scheduled-jobs.service.ts          # orkestrasi lock, expiry, pembuatan outbox
  lesson-request-reminders.service.ts
  invoice-reminders.service.ts
```

- `ScheduledJobsModule` didaftarkan di `AppModule`.
- Dependency baru: `@nestjs/schedule` (`ScheduleModule.forRoot()`).
- Tidak ada controller, tidak ada endpoint publik/admin, dan tidak ada queue eksternal (Redis/BullMQ).
- Logika expiry permohonan memakai layanan yang sama dengan lazy expiry di modul `lesson-requests` (`LessonRequestsService.expireStalePending` atau ekstraksi ke service bersama yang diekspor modul tersebut).

### 3.2 Eksekusi Job

Setiap tick cron menjalankan urutan:

1. Cek `REMINDERS_ENABLED`; jika `false`, selesai tanpa melakukan apa pun.
2. Ambil advisory lock sesi `pg_try_advisory_lock(hashtext('scheduled-jobs'))` pada satu koneksi khusus dari `PG_POOL`. Jika lock tidak didapat (instance lain sedang menjalankan), catat log dan lewati tick.
3. Jalankan job secara berurutan:
   - kedaluwarsa otomatis permohonan;
   - deteksi pengingat permohonan;
   - deteksi pengingat invoice.
4. Lepas advisory lock dan kembalikan koneksi ke pool di blok `finally`.

Aturan eksekusi:

- Setiap job dibungkus penanganan error sendiri; kegagalan satu job dicatat ke log dan tidak menghentikan job berikutnya.
- Lock dipegang selama seluruh tick karena tidak ada proses eksternal yang ditunggu (pengiriman notifikasi belum ada di phase ini).
- Setiap job bersifat **idempoten**: tick berulang atau dua instance yang sempat berjalan bersamaan tidak boleh menggandakan data.
- Tick yang berjalan lebih lama dari interval cron dilewati oleh mekanisme guard lock yang sama; tidak ada eksekusi paralel dalam satu instance.
- Log operasional mencatat: mulai/selesai tick, durasi, status lock dilewati, jumlah permohonan kedaluwarsa, jumlah baris outbox baru per tipe, dan error. Log tidak memuat payload sensitif.

## 4. Data Model

### 4.1 Enum (`schema/enums.ts`)

Tambah `notification_type`:

- `LESSON_REQUEST_REMINDER`
- `INVOICE_DUE_SOON`
- `INVOICE_OVERDUE`

Export tipe TypeScript mengikuti pola existing.

### 4.2 Tabel `notification_outbox`

Tabel event pengingat yang siap dikirim. Baris bersifat append-only untuk phase ini; status pengiriman ditambahkan di SPEC 12.

| Kolom | Tipe | Aturan |
| --- | --- | --- |
| `id` | uuid | PK, default random |
| `recipient_id` | uuid | Not null, FK `users.id`, restrict; user penerima harus `ACTIVE` saat baris dibuat |
| `type` | `notification_type` | Not null |
| `stage` | varchar(30) | Nullable; untuk invoice: `DUE_SOON_3`, `DUE_SOON_1`, atau `OVERDUE`; null untuk pengingat permohonan |
| `entity_type` | varchar(40) | Not null; `LESSON_REQUEST` atau `INVOICE` |
| `entity_id` | uuid | Not null; id permohonan atau invoice |
| `dedupe_key` | varchar(200) | Not null, unique; kunci idempotensi pembuatan baris |
| `payload` | jsonb | Not null, default `{}`; data tampilan untuk pengiriman phase 8 |
| `created_at` | timestamptz | Not null, default now |

Index:

- `notification_outbox_recipient_id_idx(recipient_id)`
- `notification_outbox_type_idx(type)`
- `notification_outbox_entity_idx(entity_type, entity_id)`
- `notification_outbox_created_at_idx(created_at)`
- unique `notification_outbox_dedupe_key_unique(dedupe_key)`

Bentuk `payload` minimum:

```jsonc
// type = LESSON_REQUEST_REMINDER, entity_type = LESSON_REQUEST
{
  "requestType": "SCHEDULE_CHANGE",
  "studentName": "Nama Siswa",
  "tutorName": "Nama Tutor",
  "dayOfWeek": 4,
  "startTime": "17:00",
  "endTime": "18:30",
  "linkPath": "/dashboard/lesson-requests/{requestId}"
}

// type = INVOICE_DUE_SOON atau INVOICE_OVERDUE, entity_type = INVOICE
{
  "invoiceNumber": "INV/202603/0001",
  "period": "2026-03",
  "total": 350000,
  "dueDate": "2026-03-31",
  "sessionCount": 10,
  "parentName": "Nama Wali Murid",
  "linkPath": "/dashboard/invoices/{invoiceId}"
}
```

- `dayOfWeek`, `startTime`, dan `endTime` pada pengingat permohonan mengikuti terms terbaru permohonan (jadwal usulan untuk `SCHEDULE_CHANGE`, atau jadwal efektif slot untuk tipe lain), sama seperti data yang dipakai notifikasi permohonan existing.
- Payload tidak memuat catatan pribadi yang tidak diperlukan untuk tampilan pengingat.

### 4.3 Schema Lain

- Tidak ada perubahan pada tabel existing.
- File schema baru: `src/infrastructure/database/schema/notifications.ts`, diekspor dari `schema/index.ts`.
- Migrasi dibuat lewat `bun run db:generate`; tidak ada backfill/seed outbox.

## 5. Aturan Job

### 5.1 Job Kedaluwarsa Otomatis Permohonan

- Memakai aturan yang sama persis dengan SPEC 09 §3.9:
  - `SCHEDULE_CHANGE`, `LEAVE`, `TERMINATION`: pending kedaluwarsa bila `tanggal hari ini (UTC) > effective_from`.
  - `LEAVE_CHANGE`: pending kedaluwarsa bila adjustment cuti asal tidak ditemukan, tidak `ACTIVE`, `effective_to` null, atau `tanggal hari ini (UTC) > effective_to` cuti asal.
- Permohonan pada tanggal `effective_from` (hari-H) belum kedaluwarsa.
- Hanya baris berstatus `PENDING_RESPONSE` atau `PENDING_ADMIN` yang diproses; update bersyarat status agar aman dari aksi bersamaan.
- Perubahan status:
  - `status = 'EXPIRED'`, `resolved_at = now`, `updated_at = now`.
  - Tulis activity log dalam transaksi yang sama: `actor_role = 'SYSTEM'`, `actor_id = null`, `action = 'REQUEST_EXPIRED'`, `entity_type = 'LESSON_REQUEST'`, `entity_id = request.id`, `request_id = request.id`, `student_id`, `schedule_slot_id`, `summary` ringkas, `metadata` berisi `expiredAt`, `effectiveFrom`, `effectiveTo`.
- Tidak membuat baris outbox dan tidak mengirim email.
- Lazy expiry pada endpoint existing tetap dipertahankan sebagai jaring aman.
- Job berjalan dalam transaksi; evaluasi dilakukan setelah lock scheduler didapat sehingga tidak ada tick paralel.

### 5.2 Job Pengingat Permohonan

Kandidat:

- `lesson_requests` berstatus `PENDING_RESPONSE` atau `PENDING_ADMIN`.
- Setelah job kedaluwarsa di §5.1 dijalankan pada tick yang sama, sehingga permohonan yang sudah lewat tanggal efektif tidak diikutkan.
- Proposal terakhir ditentukan dari activity log permohonan:
  - ambil baris `activity_logs` dengan `request_id = request.id` dan `action IN ('REQUEST_CREATED', 'REQUEST_COUNTER_OFFERED')`, urut `created_at desc, id desc`, ambil satu baris terakhir;
  - `proposalAt` = `created_at` baris tersebut;
  - `proposalAnchor` = `id` baris tersebut (fallback: `lesson_requests.updated_at` hanya bila data activity belum ada karena data lama).
- Kandidat memenuhi `now - proposalAt >= REMINDER_REQUEST_HOURS` (default 24 jam). Perbandingan inklusif pada batas tepat 24 jam.
- Counter-offer mengubah activity proposal terakhir sehingga anchor berubah, timer 24 jam dimulai ulang, dan tahap pengingat baru dapat dibuat.

Penerima:

- `PENDING_RESPONSE`:
  - bila `last_proposed_by = requester_id`, penerima adalah pihak lawan (counterparty);
  - bila `last_proposed_by != requester_id`, penerima adalah `requester_id` (pemohon awal yang kini harus merespons counter-offer).
  - Counterparty ditentukan dari relasi slot: `PARENT` = `students.parent_id`, `TUTOR` = `student_assignments.tutor_id`.
- `PENDING_ADMIN` (`TERMINATION`): seluruh user `ADMIN` berstatus `ACTIVE`.
- Penerima duplikat (email/user sama) tidak dibuat ganda; hanya user berstatus `ACTIVE` yang dibuatkan baris outbox. Penerima `SUSPENDED` dilewati.

Dedupe:

- Satu baris per `(requestId, proposalAnchor, recipientId)`:
  - `dedupe_key = 'lesson-request-reminder:{requestId}:{proposalAnchor}:{recipientId}'`.
- "Sekali per tahap" berarti satu pengingat per proposal terakhir/penerima; tidak ada pengingat berulang selama belum ada counter-offer.
- Insert memakai transaksi + `ON CONFLICT (dedupe_key) DO NOTHING`; baris yang sudah ada tidak diubah.

Data baris:

- `recipient_id`, `type = 'LESSON_REQUEST_REMINDER'`, `stage = null`, `entity_type = 'LESSON_REQUEST'`, `entity_id = requestId`, `payload` sesuai §4.2.

### 5.3 Job Pengingat Invoice

Kandidat:

- `invoices` berstatus `ISSUED` (invoice `PAID` tidak pernah diproses).
- `due_date >= REMINDERS_START_DATE`.
- Tanggal acuan `today = todayUtcDateOnly()` (UTC).

Tahap (stage) dan penerima:

| Stage | Syarat tanggal | Penerima |
| --- | --- | --- |
| `DUE_SOON_3` | `today = due_date - 3 hari` | Wali Murid pemilik invoice (`invoices.parent_id`) |
| `DUE_SOON_1` | `today = due_date - 1 hari` | Wali Murid pemilik invoice |
| `OVERDUE` | `today > due_date` | Wali Murid pemilik invoice dan seluruh Admin `ACTIVE` |

- Tahap `DUE_SOON_3` dan `DUE_SOON_1` hanya dibuat pada tanggal persisnya.
- Tahap `OVERDUE` dibuat setelah tanggal jatuh tempo lewat dan tetap dapat menyusul bila server sempat mati pada hari pertama; dedupe memastikan hanya satu baris per penerima.
- Penerima harus user `ACTIVE`; akun `SUSPENDED` dilewati.
- Satu baris outbox dibuat untuk setiap penerima (Wali Murid dan/atau setiap Admin) agar setiap penerima mendapatkan pengingatnya sendiri.

Dedupe:

- `dedupe_key = 'invoice-reminder:{invoiceId}:{stage}:{recipientId}'`.
- Insert memakai transaksi + `ON CONFLICT (dedupe_key) DO NOTHING`.

Data baris:

- `entity_type = 'INVOICE'`, `entity_id = invoiceId`, `type = 'INVOICE_DUE_SOON'` untuk `DUE_SOON_3`/`DUE_SOON_1`, `type = 'INVOICE_OVERDUE'` untuk `OVERDUE`, `stage` sesuai tabel, `payload` sesuai §4.2.
- `sessionCount` dihitung dari jumlah `invoice_items` invoice tersebut.

### 5.4 Insert Outbox

- Semua insert outbox untuk satu job dilakukan dalam transaksi database.
- Gunakan `ON CONFLICT (dedupe_key) DO NOTHING RETURNING ...` untuk menghitung jumlah baris yang benar-benar baru untuk log.
- Tidak ada pemanggilan email atau notifikasi in-app di job ini.
- Baris outbox tidak diubah/dihapus oleh scheduler; konsumsi dan status pengiriman menjadi tanggung jawab Phase 8.

## 6. Transaksi dan Konkurensi

- Advisory lock scheduler diambil pada level sesi melalui koneksi khusus `PG_POOL`; wajib dilepas di `finally` dan koneksi dikembalikan ke pool.
- Job expiry dan insert outbox masing-masing memakai transaksi Drizzle.
- Dispatch notifikasi (`NotificationOutboxDispatcher.dispatch`) dijalankan di luar transaksi setelah data/outbox commit; advisory lock scheduler tetap dipegang sampai dispatch selesai.
- Update expiry memakai kondisi status pending pada `WHERE` sehingga aman bila ada aksi pengguna bersamaan; bila baris sudah diubah pengguna, tidak ditimpa dan tidak dibuat activity log ganda.
- Unique `dedupe_key` menjadi pengaman terakhir bila dua proses sempat membuat baris yang sama.
- Tidak ada transaksi yang menunggu panggilan network/SMTP.

## 7. Dampak ke Modul Lain

- **Permohonan (`09-permohonan`)**: logika expiry existing dipakai bersama oleh worker; perilaku lazy expiry dan endpoint tidak berubah. Tidak ada email/activity baru selain `REQUEST_EXPIRED` oleh `SYSTEM` yang memang sudah ditetapkan SPEC 09.
- **Billing (`08-billing`)**: hanya membaca `invoices`, `invoice_items`, dan `users`; tidak mengubah invoice, status pembayaran, atau due date.
- **Email (`10-mail`)**: tidak ada perubahan pada phase ini.
- **Notifikasi (Phase 8)**: akan membaca `notification_outbox` dan menambahkan penanda/status pengiriman sesuai SPEC 12.

## 8. Test yang Disyaratkan

### 8.1 Kedaluwarsa Otomatis

- Permohonan `SCHEDULE_CHANGE`/`LEAVE`/`TERMINATION` pending dengan `effective_from` kemarin menjadi `EXPIRED`; `effective_from` hari ini tidak diproses.
- `LEAVE_CHANGE` kedaluwarsa bila cuti asal tidak `ACTIVE` atau `today > effective_to` cuti asal.
- Perubahan status dan activity `REQUEST_EXPIRED` (`actor_role = SYSTEM`, `actor_id = null`) tercatat dalam transaksi yang sama.
- Status yang sudah terminal tidak diubah; menjalankan job dua kali tidak membuat activity ganda.
- Job expiry tidak membuat baris `notification_outbox`.

### 8.2 Pengingat Permohonan

- Permohonan pending yang proposal terakhirnya < 24 jam tidak menghasilkan outbox; tepat/sesudah 24 jam menghasilkan outbox.
- Counter-offer mengubah proposal anchor, mereset timer, dan membuat dedupe key tahap baru; pengingat tahap sebelumnya tidak diulang.
- Penerima `PENDING_RESPONSE` mengikuti `last_proposed_by`: pihak lawan atau pemohon awal setelah counter-offer.
- Penerima `PENDING_ADMIN` adalah semua Admin `ACTIVE`; admin `SUSPENDED` dilewati.
- Penerima duplikat tidak dibuat ganda; user `SUSPENDED` dilewati.
- Menjalankan job dua kali tidak menggandakan baris outbox.
- Permohonan yang sudah `EXPIRED`/`APPROVED`/`REJECTED`/`CANCELLED` tidak menghasilkan outbox.

### 8.3 Pengingat Invoice

- Invoice `ISSUED` menghasilkan `DUE_SOON_3` pada `due_date - 3`, `DUE_SOON_1` pada `due_date - 1`, dan `OVERDUE` setelah `due_date` lewat.
- Invoice `PAID` tidak diproses.
- `OVERDUE` menghasilkan baris untuk Wali Murid dan setiap Admin `ACTIVE`; `DUE_SOON_*` hanya untuk Wali Murid.
- Invoice dengan `due_date < REMINDERS_START_DATE` tidak diproses.
- Dedupe key per invoice+stage+penerima mencegah pengingat ganda pada tick berulang.
- `sessionCount` pada payload sesuai jumlah item invoice.

### 8.4 Scheduler

- `REMINDERS_ENABLED=false` tidak menjalankan job.
- Bila advisory lock tidak didapat, tick dilewati tanpa menyentuh data.
- Kegagalan satu job tidak mencegah job lain pada tick yang sama berjalan.
- Lock selalu dilepas setelah tick selesai atau gagal.
- Semua tanggal diuji pada batas UTC (sebelum, tepat, sesudah ambang).
