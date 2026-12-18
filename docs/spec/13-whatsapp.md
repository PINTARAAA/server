# 13 — Notifikasi WhatsApp (WAHA)

**Status:** Implemented
**Fase:** 9
**Rujukan PRD:** Bagian 3, 11.5, 13, 15

## 1. Ruang Lingkup

- Mengirim notifikasi WhatsApp transaksional melalui gateway self-hosted **WAHA** (`POST /api/sendText`).
- WhatsApp adalah **kanal tambahan**; notifikasi in-app dan email yang sudah ada tetap berjalan tanpa perubahan perilaku.
- Event yang dikirimi WhatsApp:

| Tipe notifikasi | Penerima | Pemicu |
| --- | --- | --- |
| `INVOICE_ISSUED` | Wali Murid | Billing run menerbitkan invoice |
| `INVOICE_DUE_SOON` | Wali Murid | Outbox pengingat invoice H-3/H-1 (baris penerima Admin dilewati) |
| `INVOICE_OVERDUE` | Wali Murid | Outbox pengingat invoice lewat jatuh tempo (baris penerima Admin dilewati) |
| `INVOICE_PAID` | Wali Murid | Pembayaran invoice diterima/dikonfirmasi |
| `SESSION_ATTENDANCE_VERIFICATION` | Wali Murid | Tutor mencatat absensi `PRESENT` yang menunggu verifikasi Wali Murid |
| `SESSION_REMINDER` | Wali Murid + Tutor | Pengingat sesi les 60 menit sebelum mulai (lihat SPEC 14) |

Di luar ruang lingkup:

- Mengirim WhatsApp untuk `TUTOR_OFFER`, seluruh `LESSON_REQUEST_*` (termasuk pengingat permohonan), notifikasi yang menyasar Admin, dan email reset password.
- Menerima/membalas pesan masuk, chatbot, webhook WAHA, media/gambar/dokumen, tombol interaktif, broadcast/marketing.
- Manajemen sesi/QR WAHA, retry otomatis, queue/worker baru, preferensi opt-in/out pengguna, dan perubahan UI dashboard.
- Mengubah kontrak response API notifikasi (`NotificationDto` tidak mengekspos status WhatsApp).

## 2. Konfigurasi

| Variabel | Wajib | Default | Keterangan |
| --- | --- | --- | --- |
| `WHATSAPP_DRIVER` | Tidak | `log` | `log` hanya mencatat metadata; `waha` mengirim ke WAHA |
| `WAHA_BASE_URL` | Ya jika `waha` | — | URL WAHA tanpa trailing slash, mis. `http://localhost:3001` |
| `WAHA_API_KEY` | Tidak | — | Jika diisi, dikirim sebagai header `X-Api-Key` |
| `WAHA_SESSION` | Tidak | `default` | Nama sesi WAHA |
| `WHATSAPP_TIMEOUT_MS` | Tidak | `10000` | Batas waktu request HTTP ke WAHA (milidetik) |

Aturan validasi saat startup:

- `WHATSAPP_DRIVER` hanya menerima `log` atau `waha`; nilai lain menggagalkan startup.
- Jika driver `waha`: `WAHA_BASE_URL` wajib dan harus URL `http://` atau `https://`; trailing slash dibuang.
- `WHATSAPP_TIMEOUT_MS` harus bilangan bulat positif (1–60000); tidak valid menggagalkan startup.
- `WAHA_SESSION` tidak boleh kosong bila diisi; nilai kosong memakai `default`.
- `WAHA_API_KEY` opsional; bila kosong header `X-Api-Key` tidak dikirim.

## 3. Struktur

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
```

- `WhatsAppModule` bersifat `@Global` seperti `MailModule`, didaftarkan di `AppModule`.
- `WHATSAPP_TRANSPORT` dipilih lewat factory dari `loadWhatsAppConfig(configService)`: `LogTransport` atau `WahaTransport`.
- `WhatsAppService` bertanggung jawab merender pesan teks dan memanggil transport.
- `WahaTransport` memanggil `POST {WAHA_BASE_URL}/api/sendText` dengan body:

```json
{
  "session": "default",
  "chatId": "628123456789@c.us",
  "text": "*Judul*\n\nIsi pesan\n\nhttps://app.example/dashboard/..."
}
```

- Header `Content-Type: application/json`; header `X-Api-Key` hanya bila `WAHA_API_KEY` diisi.
- Response 2xx dianggap berhasil. Response non-2xx, error jaringan, atau timeout dilempar sebagai error dengan pesan yang dipotong.
- Tidak ada retry otomatis.

## 4. Normalisasi Nomor dan Format Pesan

### 4.1 Nomor

`normalizePhone(raw)` mengembalikan nomor `62...` atau `null` bila tidak valid:

1. Trim dan buang karakter non-digit kecuali tanda `+` di awal.
2. Ambil digit saja.
3. Jika diawali `0` → ganti menjadi `62` + sisa digit.
4. Jika diawali `8` → tambahkan `62` di depan.
5. Jika diawali `62` → biarkan.
6. Nomor valid jika panjang digit 8–15; selain itu `null`.
7. `chatId` = `${digit}@c.us`.

Nomor yang tidak ada, kosong, atau tidak valid dilewati tanpa error dan tanpa mengisi kolom status WhatsApp.

### 4.2 Pesan

- Pesan memakai teks polos (bukan HTML) dari `title`, `body`, dan `linkPath` notifikasi yang sama dengan in-app:

```text
*{title}*

