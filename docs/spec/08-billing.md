# 08 — Tagihan Bulanan, Invoice & Rekap Honor Tutor

**Status:** Implemented
**Catatan:** Perhitungan tarif sesi memakai snapshot jenjang sesi (SPEC 07/12); perubahan jenjang siswa tidak mengubah sesi yang sudah tercatat.
**Fase:** 5
**Rujukan PRD:** Bagian 9 (poin 10–14)

## 1. Ruang Lingkup

- Admin dapat melihat **preview invoice** per Wali Murid dari sesi `COMPLETED` yang belum pernah ditagih, lalu menerbitkan invoice bulanan (`billing run`).
- Admin dapat melihat **preview honor tutor** per Tutor dari sesi `COMPLETED` yang **sudah ditagihkan ke Wali Murid** dan belum pernah di-payout, lalu menerbitkan rekap honor (`payout run`).
- Penerbitan invoice dan penerbitan honor tutor adalah **dua aksi terpisah**. Biasanya invoice diterbitkan sekitar tanggal 25 ke atas dan honor tutor diterbitkan tanggal 1–2 bulan berikutnya; keduanya tetap dipicu manual oleh Admin (tidak ada cron).
- Invoice dikelompokkan **per Wali Murid per run**, dengan rincian item per sesi dan subtotal per siswa.
- Rekap honor dikelompokkan **per Tutor per run**, dengan rincian item per sesi.
- **Catch-up**: setiap run mengambil semua sesi yang memenuhi syarat dan belum pernah diproses untuk run tersebut, termasuk sesi di luar periode yang baru terverifikasi/ditagihkan.
- Run susulan pada periode yang sama diperbolehkan; setiap run hanya memproses sesi yang belum diproses.
- Jatuh tempo invoice default = hari terakhir bulan saat invoice diterbitkan; Admin dapat mengisi `dueDate` lain saat penerbitan. Setelah invoice terbit, due date tidak dapat diubah.
- Invoice Wali Murid dapat dilunasi melalui dua metode: **tunai** (Admin menandai `PAID` secara manual) atau **payment gateway Midtrans** (Wali Murid membayar mandiri melalui Snap redirect, status dikonfirmasi lewat webhook). Rekap honor Tutor tetap hanya dapat ditandai lunas oleh Admin.
- Metode pembayaran invoice dicatat generik: `CASH` atau `PAYMENT_GATEWAY` dengan provider `MIDTRANS`; detail transaksi gateway disimpan terpisah agar provider lain dapat ditambahkan tanpa mengubah enum metode.
- Status invoice tetap `ISSUED`/`PAID`; status menunggu pembayaran online direpresentasikan oleh transaksi gateway aktif (`PENDING`/`PENDING_REVIEW`).
- Invoice tersedia in-app melalui `invoices/my`; saat billing run menerbitkan invoice, email notifikasi dikirim ke Wali Murid yang memiliki alamat email. Rekap honor tetap in-app melalui `tutor-payouts/my` tanpa email.
- Sesi yang sudah masuk invoice **atau** sudah masuk payout terkunci dari koreksi absensi Admin.
- Tagihan dan honor hanya membaca snapshot tarif/honor/durasi pada sesi `COMPLETED`; sesi `PENDING_VERIFICATION` yang diverifikasi memakai snapshot jenjang sesi (`student_level_id`, SPEC 07/12), sehingga perubahan jenjang siswa tidak mengubah nominal sesi yang sudah tercatat.

## 2. Data Model

### Enum

- `invoice_status`: `ISSUED`, `PAID`
- `tutor_payout_status`: `ISSUED`, `PAID`
- `payout_run_status`: tidak ada; run tidak memiliki status.

### Tabel `billing_runs`

Satu baris mewakili satu proses penerbitan invoice Wali Murid. Tidak unik per periode agar run susulan dapat dilakukan.

| Kolom | Tipe | Aturan |
| --- | --- | --- |
| `id` | uuid | PK, default random |
| `period` | varchar(7) | Not null; format `YYYY-MM` |
| `period_start` | date | Not null; tanggal pertama periode |
| `period_end` | date | Not null; tanggal terakhir periode |
| `generated_by` | uuid | Not null, FK `users.id`, restrict |
| `generated_at` | timestamptz | Not null, default now |
| `created_at` | timestamptz | Not null, default now |

