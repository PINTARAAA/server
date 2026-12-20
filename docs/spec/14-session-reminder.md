# 14 — Pengingat Sesi Les

**Status:** Implemented
**Fase:** 10
**Rujukan PRD:** Bagian 9, 11.5, 15

> **Revisi SPEC 15 (Implemented):** transaksi `runSessionReminders()` hanya mencakup `createReminders`; `NotificationOutboxDispatcher.dispatch()` dijalankan setelah commit di luar transaksi DB, dan email dikirim worker BullMQ.

## 1. Ruang Lingkup

- Menambah tipe notifikasi `SESSION_REMINDER`.
- Pekerjaan terjadwal mengirim pengingat kepada **Wali Murid dan Tutor aktif** sekitar **60 menit sebelum sesi les dimulai**.
- Pengingat dikirim melalui tiga kanal: in-app, email (`session-reminder`), dan WhatsApp (melalui infrastruktur SPEC 13).
- Karena catatan `lesson_sessions` baru dibuat saat absensi dicatat, kejadian les yang akan datang dihitung dari jadwal rutin aktif (`lesson_schedules`/`lesson_schedule_slots`) beserta penyesuaian jadwal aktif.
- Satu pengingat per kejadian les per penerima; idempotent melalui unique `notification_outbox.dedupe_key`.

Di luar ruang lingkup:

- Membuat baris `lesson_sessions` atau mengubah absensi/jadwal/invoice.
- Pengingat untuk tawaran tutor (`TUTOR_OFFER`) dan permohonan jadwal/cuti/berhenti (`LESSON_REQUEST_*`).
- Pengingat berulang (mis. H-1 dan 1 jam sekaligus); lead time hanya satu nilai konfigurasi.
- Retry otomatis pengiriman yang gagal; perilakunya mengikuti notifikasi existing.
- Preferensi pengguna per kanal.

## 2. Konfigurasi

| Variabel | Wajib | Default | Keterangan |
| --- | --- | --- | --- |
| `SESSION_REMINDER_ENABLED` | Tidak | `true` | `false` menonaktifkan job pengingat sesi |
| `SESSION_REMINDER_LEAD_MINUTES` | Tidak | `60` | Jarak sebelum sesi mulai; bilangan bulat 1–1440 |
| `SESSION_REMINDER_CRON` | Tidak | `*/5 * * * *` | Cron 6 field untuk tick pengingat sesi |
| `SESSION_REMINDER_TIMEZONE` | Tidak | `Asia/Jakarta` | Zona waktu jam jadwal les; IANA timezone valid |

Aturan:

- `REMINDERS_ENABLED=false` menonaktifkan seluruh otomasi termasuk pengingat sesi.
- `SESSION_REMINDER_CRON` divalidasi dengan `CronTime` saat startup; tidak valid menggagalkan startup.
- `SESSION_REMINDER_TIMEZONE` divalidasi lewat `Intl.DateTimeFormat`; tidak valid menggagalkan startup.
- `SESSION_REMINDER_LEAD_MINUTES` harus bilangan bulat 1–1440.
- Jam pada `lesson_schedule_slots` dan adjustment adalah waktu lokal pada zona waktu ini. Perbandingan dengan waktu sekarang dilakukan setelah dikonversi ke UTC.
- Dengan lead 60 menit dan cron tiap 5 menit, pengingat terkirim sekitar 55–60 menit sebelum sesi mulai (tick pertama setelah sesi masuk jendela).

## 3. Struktur dan Scheduler

```text
src/modules/scheduled-jobs/
  session-reminders.service.ts
  session-reminder.util.ts
  session-reminders.service.spec.ts
  session-reminder.util.spec.ts
```

- `ScheduledJobsScheduler` mendaftarkan CronJob kedua bernama `session-reminders` dengan `SESSION_REMINDER_CRON`, terpisah dari CronJob `reminders` existing.
- Callback memanggil `ScheduledJobsService.runSessionReminders()`.
- `runSessionReminders()`:
  1. Cek `REMINDERS_ENABLED` dan `SESSION_REMINDER_ENABLED`; jika salah false, selesai tanpa aksi.
  2. Ambil advisory lock scheduler existing (kunci yang sama dengan tick `reminders`) agar tidak berjalan paralel/bersamaan dengan tick lain atau instance lain.
  3. Dalam satu transaksi: jalankan `SessionRemindersService.createReminders(tx, now)`; setelah commit, panggil `NotificationOutboxDispatcher.dispatch(this.db, now)` di luar transaksi sambil tetap memegang advisory lock.
  4. Lepas lock di `finally`; error dicatat dan tidak menghentikan proses lain.
