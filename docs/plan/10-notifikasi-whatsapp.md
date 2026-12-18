# Plan — Implementasi Notifikasi WhatsApp (WAHA)

**Modul:** `13-whatsapp` (baru), integrasi ke `notifications` dan call site invoice/absensi
**Fase:** 9
**Rujukan:** `../PRD.md` §3, §11.5, §13, §15; `../spec/13-whatsapp.md`, `../spec/10-mail.md`, `../spec/14-session-reminder.md`

## 1. Ringkasan

Plan ini menjelaskan implementasi channel WhatsApp transaksional melalui WAHA (SPEC 13):

- modul infrastruktur `src/infrastructure/whatsapp` dengan driver `log` dan `waha`;
- pengiriman `POST /api/sendText` ke WAHA dengan normalisasi nomor ke `62...@c.us`;
- pengiriman WA dari `NotificationsService` secara independen dari email/in-app;
- kolom status `whatsapp_sent_at` dan `whatsapp_error` pada tabel `notifications`;
- aktivasi WA hanya untuk event invoice, verifikasi absensi (ke Wali Murid), dan pengingat sesi les (dikirim oleh SPEC 14);
- event `TUTOR_OFFER`, `LESSON_REQUEST_*`, dan seluruh penerima Admin tidak dikirimi WhatsApp.

Implementasi hanya dimulai setelah SPEC 13 disetujui dan berstatus `Planned`/`In Progress`.

## 2. Ruang Lingkup

### Termasuk

- Modul global `WhatsAppModule` dengan konfigurasi startup tervalidasi.
- Transport abstrak `WhatsAppTransport`, `LogTransport`, dan `WahaTransport` (fetch + timeout).
- Utilitas normalisasi nomor dan render pesan teks.
- Kolom baru pada `notifications` + migrasi Drizzle.
- Dukungan `phone` dan `sendWhatsApp` pada `NotificationsService`.
- Aktivasi WA di call site: `billing.service.ts`, `payments.service.ts`, `lesson-sessions.service.ts`, `notification-outbox.dispatcher.ts`, dan integrasi `SESSION_REMINDER` (bersama Plan 11).
- Update `.env.example`, dokumen SPEC/README, dan unit test.
- Verifikasi manual menggunakan WAHA lokal.

### Tidak termasuk

- Template/approval WhatsApp Business API resmi, balasan masuk/chatbot, webhook WAHA, media, broadcast.
- Retry otomatis, queue baru, preferensi opt-in/out pengguna, perubahan UI dashboard.
- Perubahan DTO response API notifikasi.
- Pengiriman WA untuk `TUTOR_OFFER`, `LESSON_REQUEST_*`, atau notifikasi Admin.
- Implementasi job pengingat sesi (dibahas di Plan 11; Plan ini menyiapkan kanal dan kontrak `notify`).

## 3. Keputusan Desain Kunci

| Keputusan | Implementasi |
| --- | --- |
| Provider | WAHA self-hosted HTTP API `POST /api/sendText`; tanpa SDK tambahan, memakai `fetch` bawaan runtime |
| Driver | `WHATSAPP_DRIVER=log` default (aman untuk test/lokal); `waha` untuk pengiriman nyata |
| Modul | `WhatsAppModule` `@Global` mengikuti pola `MailModule`; didaftarkan di `AppModule` |
| Kontrak pengiriman | `NotifyInput.sendWhatsApp?: boolean`; isi WA memakai `title`/`body`/`linkPath` notifikasi yang sama |
| Independensi kanal | Email dan WA dikirim terpisah; gagal salah satu tidak menggagalkan yang lain maupun aksi utama |
| Penerima | Hanya PARENT/TUTOR; Admin dilewati di dispatcher; call site non-admin tidak mengaktifkan WA untuk Admin |
| Nomor | Normalisasi saat kirim (`0...`→`62...`, `8...`→`62...`); nomor kosong/tidak valid dilewati tanpa error |
| Idempotensi | Memakai unique `notifications.dedupe_key` existing; WA hanya dikirim untuk baris yang baru di-insert |
| Tanpa retry | Kegagalan dicatat di log dan `whatsapp_error`; tidak ada antrean/retry di fase ini |
| Kontrak API | `NotificationDto` tidak berubah; kolom status WA internal saja |
| Pesan | Teks polos `*{title}*\n\n{body}\n\n{link}`; tanpa template WA terpisah |