Index: `billing_runs_period_idx(period)`, `billing_runs_generated_by_idx(generated_by)`.

### Tabel `payout_runs`

Satu baris mewakili satu proses penerbitan rekap honor Tutor. Terpisah dari `billing_runs`.

| Kolom | Tipe | Aturan |
| --- | --- | --- |
| `id` | uuid | PK, default random |
| `period` | varchar(7) | Not null; format `YYYY-MM` |
| `period_start` | date | Not null |
| `period_end` | date | Not null |
| `generated_by` | uuid | Not null, FK `users.id`, restrict |
| `generated_at` | timestamptz | Not null, default now |
| `created_at` | timestamptz | Not null, default now |

Index: `payout_runs_period_idx(period)`, `payout_runs_generated_by_idx(generated_by)`.

### Tabel `invoices`

| Kolom | Tipe | Aturan |
| --- | --- | --- |
| `id` | uuid | PK, default random |
| `billing_run_id` | uuid | Not null, FK `billing_runs.id`, restrict |
| `parent_id` | uuid | Not null, FK `users.id`, restrict |
| `invoice_number` | varchar(32) | Not null, unique; format `INV/YYYYMM/NNNN-XXXXXX` |
| `period` | varchar(7) | Not null; `YYYY-MM` |
| `period_start` | date | Not null |
| `period_end` | date | Not null |
| `total` | integer | Not null, check `>= 0`; jumlah harga sesi (Rupiah) |
| `status` | `invoice_status` | Not null, default `ISSUED` |
| `due_date` | date | Not null |
| `issued_at` | timestamptz | Not null |
| `paid_at` | timestamptz | Nullable |
| `created_at` | timestamptz | Not null, default now |
| `updated_at` | timestamptz | Not null, default now |

Constraint:
- unique `(billing_run_id, parent_id)`.
- check konsistensi pembayaran: `(status = 'PAID' AND paid_at IS NOT NULL) OR (status = 'ISSUED' AND paid_at IS NULL)`.
- `invoice_number` unik.

Index: `invoices_parent_id_idx`, `invoices_period_idx`, `invoices_status_idx`.

### Tabel `invoice_items`

| Kolom | Tipe | Aturan |
| --- | --- | --- |
| `id` | uuid | PK, default random |
| `invoice_id` | uuid | Not null, FK `invoices.id`, cascade |
| `session_id` | uuid | Not null, **unique**, FK `lesson_sessions.id`, restrict |
| `student_id` | uuid | Not null, FK `students.id`, restrict |
| `student_name` | varchar(120) | Not null; snapshot |
| `session_date` | date | Not null; snapshot |
| `subject_names` | text | Not null; snapshot mapel dipisah `, ` |
| `duration_minutes` | integer | Not null; snapshot durasi |
| `amount` | integer | Not null, check `> 0`; snapshot `price_per_session` |
| `tutor_fee` | integer | Not null, check `>= 0` dan `<= amount`; snapshot honor tutor |
| `created_at` | timestamptz | Not null, default now |

Unique `session_id` menjamin satu sesi hanya ditagihkan sekali.

Index: `invoice_items_invoice_id_idx`, `invoice_items_student_id_idx`, `invoice_items_session_date_idx`.

### Tabel `tutor_payouts`

| Kolom | Tipe | Aturan |
| --- | --- | --- |
| `id` | uuid | PK, default random |
| `payout_run_id` | uuid | Not null, FK `payout_runs.id`, restrict |
| `tutor_id` | uuid | Not null, FK `users.id`, restrict |
| `period` | varchar(7) | Not null |
| `period_start` | date | Not null |
| `period_end` | date | Not null |
| `total` | integer | Not null, check `>= 0`; jumlah honor tutor |
| `status` | `tutor_payout_status` | Not null, default `ISSUED` |
| `issued_at` | timestamptz | Not null |
| `paid_at` | timestamptz | Nullable |
| `created_at` | timestamptz | Not null, default now |
| `updated_at` | timestamptz | Not null, default now |

Constraint:
- unique `(payout_run_id, tutor_id)`.
- check konsistensi pembayaran sama dengan invoice.

