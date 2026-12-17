# Plan — Migrasi Pendaftaran & Onboarding Lama ke Onboarding Baru

**Modul:** `04-student-registration`, `06-tutor-matching`, `07-lesson-sessions`
**Fase:** 2–5
**Rujukan:** `../PRD.md` §5, §7, §9, §11; `../spec/04-student-registration.md`, `../spec/06-tutor-matching.md`, `../spec/07-lesson-sessions.md`

## 1. Ringkasan

Sistem pendaftaran dan onboarding lama bertumpu pada **preferensi jadwal** dan **tawaran per pendaftaran**. Sistem baru bertumpu pada **slot jadwal rutin mingguan yang dibuat Wali Murid** dan **plotting tutor per slot**. Penerimaan tawaran slot langsung menjadi jadwal rutin aktif; catatan sesi les tidak dibuat otomatis.

Plan ini menjelaskan:
- masalah pada sistem lama dan implementasi interim;
- target yang harus dicapai;
- perubahan skema, backfill data lama, backend, frontend, dan pemeriksaan;
- urutan eksekusi dan kriteria selesai.

## 2. Permasalahan Sistem Lama

### 2.1 Pendaftaran
- Mapel disimpan di level pendaftaran (`registration_subjects`), terpisah dari slot jadwal. Tidak diketahui mapel apa yang ditempuh pada hari Senin/Rabu/Jumat.
- `registration_schedule_slots` hanya menyimpan hari dan rentang jam; `endTime` diisi manual dan tidak terikat durasi jenjang.
- `sessionsPerWeek` diinput terpisah dari jumlah slot, sehingga bisa tidak sinkron dengan jadwal.
- Tidak ada relasi mapel ↔ slot jadwal; matching dan penjadwalan jadi ambigu.

### 2.2 Pencocokan dan tawaran
- Tawaran terikat pada `registration_id`, bukan slot jadwal. Satu tawaran tidak jelas untuk sesi hari apa.
- Kandidat dihitung untuk seluruh pendaftaran, bukan untuk mapel dan waktu slot tertentu.
- `student_assignments.accepted_offer_id` mengikat satu assignment ke satu tawaran, padahal satu tutor bisa menerima lebih dari satu slot dari siswa yang sama.
- Belum ada dukungan plotting slot yang berbeda ke tutor berbeda secara eksplisit di skema/UI.

### 2.3 Jadwal rutin dan sesi les (implementasi interim)
- Implementasi interim membuat Admin mengisi ulang jadwal (hari/jam/mapel) setelah assignment, padahal jadwal seharusnya berasal dari pendaftaran.
- Implementasi interim membuat `lesson_sessions` secara otomatis untuk rolling window 28 hari. Kontrak baru: tidak ada generate occurrence; record sesi baru dibuat saat absensi (tahap berikutnya).
- Jadwal rutin interim tidak menyimpan `registration_slot_id`, `accepted_offer_id`, dan `end_time`; tidak bisa dilacak ke slot pendaftaran.
- `lesson_sessions` interim menyimpan `schedule_id`, `schedule_slot_id`, dan `occurrence_date` hasil generate; ini tidak lagi sesuai kontrak.

### 2.4 UI onboarding
- UI onboarding lama mencampur plotting tutor per pendaftaran, form pembuatan jadwal manual oleh Admin, dan daftar sesi hasil generate.
- Setelah pendaftaran diverifikasi, Admin tidak melihat slot-slot mingguan sebagai baris kerja yang bisa diplot satu per satu ke tutor.
- Alur terasa terpisah: matching, tawaran, assignment, pembuatan jadwal, dan sesi berada di halaman/langkah berbeda.

## 3. Target yang Harus Dicapai

