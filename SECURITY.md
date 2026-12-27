# Security and local deployment

## Network exposure
- The application binds to `127.0.0.1` by default and now rejects non-loopback `HOST` values.
- Do not expose port `3456` directly to the internet or your LAN. Remote access requires a separately reviewed authenticated reverse-proxy design, including protected media delivery.
- CORS is restricted to configured origins and the local Vite/production origins.
- The request gate checks the Host header and browser Origin/Fetch Metadata to reduce DNS-rebinding and cross-site request risks. OAuth provider callback navigations are explicitly exempted from the Fetch Metadata check.
- Expensive render, publish, autopilot, OAuth-start, Facebook test, manual backup, and comment-reply endpoints have in-memory rate limits.
- Responses include basic browser hardening headers. Settings responses use `Cache-Control: no-store`.

## Secrets
- API keys, OAuth client secrets, access tokens, refresh tokens, and Facebook page tokens are encrypted at rest with AES-256-GCM. On Windows, the random encryption key is protected with the current Windows user's DPAPI; on other operating systems, a local key file with restricted creation permissions is used.
- Existing plaintext credentials are transparently encrypted the first time settings are loaded. Settings responses deliberately redact all secret values.
- An empty secret field on save means keep the existing secret. To rotate a secret, enter the new value.
- GitHub Actions secrets must be entered directly in GitHub repository Settings → Secrets and variables → Actions. ToonFlow does not reveal saved secrets for copying.
- Encrypted credentials remain in the local SQLite database. Restrict access to the Windows user account and back up `data/toonflow.db` securely.
- The DPAPI key file is intentionally not copied into database backups. Restore on the same Windows user profile keeps the existing key. Moving a database to a different PC or Windows user requires reconnecting accounts and entering API keys again.
- Access-token expiry timestamps are stored. YouTube and TikTok access tokens are reused until near expiry and refreshed when possible. Older existing tokens without expiry metadata remain compatible and are refreshed when a refresh token is available.

## OAuth
YouTube and TikTok OAuth use random, expiring, one-time state values. TikTok PKCE verifiers are associated with their corresponding state, so parallel connection attempts cannot overwrite one another.

## Operational safeguards
- Project output deletion is constrained to a resolved child directory of `output/`.
- OAuth callback values are HTML-escaped before rendering.
- Settings writes reject unexpected value types and oversized strings.

## Database backup and recovery
- A verified database backup is scheduled daily at 02:15 Asia/Jakarta, independently of the video autopilot toggle.
- Automatic backup retention is 30 days. Manual backup is available in Settings → Backup Database or via `npm run db:backup` after stopping the app.
- Restore requires the app to be stopped and uses `npm run db:restore -- "data/backups/backup-file.db"`. The restore script verifies the backup and preserves a pre-restore copy.
- Database backups contain connected-platform credentials. Keep them private. Back up `output/` and `exports/` separately if rendered media must also be preserved.

## Before production
Run `npm ci`, `npm run build`, and `npm run test:pipeline` on the target Windows machine. Test OAuth reconnection, render, export, and each platform in dry-run/private mode before enabling automatic public publishing. Keep database backups before upgrades.