Index: `tutor_payouts_tutor_id_idx`, `tutor_payouts_period_idx`, `tutor_payouts_status_idx`.

### Tabel `tutor_payout_items`

| Kolom | Tipe | Aturan |
| --- | --- | --- |
| `id` | uuid | PK, default random |
| `payout_id` | uuid | Not null, FK `tutor_payouts.id`, cascade |
| `session_id` | uuid | Not null, **unique**, FK `lesson_sessions.id`, restrict |
| `student_name` | varchar(120) | Not null; snapshot |
| `session_date` | date | Not null; snapshot |
| `amount` | integer | Not null, check `>= 0`; snapshot `tutor_fee` |
| `created_at` | timestamptz | Not null, default now |

Index: `tutor_payout_items_payout_id_idx`, `tutor_payout_items_session_date_idx`.

## 3. Aturan Bisnis

### Sesi yang Dapat Ditagihkan (Invoice Wali)

- Sesi `COMPLETED` yang **belum memiliki baris di `invoice_items`**.
- Tidak difilter berdasarkan `session_date` periode (catch-up). Preview menandai sesi di luar `[period_start, period_end]` dengan `isOutsidePeriod = true`.
- Tidak memeriksa `tutor_payout_items`; sesi yang sudah di-payout pasti sudah ditagihkan sehingga sudah otomatis dikecualikan oleh `invoice_items`.

### Sesi yang Dapat Di-payout (Honor Tutor)

- Sesi `COMPLETED` yang **sudah memiliki baris di `invoice_items`** (sudah ditagihkan ke Wali Murid) dan **belum memiliki baris di `tutor_payout_items`**.
- Status invoice Wali Murid tidak harus `PAID`; cukup invoice sudah terbit (`ISSUED` atau `PAID`).
- Konsekuensi: sesi setelah cutoff invoice (mis. tanggal 26–31) masuk invoice bulan berikutnya dan honornya masuk payout setelah invoice tersebut terbit.

### Penerbitan Invoice (`POST /billing/runs`)

- Dijalankan dalam satu transaksi dengan `pg_advisory_xact_lock(hashtext('billing-run'))`.
- Jika tidak ada sesi invoiceable → `400`.
- `dueDate` opsional. Default = hari terakhir bulan saat penerbitan (UTC). Jika `dueDate` diisi dan sebelum tanggal terbit → `400`.
- Urutan: insert `billing_runs` → kelompokkan sesi per `parent_id` → insert invoice + `invoice_items` per Wali Murid.
- Nomor invoice melanjutkan urutan per periode: `INV/YYYYMM/{urutan 4 digit}-{kode acak 6 karakter}`, urutan dihitung dari jumlah invoice periode tersebut di dalam lock transaksi +1 per invoice baru; kode acak alfanumerik uppercase (tanpa `I`, `O`, `0`, `1`) membuat nomor tetap unik lintas reset database dan mencegah bentrok `order_id` Midtrans.
- Total invoice = jumlah `amount` item.
- Snapshot harga/fee/durasi diambil dari `lesson_sessions`; snapshot mapel dari `lesson_session_subjects` diurutkan berdasarkan nama mapel.

### Penerbitan Honor Tutor (`POST /payout-runs`)

- Dijalankan dalam satu transaksi dengan `pg_advisory_xact_lock(hashtext('payout-run'))`.
- Jika tidak ada sesi payoutable → `400`.
- Urutan: insert `payout_runs` → kelompokkan sesi per `tutor_id` → insert `tutor_payouts` + `tutor_payout_items` per Tutor.
- Total rekap honor = jumlah `amount` item (`tutor_fee` snapshot).

### Koreksi Sesi yang Sudah Diproses

- `PATCH /sessions/:id/attendance` (Admin) menolak `409` jika sesi sudah direferensikan oleh `invoice_items` **atau** `tutor_payout_items`.
- Tidak ada mekanisme void/credit note pada tahap ini.

### Pembayaran