- CronJob dihentikan dan dihapus di `onModuleDestroy`.
- Job memakai logika jadwal efektif existing (`EffectiveScheduleService` / fungsi `resolveEffectiveForDate`) dan `LessonSessionsModule` sebagai dependency.

## 4. Perhitungan Kandidat

Definisi waktu:

- `now` adalah waktu UTC saat tick.
- `leadMinutes = SESSION_REMINDER_LEAD_MINUTES`.
- Jendela pengingat: `startUtc > now && startUtc <= now + leadMinutes`.
- Tanggal lokal yang diperiksa adalah tanggal lokal dari `now` dan tanggal lokal berikutnya (cukup untuk lead maksimal 1440 menit), difilter dengan waktu masing-masing tanggal.

Langkah `createReminders(db, now)`:

1. Ambil `sessionTimezone`; hitung tanggal lokal hari ini dan besok.
2. Ambil seluruh slot jadwal aktif: `lesson_schedules.is_active = true` dan `lesson_schedule_slots.is_active = true`, join penugasan, siswa, Wali Murid, Tutor, dan mapel slot.
3. Untuk setiap tanggal lokal kandidat dan setiap slot:
   - Muat adjustment aktif slot (`status = 'ACTIVE'`) dan resolve jadwal efektif tanggal tersebut dengan `resolveEffectiveForDate`.
   - Jika `blocked` (`LEAVE` atau `TERMINATION`) → lewati.
   - Jika `dayOfWeek` efektif tidak sama dengan hari dari tanggal lokal (Senin=1 … Minggu=7) → lewati.
   - Konversi tanggal lokal + `startTime` efektif ke instant UTC memakai `SESSION_REMINDER_TIMEZONE`. Jika `startUtc <= now` atau `startUtc > now + leadMinutes` → lewati.
   - Jika sudah ada baris `lesson_sessions` untuk `schedule_slot_id` dan `session_date` yang sama → lewati (apa pun statusnya).
4. Penerima: Wali Murid (`students.parent_id`) dan Tutor (`student_assignments.tutor_id`) masing-masing hanya jika akun berstatus `ACTIVE`. Satu baris outbox per penerima.
5. Insert ke `notification_outbox` secara batch dengan `ON CONFLICT DO NOTHING` pada `dedupe_key`:

| Kolom | Nilai |
| --- | --- |
| `recipientId` | ID Wali Murid atau Tutor |
| `type` | `SESSION_REMINDER` |
| `stage` | `null` |
| `entityType` | `SCHEDULE_SLOT` |
| `entityId` | `schedule_slot_id` |
| `dedupeKey` | `session-reminder:{slotId}:{sessionDate}:{startTimeEfektif}:{recipientId}` (maks. 200 karakter) |
| `payload` | lihat di bawah |

Bentuk `payload`:

```jsonc
{
  "scheduleSlotId": "uuid-slot",
  "assignmentId": "uuid-penugasan",
  "studentName": "Nama Siswa",
  "tutorName": "Nama Tutor",
  "dayOfWeek": 3,
  "sessionDate": "2026-03-18",
  "startTime": "16:00",
  "endTime": "17:30",
  "subjectNames": ["Matematika"],
  "linkPath": "/dashboard/schedule/{slotId}"
}
```

- `dayOfWeek`, `startTime`, dan `endTime` memakai hasil jadwal efektif pada tanggal tersebut.
- `sessionDate` adalah tanggal lokal `YYYY-MM-DD` pada zona waktu lembaga.
- Jika tidak ada kandidat, tidak ada baris outbox baru.

## 5. Konten dan Pengiriman

### 5.1 Konten Notifikasi

- `buildSessionReminderContent` di `notification-content.ts`:
  - Judul: `Pengingat sesi les {studentName}`
  - Isi: `{studentName} dijadwalkan les bersama {tutorName} pada {formatSchedule(dayOfWeek, startTime, endTime)} tanggal {formatDateId(sessionDate)}. Mapel: {subjectNames}. Sesi akan segera dimulai.`
  - `linkPath`: `/dashboard/schedule/{slotId}`.
- Tidak menyebut jumlah menit spesifik agar tetap benar untuk konfigurasi lead apa pun.

