# 10 — Infrastruktur Email & Template

**Status:** Implemented
**Fase:** Lintas fase

> **Revisi SPEC 15 (Implemented):** pengiriman langsung pada dokumen ini telah diganti antrean BullMQ. `MailService` hanya merender dan memasukkan job; pengiriman, retry, dan status error menjadi tanggung jawab worker, dan konfigurasi `MAIL_QUEUE_*`/`REDIS_QUEUE_URL` diatur di SPEC 15.

## 1. Ruang Lingkup

- Pengiriman email transaksional melalui SMTP.
- Provider yang dipakai: Resend lewat SMTP relay (`smtp.resend.com`).
- Pengiriman melalui antrean BullMQ (Redis) dan worker proses terpisah (`node dist/mail-worker.js`); request path hanya merender dan memasukkan job.
- Pengiriman oleh worker memakai retry exponential backoff; status memakai `notifications.email_sent_at`/`email_error`.
- Kegagalan enqueue dicatat ke log/`email_error` dan tidak menggagalkan aksi utama maupun response API.
- Penerima tanpa alamat email dilewati.

## 2. Konfigurasi

| Variabel | Wajib | Default | Keterangan |
| --- | --- | --- | --- |
| `MAIL_DRIVER` | Tidak | `log` | `smtp` atau `log` |
| `SMTP_HOST` | Ya jika `smtp` | — | `smtp.resend.com` untuk Resend |
| `SMTP_PORT` | Tidak | `587` | Umumnya `465` untuk Resend |
| `SMTP_SECURE` | Tidak | `true` jika port `465` | TLS langsung vs STARTTLS |
| `SMTP_USER` | Tidak | — | `resend` untuk Resend |
| `SMTP_PASSWORD` | Tidak | — | API key Resend |
| `MAIL_FROM_NAME` | Tidak | `Pintara` | Nama pengirim |
| `MAIL_FROM_EMAIL` | Ya jika `smtp` | — | Alamat pengirim pada domain terverifikasi Resend |
| `MAIL_REPLY_TO` | Tidak | — | Reply-to opsional |

Validasi konfigurasi dilakukan saat startup. Transport `log` hanya mencatat penerima yang disamarkan dan subject tanpa isi email/token.

## 3. Struktur

```text
src/infrastructure/mail/
  mail.module.ts
  mail.service.ts
  mail.config.ts
  mail.types.ts
  transport/
    mail-transport.interface.ts
    smtp.transport.ts
    log.transport.ts
  templates/
    index.ts
    render.ts
    base-layout.ts
    password-reset.ts
    lesson-request-notification.ts
    tutor-offer.ts
    invoice-issued.ts
    session-attendance-verification.ts
```

Template ditulis sebagai fungsi TypeScript yang mengembalikan `subject`, `html`, dan `text`. Semua nilai dinamis di-escape; catatan pengguna dirender sebagai teks dengan baris baru, bukan HTML mentah. Link dashboard memakai `FRONTEND_ORIGIN`.

## 4. Template dan Pemicu

| Template | Penerima | Pemicu |
| --- | --- | --- |
| `password-reset` | User yang meminta reset | `POST /auth/forgot-password` |
| `lesson-request-notification` | Pihak lawan; Admin untuk `TERMINATION`; kedua pihak untuk keputusan Admin | Create, counter-offer, cancel, accept, reject, approve, revoke permohonan |
| `tutor-offer` | Tutor | Admin membuat tawaran baru |
| `invoice-issued` | Wali Murid | Billing run menerbitkan invoice |
| `session-attendance-verification` | Wali Murid | Tutor mencatat absensi `PRESENT` dan sesi menunggu verifikasi Wali Murid |

Email permohonan dikirim setelah transaksi sukses. Pihak yang melakukan aksi tidak menerima email untuk aksinya sendiri. Permohonan yang kedaluwarsa secara lazy saat request dibaca tidak mengirim email. Respons tutor terhadap tawaran dan status pembayaran invoice belum mengirim email. Email verifikasi absensi hanya dikirim saat Tutor mencatat absensi `PRESENT`; absensi `ABSENT`/`CANCELLED` dan pencatatan oleh Admin tidak mengirim email. Penerima tanpa alamat email dilewati.

## 5. Pengujian

- Unit test rendering template: escaping, link, format Rupiah/tanggal, versi teks.
- Unit test `MailService`: pemilihan template, prefix link, email kosong dilewati, dan error enqueue dilempar ke call site. Pengiriman SMTP diuji di worker (`mail-worker.service.spec.ts`).
- Unit test notifikasi permohonan: pemilihan penerima dan jadwal usulan.
- Unit test service terkait memastikan pemicu memanggil `MailService` setelah transaksi berhasil.
