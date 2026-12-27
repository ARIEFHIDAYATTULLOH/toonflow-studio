# ToonFlow Studio

Local-first video production studio for creating, rendering, scheduling, and publishing short-form educational videos.

## Requirements

- Node.js 22.13+ (Node.js 24 LTS recommended)
- npm
- FFmpeg available on PATH for video inspection and the end-to-end pipeline check
- Windows 10/11 recommended for the current desktop workflow

## Run locally

```powershell
npm ci
npm run dev
```

Open the Vite URL printed in the terminal (normally `http://localhost:5173`). The API runs locally on `http://127.0.0.1:3456`.

For a production build:

```powershell
npm run build
npm start
```

The server intentionally binds to loopback only. Do not set `HOST=0.0.0.0` and do not expose port 3456 to a LAN or the internet. The current app is designed as a single-user local application and does not provide multi-user authentication.

## Main workflows

- Create a video project from a local topic or configured AI provider.
- Render the video and thumbnail.
- Export a publishing bundle.
- Connect supported YouTube and TikTok accounts through OAuth; Facebook Page credentials can be tested in Settings.
- Configure scheduled production and publishing in the Schedule view.
- Inspect projects, publication logs, analytics, and affiliate links from the app.

Publishing permissions, platform review, account eligibility, API quotas, and content policies are controlled by the respective platforms. Test with private/draft publishing before enabling public automatic publishing.

## Configuration

Open Settings to configure the channel identity, AI provider, voice, platform credentials, and OAuth connections. Secret fields are write-only in the interface: the app reports whether a secret is stored but never sends the saved value back to the browser. Credentials are encrypted at rest with AES-256-GCM; Windows protects the encryption key using the current Windows user's DPAPI. Leaving a secret input blank preserves its existing value. Moving the database to another Windows user or PC requires reconnecting platform accounts and entering API keys again.

The default OAuth callback URLs use port 3456:

- YouTube: `http://localhost:3456/api/auth/youtube/callback`
- TikTok: `http://localhost:3456/api/auth/tiktok/callback`

Register the exact callback URL in each provider's developer console. The app uses short-lived one-time OAuth state; TikTok also uses PKCE.

## Database backups

ToonFlow stores application data in `data/toonflow.db`. A verified backup runs daily at 02:15 Asia/Jakarta and keeps 30 days of automatic backups in `data/backups/`. The Settings page also has a **Backup Sekarang** action.

Read [Backup and Restore](docs/BACKUP-RESTORE.md) before restoring a database. Backups contain credentials and must remain private. Rendered files in `output/` and exports in `exports/` are not included in the SQLite backup.

## Validation

```powershell
npm run build
npm run test:db
npm run test:pipeline
```

The pipeline smoke test creates a two-scene local sample, renders a short video, exports a bundle, checks it with FFprobe, and extracts frames for visual inspection. For a full-length run, set `$env:TOONFLOW_FULL_PIPELINE_TEST='1'` in PowerShell before running `npm run test:pipeline`. Run both on the target Windows PC before relying on the renderer.

## Security and operations

Read [SECURITY.md](SECURITY.md) before deployment. The app is loopback-only, restricts browser origins and Host headers, redacts credentials from settings responses, validates important inputs, and rate-limits expensive local operations.

Remote or multi-user access is not supported by this build. It requires a separately designed authentication and media-delivery layer.