### 3.1 Kontrak produk baru
1. Wali Murid mengisi slot jadwal rutin mingguan saat pendaftaran:
   ```json
   {
     "scheduleSlots": [
       { "dayOfWeek": 1, "startTime": "16:00", "subjectIds": ["kimia", "fisika"] },
       { "dayOfWeek": 3, "startTime": "16:00", "subjectIds": ["matematika", "biologi"] },
       { "dayOfWeek": 5, "startTime": "16:00", "subjectIds": ["ekonomi"] }
     ]
   }
   ```
2. `endTime` tidak dikirim client; backend menghitung `startTime + sessionDurationMinutes` dari tarif jenjang siswa yang berlaku.
3. `sessionsPerWeek` = jumlah slot; tidak diinput terpisah.
4. Mapel disimpan per slot; tidak ada `registration_subjects` terpisah.
5. Setiap slot `VERIFIED` dapat diplot ke satu tutor aktif dan ditawarkan lewat satu tawaran per slot.
6. Admin boleh memplot slot ke tutor aktif walau tidak cocok mapel/ketersediaan.
7. Tutor menerima/menolak tawaran per slot.
8. Penerimaan tawaran slot:
   - mencari/membuat `student_assignments` per `(registration_id, tutor_id)`;
   - mencari/membuat `lesson_schedules` per assignment;
   - menambah `lesson_schedule_slots` snapshot dari slot pendaftaran (`registration_slot_id`, `accepted_offer_id`, hari, jam mulai, jam selesai, mapel);
   - **tidak** membuat `lesson_sessions`.
9. Penolakan slot tidak mengubah slot lain dan membebaskan slot untuk diplot ke tutor lain.
10. Jadwal rutin tidak memiliki tanggal mulai/selesai dan tidak ada rolling occurrence.
11. Record sesi les baru dibuat saat absensi (tahap berikutnya, belum diimplementasikan pada migrasi ini).

### 3.2 Perubahan yang harus selesai
- Skema DB mengikuti spec 04/06/07 yang baru.
- Data pendaftaran/tawaran/assignment/jadwal lama berhasil dimigrasi atau dikarantina dengan aman.
- Implementasi interim rolling occurrence dibersihkan.
- Backend registrations, matching, lesson-sessions schedule read-only selaras kontrak baru.
- UI pendaftaran Wali Murid, detail pendaftaran, onboarding Admin, dan detail tawaran Tutor selaras kontrak baru.
- Seluruh test/lint/typecheck/build lulus.
- Status spec 04, 06, 07 dapat dinaikkan ke `Implemented` setelah verifikasi.

## 4. Ruang Lingkup dan Non-Ruang Lingkup

### Termasuk
- Migrasi skema pendaftaran, tawaran, assignment, jadwal rutin.
- Backfill data lama yang deterministik; penanganan data ambigu.
- Pembersihan generate occurrence/rolling schedule interim.
- Perubahan backend endpoint registrations, matching, schedule GET.
- Perubahan frontend form pendaftaran, onboarding workspace, offer detail.
- Test unit, e2e, build, lint, typecheck.

### Tidak termasuk (tahap berikutnya)
- Implementasi form absensi dan pembuatan `lesson_sessions` saat absensi.
- Rekam jejak absensi, koreksi, laporan tagihan/honor UI.
- Penghentian/perubahan jadwal rutin aktif setelah tutor menerima.
- Mekanisme pembatalan/penarikan tawaran `PENDING`.
- Modul pembayaran.

## 5. Rencana Migrasi Database

### 5.1 Perubahan skema

#### A. Registrations (`student-registration.ts`)
- `registration_schedule_slots`: tetap ada; `end_time` sekarang dihitung backend.
- Tambah `registration_schedule_slot_subjects(slot_id, subject_id)`.
- Hapus `registration_subjects` setelah backfill selesai.
- `student_registrations.sessions_per_week` tetap ada sebagai derived count dan disinkronkan = jumlah slot.

