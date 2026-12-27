# 🚀 Panduan Lolos Audit TikTok Direct Post (100% Otomatis Publik Tanpa Disentuh)

Agar video **TikTok** otomatis **langsung tayang PUBLIK** setiap hari seperti YouTube (tanpa masuk tab 🔒 Privat atau notifikasi HP), TikTok mewajibkan 1× pengajuan **App Review / Audit** di tab **Production** pada [TikTok for Developers](https://developers.tiktok.com).

Semua file syaratnya (`PRIVACY.md` dan `TERMS.md`) **sudah saya buatkan di repo GitHub Anda!**

---

## 1. Isi Kolom Production (`ToonFlow Studio` — bukan Sandbox)
Buka https://developers.tiktok.com → Organization `ToonFlow Studio` → App `ToonFlow Studio` → pastikan sedang di tab **Production** (bukan Sandbox):

- **App icon (`1024×1024`):** upload ikon PNG/JPG 1024×1024
- **Category:** `Media & Entertainment`
- **Description:**
  ```text
  Personal tool that creates and publishes original Indonesian educational animated short videos to our own TikTok account.
  ```
- **Terms of Service URL:**
  `https://ariefhidayattulloh.github.io/toonflow-pages/terms.html`
- **Privacy Policy URL:**
  `https://ariefhidayattulloh.github.io/toonflow-pages/privacy.html`
- **Platforms:** centang **`Desktop`**
  - **Web/Desktop URL:** `https://ariefhidayattulloh.github.io/toonflow-pages/`
- **Products:** tambahkan **Login Kit** & **Content Posting API**
  - **Login Kit Redirect URI (Desktop):** `http://localhost:3456/api/auth/tiktok/callback`
  - **Content Posting API:** nyalakan toggle **`Direct Post`**
- **Scopes:** pastikan ada `user.info.basic`, `video.upload`, dan `video.publish`.
- **Catatan Penting Selama Menunggu Audit:** Jangan gunakan repo private untuk URL Terms/Privacy karena reviewer TikTok akan terkena 404. Selama audit belum disetujui, aplikasi sekarang otomatis fallback ke `INBOX_DRAFT` agar video tetap masuk ke Inbox TikTok tanpa error 403 (`unaudited_client_can_only_post_to_private_accounts`).

---

## 2. Teks Siap Salin untuk Kolom *"Explain how each product and scope works"*
Salin teks bahasa Inggris ini ke kotak App Review di TikTok Developers:

```text
ToonFlow Studio is a personal desktop video studio used exclusively by the app owner to create and publish original Indonesian educational 2D-on-3D animated short videos (65-80 seconds, agricultural/health/finance/science tips) directly to our own TikTok account.

1. Login Kit (user.info.basic): Used once by the creator inside our local dashboard (localhost:3456) to authorize their own TikTok account via OAuth 2.0 with PKCE and display the connected creator name.
2. Content Posting API (video.upload & video.publish): After rendering an original MP4 video with original narration and royalty-free background music, the app uploads the file via FILE_UPLOAD to TikTok. The creator can choose either Inbox Draft mode (video.upload) or Direct Post mode (video.publish) to publish directly with caption, hashtags, and privacy settings.
```

---

## 3. Rekam 1 Video Demo Singkat (~45–60 detik, MP4)
Rekam layar PC Anda (pakai Windows **`Win + G`** atau OBS):
1. Buka dashboard lokal **`http://localhost:3456`** → menu **Studio Video & Preview** (tunjukkan 1 video animasi original & tombol **Render HD MP4**).
2. Buka menu **Koneksi & Pengaturan** → klik **Hubungkan** di kartu **TikTok Content Posting API v2** → tunjukkan halaman **Authorize TikTok** → kembali ke halaman **✅ TikTok Berhasil Terhubung!**.
3. Tunjukkan 1 video yang berhasil terkirim/muncul di halaman profil TikTok Anda (**`@tech0aja`**).
4. Upload file MP4 rekaman tersebut di kotak **Demo video** → klik **Submit for review**!

---

## 4. Setelah Disetujui TikTok (Biasanya 2–7 Hari Kerja)
1. Salin **Client key** & **Client secret** dari tab **Production** (`awrhtnkb1z1jrjy4` + Production secret).
2. Buka **`http://localhost:3456`** → **Koneksi & Pengaturan** → ubah mode TikTok menjadi **`Mode: Direct Post Publik (sudah audit)`** → masukkan Production Key & Secret → klik **Hubungkan**.
3. Perbarui GitHub Secrets:
   - `TIKTOK_CLIENT_KEY` (Production)
   - `TIKTOK_CLIENT_SECRET` (Production)
   - `TIKTOK_ACCESS_TOKEN` (baru)
   - `TIKTOK_REFRESH_TOKEN` (baru)
   - `TIKTOK_POST_MODE` = **`DIRECT_POST`**

Mulai saat itu, **YouTube Shorts DAN TikTok** dua-duanya **100% langsung tayang PUBLIK 2× sehari (12:00 & 18:00 WIB) tanpa perlu disentuh sama sekali!**