### 5.2 Dispatcher

- `NotificationOutboxDispatcher` menambah case `SESSION_REMINDER` pada `buildReminder`:
  - Penerima mendapat notifikasi in-app dengan tipe `SESSION_REMINDER`, konten di atas, `entityType = 'SCHEDULE_SLOT'`, `entityId = scheduleSlotId`.
  - Email memakai template baru `session-reminder`.
  - WhatsApp diaktifkan (`sendWhatsApp: true`) dengan `phone` penerima; penerima adalah Wali Murid/Tutor (bukan Admin).
  - `dedupeKey` memakai `outbox.dedupeKey`; baris outbox ditandai `processed_at` setelah `notify` berhasil dibuat, mengikuti perilaku existing.
- Email template `session-reminder`:
  - Data: `recipientName`, `studentName`, `tutorName`, `dayOfWeek`, `sessionDate`, `startTime`, `endTime`, `subjectNames`, `linkPath`.
  - Subject: `Pengingat sesi les {studentName}`.
  - Detail: Siswa, Tutor, Tanggal, Jam, Mapel; CTA link ke jadwal.

### 5.3 Enum dan DTO

- Tambah nilai `SESSION_REMINDER` ke `notificationTypeEnum` di `schema/enums.ts`.
- Tambah nilai yang sama ke daftar enum `NotificationDto.type` di Swagger.
- Tidak ada perubahan kolom `notification_outbox`; kolom status WhatsApp mengikuti SPEC 13.

## 6. Timezone Utility

`session-reminder.util.ts` menyediakan:

- `isValidTimeZone(timeZone)` — validasi IANA.
- `localDateOnly(instant, timeZone)` — `YYYY-MM-DD` lokal.
- `localDateTimeToUtc(dateOnly, time, timeZone)` — instant UTC dari tanggal + jam lokal (`HH:MM`).
- `dayOfWeekFromDateOnly(dateOnly)` — Senin=1 … Minggu=7 (konsisten dengan `lesson_sessions`).

Implementasi konversi memakai `Intl.DateTimeFormat` dan harus diuji untuk tanggal biasa, lewat tengah malam (mis. sesi 00:15 yang diingatkan pukul 23:15 hari sebelumnya), dan pergantian bulan/tahun.

## 7. Pengujian

- `session-reminder.util.spec.ts`: validasi timezone, tanggal lokal, konversi tanggal+jam lokal ke UTC, lintas tengah malam.
- `reminders.config.spec.ts`: default, validasi lead/cron/timezone/enabled.
- `session-reminders.service.spec.ts`:
  - slot aktif normal yang masuk jendela menghasilkan outbox untuk Wali Murid dan Tutor;
  - slot di luar jendela tidak menghasilkan outbox;
  - adjustment `TEMPORARY_CHANGE`/`PERMANENT_CHANGE` menggeser hari/jam dan tetap terdeteksi pada tanggal efektif;
  - `LEAVE`/`TERMINATION`, slot/schedule nonaktif, sesi sudah tercatat, dan penerima nonaktif dilewati;
  - tick berulang tidak menggandakan outbox (dedupe);
  - slot dengan lebih dari satu mapel.
- `notification-outbox.dispatcher.spec.ts`: case `SESSION_REMINDER` membangun konten, memanggil email template `session-reminder`, dan mengaktifkan WhatsApp.
- `mail.service.spec.ts` / template test: rendering `session-reminder`.
- `scheduled-jobs.scheduler.spec.ts`: registrasi dan penghapusan CronJob `session-reminders`.
- `scheduled-jobs.service.spec.ts`: flag disabled, advisory lock, orkestrasi create + dispatch.

## 8. Kriteria Selesai

- Semua aturan §1–§6 terimplementasi: enum, konfigurasi, scheduler kedua, perhitungan kandidat, outbox, dispatcher, email, WhatsApp, dan link dashboard.
- Pengingat terkirim ke Wali Murid dan Tutor aktif sekitar 60 menit sebelum sesi mulai, tanpa menggandakan data saat tick berulang/bersamaan.
- Slot cuti/berhenti/nonaktif dan kejadian yang sudah memiliki catatan sesi tidak diingatkan.
- Test baru dan existing lulus; lint dan build lulus.
- Setelah terimplementasi dan teruji: ubah status SPEC 14 menjadi `Implemented`, perbarui gate di `docs/spec/README.md`, dan tambahkan variabel env baru ke tabel Environment README.
