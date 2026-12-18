# 01 — Autentikasi & Sesi

**Status:** Implemented
**Fase:** 1
**Kode:** `src/modules/auth`, `src/common/guards`, `src/common/decorators`

## 1. Ruang Lingkup

- Pendaftaran mandiri Wali Murid (role `PARENT`).
- Login semua aktor memakai email atau nomor telepon.
- Penerbitan access token JWT dan refresh token opaque berbasis cookie.
- Rotasi refresh token dan deteksi pemakaian ulang token.
- Logout, data akun saat ini, lupa password, dan reset password.
- Guard global untuk autentikasi dan pembatasan role.

## 2. Data Model

### Enum

- `user_role`: `ADMIN`, `TUTOR`, `PARENT`
- `user_status`: `ACTIVE`, `SUSPENDED`

### Tabel `users`

| Kolom | Tipe | Aturan |
| --- | --- | --- |
| `id` | uuid | PK, default random |
| `name` | varchar(120) | Not null |
| `email` | varchar(255) | Nullable, unique, disimpan lowercase |
| `phone` | varchar(32) | Nullable, unique |
| `password_hash` | varchar(255) | Not null, Argon2id |
| `role` | `user_role` | Not null |
| `status` | `user_status` | Not null, default `ACTIVE` |
| `token_version` | integer | Not null, default 0; dinaikkan untuk membatalkan access token |
| `created_at` | timestamptz | Not null, default now |
| `updated_at` | timestamptz | Not null, default now |

Index: `users_role_idx(role)`, `users_status_idx(status)`.

### Tabel `sessions`

| Kolom | Tipe | Aturan |
| --- | --- | --- |
| `id` | uuid | PK, default random |
| `user_id` | uuid | FK `users.id`, not null, cascade delete |
| `family_id` | uuid | Not null; satu family untuk satu rantai rotasi refresh |
| `token_hash` | varchar(64) | Not null, unique; SHA-256 dari refresh token |
| `expires_at` | timestamptz | Not null |
| `revoked_at` | timestamptz | Nullable |
| `replaced_by_id` | uuid | Nullable, FK `sessions.id`, set null |
| `ip` | varchar(64) | Nullable |
| `user_agent` | text | Nullable |
| `created_at` | timestamptz | Not null, default now |

Index: `sessions_user_id_idx(user_id)`, `sessions_family_id_idx(family_id)`.

### Tabel `password_reset_tokens`

| Kolom | Tipe | Aturan |
| --- | --- | --- |
| `id` | uuid | PK, default random |
| `user_id` | uuid | FK `users.id`, not null, cascade delete |
| `token_hash` | varchar(64) | Not null, unique; SHA-256 dari token reset |
| `expires_at` | timestamptz | Not null (berlaku 1 jam) |
| `used_at` | timestamptz | Nullable |
| `created_at` | timestamptz | Not null, default now |

Index: `password_reset_tokens_user_id_idx(user_id)`.

## 3. Token & Sesi

### Access token

- JWT HS256, secret `JWT_SECRET`, masa berlaku `JWT_ACCESS_TTL_SECONDS` (default 900 detik).
- Claims:
  - `sub`: user id
  - `role`: role user
  - `fid`: family id sesi
  - `tv`: `token_version` user
  - `exp`: waktu kedaluwarsa

### Refresh token

- Token opaque 32 byte acak dalam hex (64 karakter).
- Yang disimpan di database hanya hash SHA-256 (`token_hash`); token mentah hanya ada di cookie klien.
- Cookie `refresh_token`:
  - `httpOnly: true`
  - `sameSite: 'lax'`
  - `path: '/auth'`
  - `secure: true` hanya saat `NODE_ENV=production`
  - `maxAge`: `REFRESH_TTL_DAYS` hari (default 14)
- Setiap login/register membuat `family_id` baru.
- Setiap refresh membuat baris sesi baru dengan `family_id` yang sama, lalu menandai sesi lama `revoked_at` dan `replaced_by_id` ke sesi baru.
- Jika refresh token yang sudah direvokasi dipakai lagi, seluruh sesi dalam `family_id` tersebut direvokasi (reuse detection).

