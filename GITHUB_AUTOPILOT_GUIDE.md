# 🚀 Panduan Autopilot 24 Jam Gratis di GitHub Actions (Tanpa PC Menyala)

Dengan **GitHub Actions**, komputer Anda bisa **mati total 24 jam**. Server Linux gratis milik GitHub akan menyala otomatis setiap hari, membuat video kartun `1080×1920` 30fps (>60 detik), menyimpannya ke *Artifacts*, dan langsung mengunggah ke **YouTube Shorts**, **TikTok**, serta **Facebook Reels**.

- **Kuota Gratis (Repo Private):** 2.000 menit/bulan.
- **Pemakaian:** ~2–3 menit/video × 30 hari = **~75 menit/bulan (100% GRATIS)**.

---

## Langkah 1: Buat Repository Private di GitHub
1. Login ke [github.com](https://github.com) → klik **New repository**.
2. Beri nama misalnya `toonflow-studio`.
3. Pilih **Private** (wajib agar aman) → klik **Create repository**.

## Langkah 2: Upload Project `E:\toonflow-studio` ke GitHub
Buka PowerShell di Windows lalu jalankan:
```powershell
cd E:\toonflow-studio
git init
git add .
git commit -m "Initial commit ToonFlow Studio + GitHub Actions"
git branch -M main
git remote add origin https://github.com/USERNAME_ANDA/toonflow-studio.git
git push -u origin main
```
*(Tenang: file database lokal `data/toonflow.db`, `node_modules`, `output`, dan `exports` sudah otomatis diabaikan oleh `.gitignore`.)*

## Langkah 3: Isi GitHub Secrets (Kredensial Aman)
1. Buka repo GitHub Anda → **Settings** → **Secrets and variables** → **Actions**.
2. Klik **New repository secret** dan tambahkan secret berikut sesuai kebutuhan:

### Wajib / Identitas & Affiliate
| Nama Secret | Contoh Nilai |
| --- | --- |
| `CHANNEL_HANDLE` | `@NamaChannelAnda` |
| `AFFILIATE_NAME` | `Paket Probiotik Minapadi` |
| `AFFILIATE_URL` | `https://s.shopee.co.id/xxxx` |
| `AFFILIATE_CTA` | `Rekomendasi produk cek link di sini:` |

### YouTube Shorts (Auto-Upload Resmi)
*(Ambil `Refresh Token` sekali saja lewat tombol Hubungkan YouTube di dashboard lokal `http://localhost:3456` → Koneksi & Pengaturan → klik tombol **Salin Template GitHub Secrets**.)*
| Nama Secret | Keterangan |
| --- | --- |
| `YOUTUBE_CLIENT_ID` | Dari Google Cloud Console |
| `YOUTUBE_CLIENT_SECRET` | Dari Google Cloud Console |
| `YOUTUBE_REFRESH_TOKEN` | Refresh token dari dashboard lokal |

### TikTok (Auto-Upload Resmi)
| Nama Secret | Keterangan |
| --- | --- |
| `TIKTOK_CLIENT_KEY` | Dari TikTok Developers |
| `TIKTOK_CLIENT_SECRET` | Dari TikTok Developers |
| `TIKTOK_ACCESS_TOKEN` | Access token awal |
| `TIKTOK_REFRESH_TOKEN` | Refresh token dari dashboard lokal |
| `TIKTOK_POST_MODE` | `INBOX_DRAFT` (sebelum audit) atau `DIRECT_POST` |

### Facebook Page Reels (Auto-Upload Resmi)
| Nama Secret | Keterangan |
| --- | --- |
| `FACEBOOK_PAGE_ID` | ID Halaman Facebook |
| `FACEBOOK_PAGE_ACCESS_TOKEN` | Long-lived Page Access Token |

### AI & Suara Opsional (Kosongkan jika mau 100% gratis lokal + Edge TTS)
- `TEXT_PROVIDER`: `local` / `gemini` / `openai`
- `GEMINI_API_KEY` / `OPENAI_API_KEY`
- `BG_PROVIDER`: `procedural` / `pollinations` / `gemini` / `openai`
- `TTS_PROVIDER`: `edge` / `openai` / `elevenlabs`
- `TTS_VOICE`: `id-ID-ArdiNeural` atau `id-ID-GadisNeural`
- `ELEVENLABS_API_KEY` & `ELEVENLABS_VOICE_ID`

---

## Langkah 4: Tes Dry-Run Pertama (Dari Browser / HP!)
1. Buka tab **Actions** di repository GitHub Anda.
2. Pilih workflow **ToonFlow Daily Autopilot**.
3. Klik **Run workflow** → pilih `dry_run: true` → **Run workflow**.
4. Tunggu ~2 menit hingga hijau ✅.
5. Buka hasil run → scroll ke bawah ke bagian **Artifacts** → unduh **`toonflow-export-...`** untuk mengecek `video.mp4`, `thumbnail.png`, dan caption siap pakai!

---

## Langkah 5: Mengubah Jam Upload Otomatis (WIB → UTC)
Buka file `.github/workflows/daily-autopilot.yml` dan ubah baris `cron`:
- `0 10 * * *` = **17:00 WIB** (default)
- `30 11 * * *` = **18:30 WIB**
- `30 12 * * *` = **19:30 WIB**
*(Rumus: `Jam UTC = Jam WIB - 7`)*

> **Catatan:** GitHub Actions menyimpan riwayat topik terpakai di `data/ci-topic-history.json` secara otomatis setiap kali selesai berjalan agar video besok tidak pernah duplikat!