## 4. Perubahan Database

### 4.1 `schema/notifications.ts`

Tambah kolom pada `notifications`:

- `whatsappSentAt` → `whatsapp_sent_at` `timestamp with time zone`, nullable.
- `whatsappError` → `whatsapp_error` `text`, nullable.

Tidak ada tabel, enum, index, atau foreign key baru pada plan ini.

### 4.2 Migrasi

- Jalankan `bun run db:generate` untuk membuat migrasi berikutnya (setelah `0021_payment_gateway`).
- Review SQL: hanya `ALTER TABLE notifications ADD COLUMN ...` nullable.
- Jalankan `bun run db:migrate`.
- Tidak ada backfill; baris existing tetap null.

## 5. Konfigurasi

Tambahkan ke `.env.example`:

```dotenv
WHATSAPP_DRIVER=log
WAHA_BASE_URL=http://localhost:3001
WAHA_API_KEY=
WAHA_SESSION=default
WHATSAPP_TIMEOUT_MS=10000
```

Implementasi `whatsapp.config.ts` mengikuti pola `mail.config.ts`:

| Variabel | Default | Validasi |
| --- | --- | --- |
| `WHATSAPP_DRIVER` | `log` | Hanya `log`/`waha` (case-insensitive); lainnya gagal startup |
| `WAHA_BASE_URL` | — | Wajib jika `waha`; harus URL `http`/`https`; trailing slash dibuang |
| `WAHA_API_KEY` | `null` | Opsional; trim; kosong → tidak mengirim header |
| `WAHA_SESSION` | `default` | Trim; kosong → `default` |
| `WHATSAPP_TIMEOUT_MS` | `10000` | Bilangan bulat 1–60000; tidak valid gagal startup |

- Update tabel Environment di `docs/spec/README.md` setelah SPEC 13 berstatus `Implemented`.
- Jangan commit `WAHA_API_KEY` atau kredensial nyata.

## 6. Struktur Modul & File Map

```text
src/infrastructure/whatsapp/
  whatsapp.module.ts
  whatsapp.config.ts
  whatsapp.service.ts
  whatsapp.types.ts
  phone.ts
  transport/
    whatsapp-transport.interface.ts
    log.transport.ts
    waha.transport.ts

src/infrastructure/database/schema/
  notifications.ts                 # + whatsappSentAt, whatsappError
  migrations/<generated>.sql       # hasil db:generate

src/infrastructure/database/migrations/meta/  # snapshot hasil generate

src/modules/notifications/services/
  notifications.service.ts         # + phone, sendWhatsApp, pengiriman WA
  notification-outbox.dispatcher.ts # + phone/role pada query, WA untuk invoice/session reminder

src/modules/billing/services/billing.service.ts
  # INVOICE_ISSUED: tambah phone penerima + sendWhatsApp

src/modules/payments/payments.service.ts
  # INVOICE_PAID: tambah parentPhone + sendWhatsApp

src/modules/lesson-sessions/services/lesson-sessions.service.ts
  # SESSION_ATTENDANCE_VERIFICATION: tambah parentPhone + sendWhatsApp

src/app.module.ts                  # import WhatsAppModule
.env.example
docs/spec/README.md                # gate SPEC 13 (dilakukan saat penulisan dokumen) + env setelah implementasi
```

Test yang ditambah/diubah:

```text
src/infrastructure/whatsapp/whatsapp.config.spec.ts
src/infrastructure/whatsapp/phone.spec.ts
src/infrastructure/whatsapp/whatsapp.service.spec.ts
src/infrastructure/whatsapp/transport/log.transport.spec.ts
src/infrastructure/whatsapp/transport/waha.transport.spec.ts
src/modules/notifications/services/notifications.service.spec.ts
src/modules/notifications/services/notification-outbox.dispatcher.spec.ts
```

## 7. Detail Implementasi

### 7.1 Konfigurasi dan Modul