#### B. Matching (`tutor-matching.ts`)
- `tutor_offers`:
  - tambah `registration_slot_id` FK not null;
  - hapus `registration_id`;
  - partial unique `(registration_slot_id)` untuk `status = 'PENDING'`;
  - partial unique `(registration_slot_id)` untuk `status = 'ACCEPTED'`;
  - index `registration_slot_id`, `tutor_id`.
- `student_assignments`:
  - hapus `accepted_offer_id`;
  - tetap unique `(registration_id, tutor_id)`.

#### C. Lesson schedules & sessions (`lesson-schedules.ts`, `lesson-sessions.ts`)
- `lesson_schedules`: tetap header per `assignment_id` (unique), `is_active`, timestamps.
- `lesson_schedule_slots`:
  - tambah `registration_slot_id` FK not null;
  - tambah `accepted_offer_id` FK unique;
  - tambah `end_time` time not null;
  - tambah `is_active` boolean default true;
  - pertahankan `schedule_id`, `day_of_week`, `start_time`, timestamps;
  - unique `(schedule_id, day_of_week, start_time)`;
  - index `schedule_id`, `registration_slot_id`.
- `lesson_schedule_slot_subjects`: tetap; isinya snapshot dari mapel slot pendaftaran saat accept.
- `lesson_sessions`:
  - hapus `schedule_id` dan `occurrence_date`;
  - pertahankan `schedule_slot_id` (FK nullable ke `lesson_schedule_slots`, set null);
  - tambah partial unique `(schedule_slot_id, session_date)` saat `schedule_slot_id` tidak null;
  - tidak ada lagi `occurrence` rolling.
  - Catatan: untuk tahap migrasi ini tidak membuat record baru; struktur disiapkan untuk tahap absensi berikutnya.

### 5.2 Backfill data lama

Jalankan preflight sebelum migrasi:

1. Hitung pendaftaran per status, jumlah slot per pendaftaran, mapel per pendaftaran.
2. Identifikasi pendaftaran dengan `registration_subjects` tetapi slot kosong.
3. Identifikasi `tutor_offers` lama per pendaftaran (status PENDING/ACCEPTED/REJECTED).
4. Identifikasi pendaftaran yang memiliki lebih dari satu slot dan tawaran lama (ambigu).
5. Identifikasi `lesson_schedule_slots` dan `lesson_sessions` hasil generate interim (`occurrence_date`/`schedule_slot_id` terisi, status `SCHEDULED`).
6. Identifikasi assignment lama yang punya `accepted_offer_id`.

Aturan backfill yang disarankan:

#### Pendaftaran
- Untuk setiap `registration_schedule_slots`:
  - salin semua mapel dari `registration_subjects` pendaftaran itu ke `registration_schedule_slot_subjects` (karena data lama tidak punya mapel per slot).
  - hitung ulang `end_time` dari `start_time + sessionDurationMinutes` tarif jenjang aktif saat migrasi:
    - jika tarif tidak ditemukan atau hasil melewati 24:00, pertahankan `end_time` lama dan catat ke tabel/report review.
  - `sessions_per_week` disinkronkan = jumlah slot.
- Setelah semua slot terisi relasi mapel, drop `registration_subjects`.

#### Tawaran dan assignment
- Data lama tidak menyimpan slot saat tawaran dibuat.
- Aturan deterministik:
  - Jika pendaftaran hanya memiliki **1 slot**: map `registration_id` lama ke `registration_slot_id` slot tersebut.
  - Jika pendaftaran memiliki **>1 slot**: tawaran lama tidak bisa dipetakan secara unik. Pilihan aman:
    - simpan riwayat lama ke tabel arsip/report review;
    - jangan aktifkan sebagai tawaran baru;
    - Admin perlu plot ulang slot ke tutor (atau migrasi khusus data demo/seed dilakukan manual);
    - tawaran yang tidak dapat dipetakan tidak boleh dipaksa masuk ke slot pertama tanpa audit.