### Validasi access token (JwtAuthGuard)

1. Ambil `Authorization: Bearer <token>`, verifikasi JWT.
2. Pastikan `sub` dan `fid` ada.
3. Cari user join `sessions` dengan syarat:
   - `users.id = sub`
   - `sessions.family_id = fid`
   - `sessions.revoked_at IS NULL`
   - `sessions.expires_at > now`
4. Tolak (`401`) jika tidak ada baris, `users.status != ACTIVE`, atau `users.token_version != tv`.
5. Lampirkan `request.user = { id, role, status, familyId, tokenVersion }`.

Catatan: access token berlaku selama masih ada minimal satu sesi aktif dalam family-nya dan `token_version` cocok. Logout hanya mencabut sesi milik token cookie yang sedang dikirim.

## 4. Endpoint

### `POST /auth/register`

- Akses: publik. Throttle: 5 request/menit.
- Body (`RegisterDto`):
  - `name`: string, 2–120, di-trim.
  - `email`: email valid, maks 255, di-trim dan lowercase. **Wajib**.
  - `phone`: string, pola `^\+?[0-9]{8,15}$`, di-trim. **Wajib**.
  - `password`: string, 8–72 karakter.
- Perilaku:
  1. Normalisasi email/phone.
  2. Cek email atau phone sudah dipakai; jika ada → `400`.
  3. Hash password dengan Argon2id.
  4. Buat user dengan `role = PARENT`, `status = ACTIVE`.
  5. Terbitkan sesi dan set cookie refresh.
- Response `201`:
  ```json
  {
    "accessToken": "<jwt>",
    "user": { "id": "...", "name": "...", "email": "...", "phone": "...", "role": "PARENT", "status": "ACTIVE", "createdAt": "...", "updatedAt": "..." }
  }
  ```
- Error: `400` validasi / email atau telepon sudah terdaftar; `429` terlalu banyak request.

### `POST /auth/login`

- Akses: publik. Throttle: 5 request/menit.
- Body (`LoginDto`):
  - `identifier`: string, wajib, di-trim; dicocokkan ke `email` (lowercase) atau `phone`.
  - `password`: string wajib, maks 72.
- Perilaku:
  1. Cari user berdasarkan email lowercase atau phone.
  2. Verifikasi password Argon2id.
  3. Jika user tidak ada atau password salah → `401` dengan pesan sama: `Email/nomor telepon atau password salah`.
  4. Jika `status != ACTIVE` → `401` `Akun sedang ditangguhkan`.
  5. Terbitkan sesi baru dan set cookie refresh.
- Response `200`: sama dengan register.
- Error: `401` kredensial salah / akun ditangguhkan; `429`.

### `POST /auth/refresh`

- Akses: publik (membaca cookie `refresh_token`). Tanpa throttle khusus.
- Body: tidak ada.
- Perilaku:
  1. Jika cookie tidak ada → `401`.
  2. Hash token dan cari baris `sessions`.
  3. Jika tidak ditemukan → `401`.
  4. Jika `revoked_at` terisi → revoke seluruh family, `401`.
  5. Jika `expires_at <= now` → `401`.
  6. Cari user; jika tidak ada atau tidak `ACTIVE` → `401`.
  7. Dalam transaksi: buat sesi baru di family yang sama, revoke sesi lama dengan `replaced_by_id`, tanda tangani access token.
- Response `200`: `{ accessToken, user }`, set cookie refresh baru.
- Error: `401` token tidak valid/kedaluwarsa/direvokasi. Controller tidak menghapus cookie pada `401`.

### `POST /auth/logout`

- Akses: publik (tidak memerlukan bearer). Tanpa throttle khusus.
- Body: tidak ada.
- Perilaku:
  - Jika cookie ada, revoke sesi yang cocok dengan hash token (hanya yang belum direvokasi).
  - Selalu hapus cookie `refresh_token`.