- `loadWhatsAppConfig(configService)` mengembalikan `{ driver, baseUrl, apiKey, session, timeoutMs }`.
- `WhatsAppModule` global:
  - provider `WHATSAPP_TRANSPORT` dengan factory `loadWhatsAppConfig`; `waha` → `new WahaTransport(config)`, selain itu `new LogTransport()`.
  - provider `WhatsAppService` dengan inject transport dan `ConfigService`.
- `AppModule` mengimpor `WhatsAppModule` setelah `MailModule`.

### 7.2 Normalisasi Nomor (`phone.ts`)

- `normalizePhone(raw: string | null | undefined): string | null`:
  - trim, buang spasi/`-`/`.`/`(`/`)`;
  - ambil digit;
  - `0...` → `62` + sisa; `8...` → `62` + digit; `62...` tetap;
  - valid jika 8–15 digit;
  - selain itu `null`.
- `toChatId(phone: string): string` → `${phone}@c.us`.
- `maskPhone(phone: string): string` untuk log (mis. `62****789`).

### 7.3 Transport

- `whatsapp-transport.interface.ts`:

```ts
export const WHATSAPP_TRANSPORT = Symbol('WHATSAPP_TRANSPORT');

export interface OutgoingWhatsApp {
  phone: string;
  text: string;
}

export interface WhatsAppTransport {
  send(message: OutgoingWhatsApp): Promise<void>;
}
```

- `LogTransport`: catat logger metadata (nomor disamarkan, panjang teks); resolve tanpa error.
- `WahaTransport`:
  - `POST ${baseUrl}/api/sendText`;
  - header `Content-Type: application/json`; `X-Api-Key` hanya bila `apiKey` ada;
  - body `{ session, chatId: toChatId(phone), text }`;
  - `signal: AbortSignal.timeout(timeoutMs)`;
  - `response.ok` → sukses; non-2xx → baca body (dipotong) dan throw error berisi status;
  - error jaringan/timeout → throw error; tidak retry.

### 7.4 `WhatsAppService`

- `send(phone: string | null | undefined, message: { title: string; body: string; linkPath?: string | null }): Promise<void>`.
- Bila `normalizePhone` null → skip tanpa memanggil transport (caller menangani skip sebelum memanggil; service tetap defensif).
- Render teks:

```text
*{title}*

{body}

{FRONTEND_ORIGIN}{linkPath}
```

- Resolusi link mengikuti `MailService`: ambil origin pertama dari `FRONTEND_ORIGIN` (default `http://localhost:5173`), gabungkan dengan `linkPath`; bila `linkPath` kosong, hilangkan bagian link.
- Jangan log isi pesan/API key.

### 7.5 `NotificationsService`

- `NotificationRecipient` tambah `phone?: string | null`.
- `NotifyInput` tambah `sendWhatsApp?: boolean`.
- Constructor inject `WhatsAppService`.
- Setelah insert `notifications` berhasil, untuk setiap baris baru per penerima:
  - Email existing dan WA dijalankan independen (boleh `Promise.all` per penerima atau blok terpisah; error masing-masing ditangkap sendiri).
  - WA hanya jika `input.sendWhatsApp === true`, `recipient.phone` valid, dan recipient bukan Admin (tidak diaktifkan oleh caller).
  - Sukses → update `whatsappSentAt: new Date(), whatsappError: null` pada `notifications.id`.
  - Gagal → log error dengan nomor disamarkan; update `whatsappError: message.slice(0, 1000)`; jangan lempar error.
  - Tidak ada perubahan pada `created/failed` return dan `mapRow`.
- `NotificationDto` tidak diubah.

### 7.6 Call Site

- `billing.service.ts` (`INVOICE_ISSUED`):
  - tambahkan `users.phone` ke query/select data penerima Wali Murid;
  - recipients sertakan `phone`;
  - `sendWhatsApp: true`.
- `payments.service.ts` (`notifyInvoicePaid`):
  - tambahkan `parentPhone: users.phone` pada query;
  - recipients sertakan `phone`;
  - `sendWhatsApp: true`.
- `lesson-sessions.service.ts` (`SESSION_ATTENDANCE_VERIFICATION`):
  - tambahkan `parentPhone: parentUsers.phone` pada query slot;
  - recipients sertakan `phone`;
  - `sendWhatsApp: true` hanya di blok existing `user.role === 'TUTOR' && isPresent`.
