# Bruno Collection — Pintara Server

Koleksi request untuk API auth dan users (Fase 1).

## Cara Pakai

1. Buka Bruno, pilih **Open Collection**, arahkan ke folder `docs/bruno`.
2. Pilih environment **Local** (`environments/Local.bru`), sesuaikan `baseUrl` dan kredensial admin jika perlu.
3. Aktifkan **Cookie Jar** di pengaturan Bruno agar cookie `refresh_token` otomatis terkirim saat request `Refresh Token` dan `Logout`.
4. Jalankan `auth/login.bru` memakai kredensial admin. Script post-response akan menyimpan `accessToken` dan `userId` ke variable environment/collection.
5. Request lain sudah memakai `Authorization: Bearer {{accessToken}}`.

## Urutan yang Disarankan

1. `auth/register-parent` — daftar akun wali murid (auto-login, menyimpan token).
2. `auth/login` — login admin/tutor/parent dengan email atau phone.
3. `auth/refresh` — rotasi refresh token; cookie harus terkirim.
4. `auth/me` — cek user yang sedang login.
5. `users/create-tutor` — admin membuat akun tutor; `tutorId`/`userId` tersimpan otomatis.
6. `users/create-parent` — admin membuat akun parent.
7. `users/list-users`, `users/get-user`, `users/update-status`, `users/reset-user-password`.
8. `auth/logout` — cabut sesi dan hapus cookie.
9. `auth/forgot-password` — kirim email reset; token reset muncul di log server (MailService masih stub).
10. `auth/reset-password` — isi `resetToken` dari log server lalu jalankan.

Catatan: register parent mendukung email dan/atau phone; contoh body hanya memakai email. Tambahkan field `phone` (format `+628123456789` atau angka 8–15 digit) bila diperlukan.