- Assignment lama:
  - assignment yang tawaran `ACCEPTED`-nya dapat dipetakan ke satu slot → buat/siapkan `lesson_schedule_slots` dari slot tersebut, dengan `accepted_offer_id` tawaran itu.
  - assignment yang tawarannya ambigu/diarsipkan → pertahankan assignment historis tetapi tanpa jadwal rutin aktif, atau arsipkan sesuai kebijakan; catat di report.
- Jika ada tutor yang sama punya lebih dari satu accepted offer pada pendaftaran yang sama (kasus lama seharusnya tidak ada karena unique lama), gabungkan ke assignment yang sama dan buat `lesson_schedule_slots` untuk tiap accepted offer yang dapat dipetakan.

#### Jadwal rutin & sesi interim
- Slot jadwal rutin interim yang tidak punya `registration_slot_id`/`accepted_offer_id`:
  - coba cocokkan berdasarkan assignment → registration → slot pendaftaran dengan `day_of_week` dan `start_time` yang sama; isi `registration_slot_id`, `accepted_offer_id`, `end_time`, mapel snapshot.
  - yang tidak dapat dicocokkan: nonaktifkan (`is_active = false`) atau arsipkan; jangan biarkan menjadi jadwal aktif tanpa sumber.
- Hapus baris `lesson_sessions` hasil generate otomatis yang belum pernah tercatat (`status = 'SCHEDULED'` dan berasal dari `schedule_slot_id`/`occurrence_date`) karena kontrak baru menyatakan tidak ada pre-generation.
- Sesi manual lama yang sudah memiliki status terminal (`COMPLETED`/`ABSENT`/`CANCELLED`) dipertahankan sebagai data historis; `schedule_slot_id` dapat diisi bila cocok atau dibiarkan `NULL`; `schedule_id`/`occurrence_date` dihapus setelah mapping.
- Pastikan tidak ada `lesson_sessions` baru yang dibuat oleh migrasi.

### 5.3 Urutan migrasi teknis
1. Buat migration baru via `bun run db:generate` setelah update schema Drizzle.
2. Buat script migrasi data (`src/infrastructure/database/migrations-data/...` atau SQL idempotent) untuk:
   - backfill slot subjects & end_time;
   - map offers/assignments yang deterministik;
   - arsipkan data ambigu ke tabel review/arsip bila diperlukan;
   - hapus occurrence `SCHEDULED` hasil generate interim;
   - isi kolom baru `lesson_schedule_slots` / `lesson_sessions`;
   - drop kolom/tabel lama pada fase cleanup setelah validasi.
3. Jalankan preflight → backup → migrate → verifikasi hitungan → cleanup drop kolom/tabel lama.
4. Jalankan smoke test API untuk registrations, kandidat slot, offers, accept, GET schedule.

## 6. Dampak Backend per Modul

### 6.1 `src/modules/registrations`
- Schema: update `student-registration.ts`, hapus `registrationSubjects`, tambah `registrationScheduleSlotSubjects`.
- DTO:
  - `CreateRegistrationDto`: hapus `sessionsPerWeek` dan `subjects`; `scheduleSlots[] = { dayOfWeek, startTime, subjectIds }`.
  - `UpdateRegistrationDto`: sama; `scheduleSlots` replace all.
  - `ScheduleSlotDto`: tanpa `endTime` input; response tambahkan `endTime` dan `subjects`.
- Service:
  - resolve tarif aktif jenjang berdasarkan tanggal berjalan → `sessionDurationMinutes`;
  - validasi subject ada & tersedia untuk jenjang per slot;
  - validasi overlap slot per hari (gunakan `[start, end)`);
  - hitung `endTime`, `sessionsPerWeek = slots.length`;
  - insert/update slot + `registration_schedule_slot_subjects`;
  - loadDetail response: `scheduleSlots[].subjects`, tanpa top-level `subjects`.
- Test `registrations.spec.ts` disesuaikan; update `docs/spec/04` status Implemented setelah lulus.