{body}

{link}
```

- `link` = `FRONTEND_ORIGIN` + `linkPath`, dengan aturan pemilihan origin yang sama seperti email (origin pertama bila `FRONTEND_ORIGIN` berisi daftar dipisah koma). Bila `linkPath` null, baris link dihilangkan.
- Tidak ada template WA terpisah per tipe; judul dan isi mengikuti konten notifikasi existing.
- Log tidak boleh memuat isi pesan, API key, atau nomor lengkap; nomor disamarkan (mis. `62****789`).
- Driver `log` mencatat metadata (nomor disamarkan, panjang pesan) dan dianggap berhasil, sama seperti transport log email.

## 5. Data Model

Tambah kolom pada `notifications`:

| Kolom | Tipe | Aturan |
| --- | --- | --- |
| `whatsapp_sent_at` | `timestamptz` | Nullable; diisi saat pengiriman WA sukses |
| `whatsapp_error` | `text` | Nullable; pesan error terakhir, dipotong maksimal 1000 karakter |

- Tidak ada tabel, enum, atau index baru pada SPEC ini.
- Tidak ada backfill; baris lama bernilai null (tidak dikirim/dilewati).
- Migrasi dibuat lewat `bun run db:generate`, bukan edit manual SQL.

## 6. Alur Pengiriman

`NotificationsService.notify()` menerima tambahan:

- `NotificationRecipient.phone?: string | null`.
- `NotifyInput.sendWhatsApp?: boolean` (default false).

Setelah baris notifikasi baru berhasil di-insert (dedupe existing tetap berlaku):

1. Untuk setiap penerima yang barisnya baru dibuat, pengiriman email dan WhatsApp bersifat **independen**.
2. WhatsApp hanya dikirim bila `sendWhatsApp === true`, penerima memiliki nomor yang dapat dinormalisasi, dan bukan penerima Admin (call site/dispatcher tidak mengaktifkan WA untuk Admin).
3. Sukses → update `whatsapp_sent_at = now`, `whatsapp_error = null`.
4. Gagal → catat log, update `whatsapp_error = pesan.slice(0, 1000)`; `whatsapp_sent_at` tetap null.
5. Kegagalan WhatsApp tidak menggagalkan pembuatan notifikasi, tidak menggagalkan email, dan tidak mengubah response API.
6. Penerima tanpa nomor/tanpa `sendWhatsApp` tidak dianggap gagal (kedua kolom tetap null).

Pemetaan call site:

- `INVOICE_ISSUED` (`billing.service.ts`), `INVOICE_PAID` (`payments.service.ts`): penerima Wali Murid, `sendWhatsApp: true`, sertakan `phone`.
- `SESSION_ATTENDANCE_VERIFICATION` (`lesson-sessions.service.ts`): hanya pada blok Tutor mencatat `PRESENT`, penerima Wali Murid, `sendWhatsApp: true`, sertakan `phone`.
- `INVOICE_DUE_SOON`, `INVOICE_OVERDUE`, `SESSION_REMINDER` (`notification-outbox.dispatcher.ts`): dispatcher join `users.phone` dan `users.role`; aktifkan WA hanya jika `role !== 'ADMIN'`.
- `TUTOR_OFFER`, `LESSON_REQUEST_*`, `LESSON_REQUEST_REMINDER`: tidak dikirimi WhatsApp.

## 7. Pengujian

- Unit test `loadWhatsAppConfig`: default, validasi driver/URL/timeout, normalisasi trailing slash.
- Unit test `normalizePhone`: awalan `0`, `+62`, `62`, `8`, karakter pemisah, nomor tidak valid.
- Unit test `LogTransport`: tidak membocorkan nomor/isi pesan.
- Unit test `WahaTransport` dengan mock `fetch`: body/header benar, 2xx sukses, non-2xx error, timeout/error jaringan.
- Unit test `WhatsAppService`: resolusi link, pengiriman teks.
- Unit test `NotificationsService`: WA sukses/gagal, nomor kosong/tidak valid dilewati, `sendWhatsApp=false`, email dan WA independen, update kolom yang tepat.
- Unit test call site invoice/attendance memastikan `sendWhatsApp` dan `phone` diteruskan; notifikasi yang dikecualikan tidak mengaktifkan WA.
- Unit test `NotificationOutboxDispatcher`: baris Admin dilewati, baris Wali Murid menerima WA untuk invoice/pengingat invoice.

## 8. Kriteria Selesai

- Semua aturan konfigurasi, normalisasi nomor, transport, dan alur pengiriman §1–§6 terimplementasi.
- Cakupan event persis sesuai tabel §1; `TUTOR_OFFER`, `LESSON_REQUEST_*`, dan penerima Admin tidak pernah dikirimi WhatsApp.
- Kegagalan WA tercatat di `whatsapp_error` dan tidak memengaruhi email/in-app maupun response API.
- Test baru dan existing lulus; lint dan build lulus.
- Setelah terimplementasi dan teruji: ubah status SPEC 13 menjadi `Implemented`, perbarui gate di `docs/spec/README.md`, dan tambahkan variabel env baru ke tabel Environment README.