- `POST /invoices/:id/pay` (ADMIN): `ISSUED` → `PAID`, mengisi `paid_at = now`, `payment_method = CASH`, `paid_by = Admin`; idempoten. Bila ada transaksi payment gateway aktif, transaksi di-expire/dibatalkan otomatis (best-effort) dan notification `INVOICE_PAID` dikirim.
- `POST /invoices/my/:id/payment` (PARENT): membuat transaksi Midtrans Snap untuk invoice milik sendiri yang berstatus `ISSUED` dan `total > 0`. Idempoten bila transaksi aktif belum kedaluwarsa; transaksi kedaluwarsa ditandai `EXPIRED` lalu dibuat attempt baru (`order_id` diberi suffix `-2`, `-3`, dst.). Response berisi `paymentId`, `orderId`, `token`, `redirectUrl`.
- `POST /invoices/my/:id/payment/sync` (PARENT) dan `POST /invoices/:id/payment/sync` (ADMIN): sinkronisasi manual status transaksi. Body opsional `{ orderId }`; default transaksi terakhir invoice. Server memanggil `GET /v2/{order_id}/status` ke Midtrans, memvalidasi `order_id` dan `gross_amount`, lalu menjalankan rekonsiliasi yang sama dengan webhook (idempoten). Response `InvoiceDetail` terbaru. Dipakai juga oleh frontend saat Wali Murid kembali dari halaman Snap (`?payment=finish&order_id=...`) dan tombol "Cek Status Pembayaran".
- `POST /payments/midtrans/notification` (publik, tanpa throttle): webhook Midtrans. Signature diverifikasi dengan SHA512(`order_id + status_code + gross_amount + serverKey`), nominal harus sama dengan `invoices.total`, dan status settlement/capture diverifikasi ulang lewat API status Midtrans. Mapping: `settlement`/`capture`+`accept` → transaksi `SETTLED` dan invoice `PAID` (`payment_method = PAYMENT_GATEWAY`, `payment_provider = MIDTRANS`, `paid_at` dari `settlement_time`); `capture`+`challenge` → `PENDING_REVIEW`; `pending` → tetap; `deny`/`failure`/`cancel`/`expire` → transaksi final tanpa mengubah invoice; `refund`/`partial_refund` → `REFUNDED`. Settlement untuk invoice yang sudah `PAID` (mis. tunai) hanya dicatat dan di-log untuk rekonsiliasi.
- `POST /tutor-payouts/:id/pay` (ADMIN): perilaku sama untuk rekap honor.
- Wali Murid dan Tutor tidak dapat mengubah status pembayaran secara manual; Wali Murid hanya dapat memulai pembayaran gateway untuk invoice sendiri.
- Notifikasi in-app dan email `INVOICE_PAID` dikirim ke Wali Murid saat invoice transisi dari `ISSUED` ke `PAID` (tunai maupun gateway).

### Payment Gateway (Midtrans)

- Env: `MIDTRANS_SERVER_KEY`, `MIDTRANS_IS_PRODUCTION`, opsional `MIDTRANS_SNAP_BASE_URL`, `MIDTRANS_API_BASE_URL`. Server key tidak pernah dikirim ke frontend.
- `payment_transactions`: mencatat satu baris per attempt pembayaran gateway (`invoice_id`, `provider`, `order_id` unik, `snap_token`, `redirect_url`, `amount`, `status`, `payment_type`, `transaction_id`, `fraud_status`, `raw_payload`, `expires_at`, `settled_at`). Partial unique index menjaga hanya satu transaksi aktif (`PENDING`/`PENDING_REVIEW`) per invoice.
- `invoices.payment_method`: `invoice_payment_method` (`CASH`, `PAYMENT_GATEWAY`); `invoices.payment_provider`: `payment_provider` (`MIDTRANS`); `invoices.paid_by`: FK `users.id` untuk pencatatan tunai oleh Admin.

## 4. Endpoint

### Billing (Invoice Wali Murid)

#### `GET /billing/preview`

- Akses: `ADMIN`.
- Query: `period` wajib, format `YYYY-MM`.
- Perilaku: membaca sesi `COMPLETED` yang belum ditagih lalu mengelompokkannya per Wali Murid → siswa → sesi. Tidak menulis database.
- Response `200`: `BillingPreviewResponse`.
- Error: `400` format periode tidak valid.

#### `GET /billing/summary`