### 6.2 `src/modules/matching`
- Schema `tutor-matching.ts`:
  - `tutorOffers.registrationSlotId` not null; `registrationId` dihapus;
  - `studentAssignments.acceptedOfferId` dihapus.
- Candidates:
  - endpoint baru: `GET /registrations/:registrationId/schedule-slots/:slotId/candidates`;
  - query kanonik mapel slot (`registration_schedule_slot_subjects`), availability overlap terhadap `[startTime, endTime)` slot;
  - response `isAvailableForSlot`, `availability`, `matchedSubjects`, distance; ranking sesuai spec 06.
- Offers:
  - create offer per slot: `POST /registrations/:registrationId/schedule-slots/:slotId/offers`;
  - cek slot milik pendaftaran, status `VERIFIED`, slot belum accepted/active, satu `PENDING` per slot, duplikasi `(slot_id,tutor_id)`;
  - list/detail offers include `registrationSlotId` dan `scheduleSlot` tunggal.
- Accept:
  - transaksi update offer ACCEPTED;
  - create/reuse `student_assignments` `(registration_id,tutor_id)`;
  - create/reuse `lesson_schedules` untuk assignment;
  - insert `lesson_schedule_slots` snapshot (`registration_slot_id`, `accepted_offer_id`, `day_of_week`, `start_time`, `end_time`, `is_active`);
  - insert `lesson_schedule_slot_subjects`;
  - tidak insert `lesson_sessions`.
- Reject: update offer REJECTED; tidak menyentuh assignment/schedule; slot dapat diplot ulang.
- Update `offers.service.ts`, controllers, DTO response, unit test `offers.service.spec.ts`, `candidates.service.spec.ts`, e2e OpenAPI paths.

### 6.3 `src/modules/lesson-sessions`
- Hapus/ matikan:
  - auto rolling `ensureRollingForActiveSchedules` dan `ensureRollingForAssignment`;
  - `generateOccurrences`;
  - endpoint `PUT /assignments/:assignmentId/schedule` dan `DELETE /assignments/:assignmentId/schedule` (fitur manual schedule Admin dihapus); `GET /assignments/:assignmentId/schedule` tetap ada dan read-only;
  - pembuatan sesi otomatis dari jadwal;
  - pemicu generate di `LessonSessionsService.findAll`;
  - kolom/schema `occurrence_date` dan index rolling.
- `GET /assignments/:assignmentId/schedule` mengembalikan header schedule + slots snapshot (`registrationSlotId`, `dayOfWeek`, `startTime`, `endTime`, `subjects`) atau `null`; tidak membuat/mengubah data.
- `lesson_sessions` dipertahankan untuk tahap absensi berikutnya (tidak dibuat oleh migrasi ini).
- Update `lesson-schedules.service.ts`, `session-schedule.util.ts` (hapus/pindahkan helper tanggal rolling yang tidak dipakai; sisakan helper overlap bila masih relevan), unit test schedule interim.
- Hapus `ScheduleForm`, `AssignmentSchedulePanel` versi lama yang membuat/menampilkan sesi derived dari jadwal Admin.

### 6.4 Docs
- Spec 04, 06, 07 sudah diperbarui; status `Planned` → `Implemented` hanya setelah implementasi dan test selesai.
- `docs/spec/README.md` update status setelah selesai.

## 7. Dampak Frontend (`web-dashboard`)

### 7.1 Form pendaftaran (Wali Murid/Admin)
- Ganti input `sessionsPerWeek` dan `subjects` terpisah menjadi builder **Slot Jadwal Mingguan**:
  - baris slot: hari, jam mulai, mapel multi-select;
  - jam selesai ditampilkan otomatis/read-only dari durasi jenjang siswa;
  - tambah/hapus slot; jumlah slot menjadi `sessionsPerWeek`;
  - validasi overlap tampilan, jam mulai valid, minimal 1 mapel per slot;
  - prefill tidak ada `endTime`.