- `offers.service.ts` (`TUTOR_OFFER`) dan `lesson-request-notifications.service.ts`: **tidak** mengaktifkan `sendWhatsApp`.
- `notification-outbox.dispatcher.ts`:
  - query `users` tambah `phone`, `role`;
  - recipient object sertakan `phone: row.user.phone`;
  - tentukan `sendWhatsApp` untuk `INVOICE_DUE_SOON`, `INVOICE_OVERDUE`, dan `SESSION_REMINDER` (Plan 11) hanya bila `row.user.role !== 'ADMIN'`;
  - `LESSON_REQUEST_REMINDER` tetap `sendWhatsApp` false.

### 7.7 Pengujian

- Unit test konfigurasi: semua kombinasi valid/invalid.
- Unit test normalisasi nomor dan masking.
- Unit test transport: `fetch` di-mock (global `vi.stubGlobal`), verifikasi URL, header, body, timeout, error.
- Unit test `NotificationsService`: gunakan mock WhatsAppService dan DB chain seperti test existing; pastikan WA dan email independen, kolom ter-update benar, error ditelan.
- Unit test call site: pastikan `phone` dan `sendWhatsApp: true` diteruskan pada invoice/attendance; event yang dikecualikan tidak mengaktifkan WA.
- Unit test dispatcher: baris Admin tidak dikirimi WA, baris Wali Murid dikirimi WA untuk invoice reminder.
- Verifikasi manual:
  1. Jalankan WAHA lokal via Docker dan scan QR untuk sesi `default` (di luar repo; jangan commit konfigurasi/sesi).
  2. Set `WHATSAPP_DRIVER=waha`, `WAHA_BASE_URL`, `WAHA_API_KEY`, `WAHA_SESSION`.
  3. Jalankan server dan uji pengiriman lewat unit/integration atau endpoint pemicu invoice/absensi; cek pesan diterima dan kolom `whatsapp_sent_at`/`whatsapp_error`.
  4. Uji juga `WHATSAPP_DRIVER=log` untuk memastikan test/lokal tidak memerlukan WAHA.

## 8. Perintah Verifikasi

```bash
cd server
bun run test
bun run lint
bun run build
bun run db:generate   # bila schema diubah
bun run db:migrate
```

## 9. Kriteria Selesai

- Semua aturan SPEC 13 §1–§6 terimplementasi dan teruji.
- Tidak ada WA untuk `TUTOR_OFFER`, `LESSON_REQUEST_*`, dan penerima Admin.
- Kegagalan WA tidak memengaruhi email/in-app maupun response API; status tercatat di kolom baru.
- Migrasi bersih dan dapat di-rollback secara logis (kolom nullable).
- Test baru dan existing lulus; lint dan build lulus.
- Setelah implementasi: status SPEC 13 di header dan `docs/spec/README.md` menjadi `Implemented`; env baru ditambahkan ke tabel Environment README.

## 10. Risiko & Catatan Implementasi

- **WAHA tidak resmi/Baileys**: risiko nomor diblokir; batasi hanya notifikasi transaksional, jangan broadcast, jangan kirim berulang.
- **Timeout memblokir request**: pengiriman WA terjadi di dalam alur `notify` setelah transaksi; `WHATSAPP_TIMEOUT_MS` membatasi waktu tunggu. Error/timeout tidak boleh melempar ke pemanggil.
- **Nomor tidak konsisten**: data lama bisa berformat `08...`, `+62...`, `62...`, atau berisi spasi/strip; normalisasi wajib diuji dan nomor tidak valid dilewati.
- **Kebocoran data**: jangan log nomor lengkap, isi pesan, atau `WAHA_API_KEY`; simpan pesan error maksimal 1000 karakter.
- **Dedupe**: WA hanya dikirim untuk baris hasil insert baru; jangan mengirim ulang saat `notify` dipanggil dengan dedupe key yang sudah ada.
- **Admin**: jangan hanya mengandalkan `sendWhatsApp` di call site; dispatcher wajib memeriksa `role !== 'ADMIN'` karena outbox berisi baris untuk Admin.
- **Migrasi berurutan**: Plan 11 menambah nilai enum `SESSION_REMINDER`; generate migrasi setelah perubahan schema selesai dan review keduanya.