- Akses: `ADMIN`.
- Query: `period` wajib, format `YYYY-MM`.
- Perilaku: menghitung ringkasan agregat tanpa memuat daftar sesi: jumlah sesi `COMPLETED` yang belum ditagih, jumlah Wali Murid, total tagihan, jumlah sesi `SCHEDULED` pada periode, dan jumlah sesi `PENDING_VERIFICATION` pada periode.
- Response `200`: `BillingSummary` (`period`, `periodStart`, `periodEnd`, `totalSessions`, `parentCount`, `totalAmount`, `scheduledSessions`, `pendingVerificationSessions`).
- Error: `400` format periode tidak valid.

#### `POST /billing/runs`

- Akses: `ADMIN`.
- Body: `{ "period": "YYYY-MM", "dueDate"?: "YYYY-MM-DD" }`.
- Perilaku: menerbitkan invoice untuk semua sesi invoiceable. Tidak membuat rekap honor tutor.
- Response `201`: `BillingRunResponse` (`id`, `period`, `periodStart`, `periodEnd`, `generatedBy`, `generatedAt`, `dueDate`, `sessionCount`, `invoiceCount`, `totalBilled`).
- Error: `400` (format periode, tidak ada sesi, atau `dueDate` tidak valid/sebelum tanggal terbit).

#### `GET /billing/runs`

- Akses: `ADMIN`.
- Query: paginasi standar (`page`, `limit`). Urutan default `generated_at desc`.
- Response `200`: envelope paginasi berisi ringkasan run invoice + nama admin pembuat + `invoiceCount` + `totalBilled`.

### Payout Runs (Honor Tutor)

#### `GET /payout-runs/preview`

- Akses: `ADMIN`.
- Query: `period` wajib, format `YYYY-MM`.
- Perilaku: membaca sesi payoutable (sudah ditagihkan, belum di-payout) lalu mengelompokkannya per Tutor → sesi. Tidak menulis database.
- Response `200`: `PayoutPreviewResponse`.
- Error: `400` format periode tidak valid.

#### `GET /payout-runs/summary`

- Akses: `ADMIN`.
- Query: `period` wajib, format `YYYY-MM`.
- Perilaku: menghitung ringkasan agregat sesi payoutable (jumlah sesi, jumlah tutor, total honor) dan jumlah invoice Wali Murid pada periode tersebut yang `PAID` dan `ISSUED`.
- Response `200`: `PayoutSummary` (`period`, `periodStart`, `periodEnd`, `totalSessions`, `tutorCount`, `totalAmount`, `paidInvoiceCount`, `unpaidInvoiceCount`).
- Error: `400` format periode tidak valid.

#### `POST /payout-runs`

- Akses: `ADMIN`.
- Body: `{ "period": "YYYY-MM" }`.
- Perilaku: menerbitkan rekap honor untuk semua sesi payoutable. Tidak membuat invoice wali.
- Response `201`: `PayoutRunResponse` (`id`, `period`, `periodStart`, `periodEnd`, `generatedBy`, `generatedAt`, `sessionCount`, `payoutCount`, `totalPayout`).
- Error: `400` (format periode atau tidak ada sesi payoutable).

#### `GET /payout-runs`

- Akses: `ADMIN`.
- Query: paginasi standar; urutan default `generated_at desc`.
- Response `200`: envelope paginasi berisi ringkasan payout run + nama admin pembuat + `payoutCount` + `totalPayout`.

### Invoice

#### `GET /invoices`

- Akses: `ADMIN`.
- Query: paginasi + `search` (nomor invoice / nama Wali Murid) + `sortBy` (`issuedAt`, `period`, `total`, `status`, `dueDate`, `invoiceNumber`) + `sortOrder` + `period` + `status` + `parentId`.
- Response `200`: envelope paginasi `InvoiceListItem` (`sessionCount` dihitung dari item).

#### `GET /invoices/periods`

- Akses: `ADMIN`.
- Query: paginasi standar (`page`, `limit`). Urutan default `period desc`.
- Perilaku: ringkasan per periode dari agregasi database (`COUNT`/`SUM`).
- Response `200`: envelope paginasi `InvoicePeriodSummary` (`period`, `periodStart`, `periodEnd`, `invoiceCount`, `paidCount`, `unpaidCount`, `totalAmount`, `paidAmount`, `unpaidAmount`).

#### `GET /invoices/:id`