- Response `200`: `{ "message": "Logout berhasil" }`.
- Idempoten: tanpa cookie tetap `200`.

### `GET /auth/me`

- Akses: terautentikasi (semua role).
- Response `200`: `PublicUser` milik user saat ini.
- Error: `401` jika access token/sesi tidak valid.
- Jika user sudah dihapus setelah token terbit → `401`.

### `POST /auth/forgot-password`

- Akses: publik. Throttle: 3 request/menit.
- Body (`ForgotPasswordDto`): `email` valid, maks 255, di-trim lowercase.
- Perilaku:
  1. Cari user dengan email tersebut dan `status = ACTIVE`.
  2. Jika ada:
     - Tandai semua token reset milik user yang belum dipakai sebagai `used_at = now`.
     - Buat token opaque baru, simpan hash-nya, `expires_at = now + 1 jam`.
     - Bangun link `${FRONTEND_ORIGIN}/reset-password?token=<token>` (default origin `http://localhost:5173`).
     - Panggil `MailService.sendPasswordReset(email, link, user.name)`.
  3. Selalu mengembalikan response generik yang sama, baik email ada maupun tidak.
- Response `200`: `{ "message": "Jika email terdaftar, tautan reset password sudah dikirim" }`.
- Error: `400` validasi; `429`.
- Catatan implementasi: email dikirim melalui infrastruktur mail (lihat SPEC 10). Kegagalan pengiriman hanya dicatat dan tidak mengubah response generik.

### `POST /auth/reset-password`

- Akses: publik. Throttle: 5 request/menit.
- Body (`ResetPasswordDto`):
  - `token`: string wajib.
  - `newPassword`: string, 8–72 karakter.
- Perilaku:
  1. Hash token; cari token reset yang cocok, `used_at IS NULL`, dan `expires_at > now`.
  2. Jika tidak ditemukan → `400` `Tautan reset tidak valid atau sudah kedaluwarsa`.
  3. Hash password baru (Argon2id).
  4. Dalam transaksi:
     - Update `users`: `password_hash`, `token_version = token_version + 1`, `updated_at`.
     - Revoke semua sesi aktif user (`revoked_at = now`).
     - Tandai semua token reset user yang belum dipakai `used_at = now`.
  5. Controller menghapus cookie `refresh_token`.
- Response `200`: `{ "message": "Password berhasil diperbarui. Silakan login kembali." }`.
- Error: `400` token tidak valid/kedaluwarsa atau validasi; `429`.

## 5. Bentuk `PublicUser`

Field yang boleh dikembalikan: `id`, `name`, `email`, `phone`, `role`, `status`, `createdAt`, `updatedAt`.

Field sensitif yang tidak boleh keluar: `passwordHash`, `tokenVersion`, data sesi, token reset.

## 6. Rate Limit

| Endpoint | Limit |
| --- | --- |
| Global (semua route) | 100 / 60 detik |
| `POST /auth/register` | 5 / 60 detik |
| `POST /auth/login` | 5 / 60 detik |
| `POST /auth/forgot-password` | 3 / 60 detik |
| `POST /auth/reset-password` | 5 / 60 detik |

## 7. File Implementasi

- `src/modules/auth/auth.controller.ts`
- `src/modules/auth/auth.service.ts`
- `src/modules/auth/auth.module.ts`
- `src/modules/auth/token.util.ts`
- `src/modules/auth/dto/*.ts`
- `src/common/guards/jwt-auth.guard.ts`
- `src/common/guards/roles.guard.ts`
- `src/infrastructure/database/schema/users.ts`
- `src/infrastructure/database/schema/sessions.ts`
- `src/infrastructure/database/schema/password-reset-tokens.ts`

## 8. Test

- Unit test validasi service: register tanpa email/phone, forgot password email tidak dikenal, reset token tidak valid, logout tanpa token.
- Unit test util: format token, hash SHA-256, family id.
- Unit test guard: `JwtAuthGuard`, `RolesGuard`.
- Belum ada e2e test untuk alur auth lengkap.