- Detail pendaftaran menampilkan tabel slot: hari, jam, mapel per slot; tidak ada daftar mapel terpisah.

### 7.2 Onboarding Admin
- `routes/_authenticated/dashboard/registrations/$registrationId/onboarding.tsx`:
  - tampilkan slot jadwal mingguan sebagai baris kerja per slot:
    - hari, jam mulai–selesai, mapel;
    - status: `Belum diplot` / `Menunggu tutor` / `Ditolak` / `Aktif`;
    - tutor terplot / tombol pilih tutor / plot ulang;
  - kandidat ditampilkan/ dihitung per slot (mapel slot, ketersediaan slot, jarak);
  - tawaran dibuat per slot;
  - riwayat tawaran per slot;
  - penugasan tutor menampilkan daftar jadwal rutin aktif yang berasal dari accepted slot;
  - **hapus** form “Atur Jadwal Rutin” Admin (`ScheduleForm`), daftar “Sesi Les terbentuk” hasil generate, dan tombol generate/rolling;
  - tidak ada pembuatan sesi dari halaman onboarding.

### 7.3 Penawaran & Tutor
- `lib/offers.ts`: tipe response offer berubah (`registrationSlotId`, `scheduleSlot` tunggal).
- Detail tawaran Tutor (`dashboard/offers/$offerId.tsx`):
  - tampilkan satu slot jadwal: hari, jam, mapel, siswa, lokasi;
  - tombol Terima/Tolak per tawaran slot;
  - tidak menampilkan `scheduleSlots` array lama.
- Setelah Admin memplot slot, UI memperbarui status baris slot; tidak ada tombol “Buat Sesi Les” dari onboarding.

### 7.4 Halaman Sesi
- Halaman `/dashboard/sessions` tetap ada untuk data historis/future absensi; tidak menjadi tempat generate jadwal.
- Sembunyikan/ frame ulang aksi yang bergantung pada sesi auto-generate sampai tahap absensi diimplementasikan.

## 8. Urutan Pengerjaan

1. **Preflight & backup** database; jalankan query inventori data lama dan ambigu.
2. **Update schema Drizzle**:
   - `student-registration.ts`
   - `tutor-matching.ts`
   - `lesson-schedules.ts`
   - `lesson-sessions.ts`
   - `index.ts`, enums bila perlu.
3. **Generate migration** (`bun run db:generate`) dan buat script backfill data terpisah yang idempotent.
4. **Implement backend**:
   - registrations service/DTO/query sesuai mapel per slot & endTime otomatis;
   - matching kandidat & offers per slot; accept membuat assignment + jadwal rutin snapshot tanpa lesson_sessions;
   - lesson-sessions: hapus rolling/generate/PUT-DELETE schedule; GET schedule read-only.
5. **Update frontend**:
   - form pendaftaran slot;
   - onboarding workspace per-slot plotting & jadwal rutin aktif;
   - offer detail per slot.
6. **Update tests**: unit registrations, matching, lesson-sessions, candidates, e2e OpenAPI/proteksi.
7. **Jalankan migrasi data** di salinan/staging, verifikasi hasil, baru cleanup kolom/tabel lama.
8. **Validasi akhir**:
   ```bash
   bun run db:generate
   bun run db:migrate
   bun run lint
   bun run test
   bun run test:e2e
   bun run build
   bun run typecheck   # di web-dashboard
   bun run lint        # di web-dashboard
   bun run build       # di web-dashboard
   ```
9. **Perbarui status spec** 04, 06, 07 dan README menjadi `Implemented`.

## 9. Kriteria Selesai / Yang Harus di-Achieve