- Akses: `ADMIN`.
- Response `200`: `InvoiceDetail` = header invoice + `students: [{ studentId, studentName, sessionCount, total, items: [{ id, sessionId, sessionDate, subjectNames, durationMinutes, amount }] }]`.
- Error: `404`.

#### `POST /invoices/:id/pay`

- Akses: `ADMIN`.
- Response `200`: `InvoiceDetail` setelah ditandai `PAID` tunai.
- Error: `404`.

#### `POST /invoices/my/:id/payment`

- Akses: `PARENT`.
- Perilaku: membuat/mengembalikan transaksi Snap aktif untuk invoice milik sendiri.
- Response `201`: `{ paymentId, orderId, token, redirectUrl }`.
- Error: `403` bukan milik sendiri; `404` tidak ditemukan; `400` invoice sudah lunas atau tidak dapat dibayar; `502` gagal membuat transaksi gateway.

#### `POST /invoices/my/:id/payment/sync`

- Akses: `PARENT`.
- Body: `{ "orderId"?: "INV-202601-0001" }`.
- Perilaku: verifikasi status pembayaran ke API Midtrans dan rekonsiliasi invoice. Idempoten terhadap webhook.
- Response `200`: `InvoiceDetail` terbaru.
- Error: `403` bukan milik sendiri; `404` invoice/transaksi tidak ditemukan; `400` nominal/order status Midtrans tidak sesuai; `502` gagal menghubungi Midtrans.

#### `POST /invoices/:id/payment/sync`

- Akses: `ADMIN`.
- Body dan perilaku sama dengan endpoint sinkronisasi milik Wali Murid.
- Response `200`: `InvoiceDetail` terbaru.

#### `POST /payments/midtrans/notification`

- Akses: publik (webhook Midtrans), dikecualikan dari throttle.
- Body: payload notifikasi Midtrans (`order_id`, `status_code`, `gross_amount`, `signature_key`, `transaction_status`, `fraud_status`, `payment_type`, `transaction_id`, `settlement_time`, dst.).
- Response `200`: `{ received: true }`.
- Error: `400` payload/signature/nominal tidak valid; `404` transaksi tidak dikenal; `502` gagal verifikasi status ke Midtrans.

#### `GET /invoices/my`

- Akses: `PARENT`.
- Query: paginasi + `search` + `sort` + `period` + `status`; hanya invoice milik Wali Murid yang login.
- Response `200`: envelope paginasi `InvoiceListItem`.

#### `GET /invoices/my/periods`

- Akses: `PARENT`.
- Query: paginasi standar; hanya periode yang memiliki invoice milik Wali Murid yang login.
- Response `200`: envelope paginasi `InvoicePeriodSummary`.

#### `GET /invoices/my/:id`

- Akses: `PARENT`.
- Response `200`: `InvoiceDetail` milik sendiri.
- Error: `403` milik Wali Murid lain; `404` tidak ditemukan.

### Rekap Honor Tutor

#### `GET /tutor-payouts`

- Akses: `ADMIN`.
- Query: paginasi + `search` (nama tutor) + `sortBy` (`issuedAt`, `period`, `total`, `status`) + `sortOrder` + `period` + `status` + `tutorId`.
- Response `200`: envelope paginasi `TutorPayoutListItem` (`sessionCount` dihitung dari item).

#### `GET /tutor-payouts/periods`

- Akses: `ADMIN`.
- Query: paginasi standar (`page`, `limit`). Urutan default `period desc`.
- Perilaku: ringkasan per periode dari agregasi database (`COUNT`/`SUM`).
- Response `200`: envelope paginasi `TutorPayoutPeriodSummary` (`period`, `periodStart`, `periodEnd`, `payoutCount`, `paidCount`, `unpaidCount`, `totalAmount`, `paidAmount`, `unpaidAmount`).

#### `GET /tutor-payouts/:id`

- Akses: `ADMIN`.
- Response `200`: `TutorPayoutDetail` = header + `items: [{ id, sessionId, sessionDate, studentName, amount }]`.
- Error: `404`.

#### `POST /tutor-payouts/:id/pay`

- Akses: `ADMIN`.
- Response `200`: `TutorPayoutDetail` setelah ditandai `PAID`.
- Error: `404`.

