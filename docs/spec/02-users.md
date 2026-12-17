# 02 — Pengelolaan Akun

**Status:** Implemented
**Fase:** 1
**Kode:** `src/modules/users`

## 1. Ruang Lingkup

- Admin membuat akun untuk semua role (`ADMIN`, `TUTOR`, `PARENT`).
- Admin melihat daftar dan detail akun.
- Admin mengubah status akun (`ACTIVE`/`SUSPENDED`) dan mereset password akun.
- Seed akun admin awal.

Tidak termasuk saat ini: ubah nama/email/phone, hapus akun, dan pengelolaan profil tutor (lihat modul Profil Tutor).

## 2. Otorisasi

Seluruh endpoint `/users` membutuhkan:

1. Access token valid (melewati `JwtAuthGuard`).
2. Role `ADMIN` (`@Roles('ADMIN')`).

Error: `401` jika belum/tidak terautentikasi, `403` jika role selain `ADMIN`.

## 3. Endpoint

### `POST /users`

- Akses: `ADMIN`.
- Body (`CreateUserDto`):
  - `name`: string, 2–120, di-trim.
  - `email`: opsional, email valid, maks 255, di-trim lowercase.
  - `phone`: opsional, string pola `^\+?[0-9]{8,15}$`, di-trim.
  - `password`: string, 8–72 karakter.
  - `role`: salah satu `ADMIN`, `TUTOR`, `PARENT`.
- Aturan:
  - Minimal salah satu dari `email` atau `phone` wajib ada; jika keduanya kosong → `400` `Email atau nomor telepon wajib diisi`.
  - Cek duplikasi email/phone sebelum insert; jika ada → `409` `Email atau nomor telepon sudah terdaftar`.
  - Pelanggaran unique constraint database (kode `23505`) juga dipetakan ke `409`.
  - Password di-hash Argon2id; status awal selalu `ACTIVE`.
  - `email` kosong disimpan `NULL`; `phone` kosong disimpan `NULL`.
- Response `201`: `PublicUser`.
- Error: `400`, `401`, `403`, `409`.

### `GET /users`

- Akses: `ADMIN`.
- Query (`ListUsersQueryDto`, turunan `ListQueryDto`):

| Parameter | Tipe | Default | Aturan |
| --- | --- | --- | --- |
| `page` | integer | 1 | Minimal 1 |
| `limit` | integer | 20 | 1–100 |
| `search` | string | — | Pencarian `ILIKE` pada `name`, `email`, `phone`; karakter `%`, `_`, `\` di-escape |
| `role` | enum | — | `ADMIN`, `TUTOR`, `PARENT` |
| `status` | enum | — | `ACTIVE`, `SUSPENDED` |
| `sortBy` | string | `createdAt` | Kolom diizinkan: `name`, `email`, `phone`, `role`, `status`, `createdAt`, `updatedAt` |
| `sortOrder` | `asc`/`desc` | `desc` untuk default; `asc` jika `sortBy` diisi tanpa `sortOrder` | |

- Filter `role` dan `status` digabung dengan `AND`; `search` digabung dengan `AND`.
- `sortBy` tidak valid → `400` dengan daftar kolom yang diizinkan.
- Response `200`:
  ```json
  {
    "data": [ /* PublicUser */ ],
    "total": 1,
    "page": 1,
    "limit": 20,
    "totalPages": 1
  }
  ```

### `GET /users/:id`

- Akses: `ADMIN`.
- Param `id`: UUID (divalidasi `ParseUUIDPipe`; format salah → `400`).
- Response `200`: `PublicUser`.
- Error: `400`, `401`, `403`, `404` `Akun tidak ditemukan`.

### `PATCH /users/:id/status`

- Akses: `ADMIN`.
- Body (`UpdateUserStatusDto`): `status` wajib `ACTIVE` atau `SUSPENDED`.
- Perilaku (dalam transaksi):
  1. Pastikan user ada; jika tidak → `404`.
  2. Update `status` dan `updated_at = now`.
  3. Jika status baru `SUSPENDED`:
     - Naikkan `token_version = token_version + 1`.
     - Revoke semua sesi aktif user (`revoked_at = now`).
  4. Kembalikan `PublicUser` terbaru.
- Response `200`: `PublicUser`.
- Catatan: mengubah kembali ke `ACTIVE` tidak memulihkan sesi yang sudah direvokasi; user harus login ulang.
- Error: `400`, `401`, `403`, `404`.

### `PATCH /users/:id/password`

- Akses: `ADMIN`.
- Body (`ResetUserPasswordDto`): `newPassword` wajib, 8–72 karakter.
- Perilaku (dalam transaksi):
  1. Pastikan user ada; jika tidak → `404`.
  2. Hash password baru dengan Argon2id.
  3. Update `password_hash`, `token_version = token_version + 1`, `updated_at = now`.
  4. Revoke semua sesi aktif user.
  5. Tidak mengubah token reset password yang sedang aktif.
- Response `200`: `{ "message": "Password akun berhasil direset" }`.
- Error: `400`, `401`, `403`, `404`.

## 4. Bentuk `PublicUser`

```ts
{
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  role: 'ADMIN' | 'TUTOR' | 'PARENT';
  status: 'ACTIVE' | 'SUSPENDED';
  createdAt: Date;
  updatedAt: Date;
}
```

`passwordHash` dan `tokenVersion` tidak pernah dikembalikan API.

## 5. Seed Admin

- Perintah: `bun run db:seed` (`src/infrastructure/database/seed.ts`).
- Environment:
  - `ADMIN_NAME` (default `Admin`)
  - `ADMIN_EMAIL` dan/atau `ADMIN_PHONE` (minimal salah satu)
  - `ADMIN_PASSWORD` (wajib)
- Jika email/phone sudah terdaftar, seed dilewati tanpa error.
- Admin dibuat dengan `role = ADMIN`, `status = ACTIVE`, password Argon2id.

## 6. File Implementasi

- `src/modules/users/users.controller.ts`
- `src/modules/users/users.service.ts`
- `src/modules/users/users.module.ts`
- `src/modules/users/dto/*.ts`
- `src/common/query/list-query.ts`
- `src/common/dto/list-query.dto.ts`
- `src/common/dto/pagination-query.dto.ts`
- `src/common/dto/public-user.dto.ts`
- `src/common/interfaces/public-user.interface.ts`
- `src/infrastructure/database/seed.ts`

## 7. Catatan Perbedaan dengan PRD

- `POST /auth/register` mewajibkan email **dan** phone, sedangkan login dan `POST /users` cukup salah satu. Perilaku ini sengaja dipertahankan sesuai keputusan implementasi saat ini.
- Endpoint list/detail/edit profil tutor akan berada di modul Profil Tutor, bukan di modul Users.