### Fungsional
- [ ] Wali Murid dapat membuat pendaftaran dengan slot jadwal berisi hari, jam mulai, mapel per slot; `endTime` otomatis dari durasi jenjang; `sessionsPerWeek` = jumlah slot.
- [ ] Tidak ada lagi `registration_subjects` sebagai sumber data; mapel pendaftaran = gabungan mapel slot.
- [ ] Detail pendaftaran menampilkan mapel per slot dan `endTime` hasil hitung.
- [ ] Admin dapat melihat kandidat per slot dan memplot slot ke tutor aktif mana pun (walau tidak cocok).
- [ ] Satu tawaran hanya untuk satu slot; satu `PENDING` per slot; slot berbeda boleh punya tawaran bersamaan.
- [ ] Tutor menerima/menolak per slot; menerima slot pertama membuat assignment + jadwal rutin; slot berikutnya dari tutor yang sama memakai assignment/jadwal yang sama; tutor berbeda membuat assignment/jadwal baru.
- [ ] `lesson_schedule_slots` menyimpan snapshot hari, jam mulai, jam selesai, mapel, `registration_slot_id`, `accepted_offer_id`.
- [ ] Penerimaan tawaran tidak membuat baris `lesson_sessions`.
- [ ] `GET /assignments/:assignmentId/schedule` mengembalikan jadwal rutin aktif; tidak ada request manual Admin untuk membuat jadwal rutin.
- [ ] Penolakan slot membebaskan slot untuk diplot ulang tanpa memengaruhi slot lain.

### Data & migrasi
- [ ] Semua pendaftaran lama memiliki slot dengan relasi mapel (backfill) dan `endTime` valid atau tercatat di laporan review.
- [ ] Tawaran/assignment lama terpetakan secara deterministik atau diarsipkan/ditandai untuk replot; tidak ada pemetaan slot yang menebak-nebak.
- [ ] Tidak ada data `lesson_sessions` hasil generate rolling yang tertinggal sebagai `SCHEDULED` palsu.
- [ ] Kolom/tabel lama (`registration_subjects`, `tutor_offers.registration_id`, `student_assignments.accepted_offer_id`, `lesson_sessions.schedule_id`, `lesson_sessions.occurrence_date`) dihapus setelah cleanup dan tidak direferensi kode.

### Kualitas
- [ ] Unit test dan e2e sesuai kontrak baru lulus.
- [ ] `lint`, `typecheck`, `build` server dan web lulus tanpa error baru.
- [ ] Spec 04, 06, 07, PRD, dan README sinkron; status spec diperbarui setelah implementasi.
- [ ] Tidak ada kode yang masih memanggil generate occurrence/rolling/interim schedule service.

## 10. Risiko & Keputusan yang Perlu Diperhatikan

- **Data tawaran lama multi-slot ambigu**: jangan migrasi otomatis ke slot pertama tanpa persetujuan; gunakan arsip/review dan replot Admin.
- **Tarif jenjang tidak ditemukan saat backfill**: jangan blokir keseluruhan migrasi tanpa kebijakan; catat data bermasalah dan gunakan `end_time` lama sebagai fallback sementara sampai data master diperbaiki.
- **Downtime/urutan deploy**: perubahan kolom `tutor_offers.registration_slot_id` NOT NULL dan drop `registration_id` sebaiknya dilakukan setelah backfill dan deploy kode dalam maintenance window atau phased migration:
  1. add kolom nullable + backfill;
  2. deploy kode baru yang mengisi kolom baru;
  3. relokasi data lama;
  4. set NOT NULL / drop kolom lama.
- **Implementasi interim rolling**: pastikan penghapusan `occurrence_date`/generate tidak menghapus catatan sesi terminal yang sudah sah; hanya `SCHEDULED` hasil generate yang dibersihkan.
- **Penghentian/perubahan jadwal rutin aktif**: belum ada endpoint/kontraknya di migrasi ini; `is_active` sudah disiapkan di skema untuk tahap berikutnya.
- **Absensi dan catatan sesi**: tidak diimplementasikan pada langkah ini; jangan membiarkan UI lama menampilkan “sesi terbentuk” dari jadwal rutin.