#### `GET /tutor-payouts/my`

- Akses: `TUTOR`.
- Query: paginasi + `search` + `sort` + `period` + `status`; hanya rekap honor milik tutor yang login.
- Response `200`: envelope paginasi `TutorPayoutListItem`.

#### `GET /tutor-payouts/my/periods`

- Akses: `TUTOR`.
- Query: paginasi standar; hanya periode yang memiliki rekap honor milik tutor yang login.
- Response `200`: envelope paginasi `TutorPayoutPeriodSummary`.

#### `GET /tutor-payouts/my/:id`

- Akses: `TUTOR`.
- Response `200`: `TutorPayoutDetail` milik sendiri.
- Error: `403` milik tutor lain; `404` tidak ditemukan.

## 5. Bentuk Response

```ts
BillingPreviewResponse {
  period: string;
  periodStart: string;
  periodEnd: string;
  totalSessions: number;
  totalAmount: number;
  parents: Array<{
    parentId: string;
    parentName: string;
    sessionCount: number;
    totalAmount: number;
    students: Array<{
      studentId: string;
      studentName: string;
      sessionCount: number;
      totalAmount: number;
      sessions: Array<{
        sessionId: string;
        sessionDate: string;
        subjectNames: string[];
        durationMinutes: number;
        amount: number;
        isOutsidePeriod: boolean;
      }>;
    }>;
  }>;
}

PayoutPreviewResponse {
  period: string;
  periodStart: string;
  periodEnd: string;
  totalSessions: number;
  totalAmount: number;
  tutors: Array<{
    tutorId: string;
    tutorName: string;
    sessionCount: number;
    totalAmount: number;
    sessions: Array<{
      sessionId: string;
      sessionDate: string;
      studentName: string;
      amount: number;
      isOutsidePeriod: boolean;
    }>;
  }>;
}

BillingSummary {
  period: string;
  periodStart: string;
  periodEnd: string;
  totalSessions: number;
  parentCount: number;
  totalAmount: number;
  scheduledSessions: number;
  pendingVerificationSessions: number;
}

PayoutSummary {
  period: string;
  periodStart: string;
  periodEnd: string;
  totalSessions: number;
  tutorCount: number;
  totalAmount: number;
  paidInvoiceCount: number;
  unpaidInvoiceCount: number;
}

InvoicePeriodSummary {
  period: string;
  periodStart: string;
  periodEnd: string;
  invoiceCount: number;
  paidCount: number;
  unpaidCount: number;
  totalAmount: number;
  paidAmount: number;
  unpaidAmount: number;
}

TutorPayoutPeriodSummary {
  period: string;
  periodStart: string;
  periodEnd: string;
  payoutCount: number;
  paidCount: number;
  unpaidCount: number;
  totalAmount: number;
  paidAmount: number;
  unpaidAmount: number;
}

InvoiceListItem {
  id: string;
  invoiceNumber: string;
  period: string;
  periodStart: string;
  periodEnd: string;
  parentId: string;
  parentName: string;
  sessionCount: number;
  total: number;
  status: 'ISSUED' | 'PAID';
  dueDate: string;
  issuedAt: string;
  paidAt: string | null;
  paymentMethod: 'CASH' | 'PAYMENT_GATEWAY' | null;
  paymentProvider: 'MIDTRANS' | null;
  paidBy: string | null;
}

TutorPayoutListItem {
  id: string;
  period: string;
  periodStart: string;
  periodEnd: string;
  tutorId: string;
  tutorName: string;
  sessionCount: number;
  total: number;
  status: 'ISSUED' | 'PAID';
  issuedAt: string;
  paidAt: string | null;
}
```

## 6. Hak Akses

- `ADMIN`: preview & penerbitan invoice, preview & penerbitan payout, melihat semua invoice/rekap honor, menandai `PAID` tunai.
- `PARENT`: hanya `GET /invoices/my`, `GET /invoices/my/:id`, dan `POST /invoices/my/:id/payment` untuk invoice miliknya.
- `TUTOR`: hanya `GET /tutor-payouts/my` dan `GET /tutor-payouts/my/:id` untuk rekap honor miliknya.
- Akses data milik pihak lain → `403`; data tidak ada → `404`.
