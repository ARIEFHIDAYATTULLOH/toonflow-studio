# Security and local deployment

## Network exposure
- The application binds to `127.0.0.1` by default and now rejects non-loopback `HOST` values.
- Do not expose port `3456` directly to the internet or your LAN. Remote access requires a separately reviewed authenticated reverse-proxy design, including protected media delivery.
- CORS is restricted to configured origins and the local Vite/production origins.
- The request gate checks the Host header and browser Origin/Fetch Metadata to reduce DNS-rebinding and cross-site request risks. OAuth provider callback navigations are explicitly exempted from the Fetch Metadata check.
- Expensive render, publish, autopilot, OAuth-start, Facebook test, and comment-reply endpoints have in-memory rate limits.

## Secrets
- Settings responses deliberately redact API keys, OAuth client secrets, access tokens, refresh tokens, and Facebook page tokens.
- An empty secret field on save means keep the existing secret. To rotate a secret, enter the new value.
- GitHub Actions secrets must be entered directly in GitHub repository Settings → Secrets and variables → Actions. ToonFlow does not reveal saved secrets for copying.
- Existing credentials remain in the local SQLite database. Restrict access to the Windows user account and back up `data/toonflow.db` securely.

## OAuth
YouTube and TikTok OAuth use random, expiring, one-time state values. TikTok PKCE verifiers are associated with their corresponding state, so parallel connection attempts cannot overwrite one another.

## Operational safeguards
- Project output deletion is constrained to a resolved child directory of `output/`.
- OAuth callback values are HTML-escaped before rendering.
- Settings writes reject unexpected value types and oversized strings.

## Before production
Run `npm ci`, `npm run build`, and `npm run test:pipeline` on the target Windows machine. Test OAuth reconnection, render, export, and each platform in dry-run/private mode before enabling automatic public publishing. Keep database backups before upgrades.
