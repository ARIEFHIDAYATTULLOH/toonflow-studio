# Production Validation Checklist

This checklist separates automated checks from account- and machine-specific acceptance tests. Do not mark a provider or restore test as passed until it has been performed on the intended Windows PC and the result has been observed.

## Safety rules

- Keep ToonFlow bound to `127.0.0.1`. Do not expose port `3456` to the LAN or internet.
- Never paste API keys, OAuth client secrets, access tokens, refresh tokens, cookies, or backup files into chat, GitHub issues, screenshots, or logs.
- Use a dedicated test channel/Page wherever possible. A successful connection test does not prove that publishing permissions are approved.
- Disable the schedule and autopilot while validating individual integrations.
- Keep a verified database backup before changing credentials or testing restore.
- The app's current Facebook Reels uploader finishes with `video_state=PUBLISHED`. Treat a Facebook upload as a public post, not a draft test.
- YouTube immediate upload is public. Do not use a production channel for an initial upload test unless public posting is intended.
- TikTok's default `INBOX_DRAFT` mode sends the video to the creator's TikTok inbox for review. Direct Post can publish, and `DIRECT_POST_PRIVATE` requests SELF_ONLY privacy.

## A. Target Windows PC baseline

Run these checks on the PC that will host ToonFlow:

1. Confirm Node.js 24 LTS (or the documented minimum), npm, FFmpeg, and FFprobe are installed.
2. Open PowerShell in the repository folder and run:

   ```powershell
   npm ci
   npm run build
   npm run test:db
   npm run test:pipeline
   ```

3. Confirm the pipeline test produces a valid MP4 and reports FFprobe verification success.
4. Start ToonFlow with `npm run dev` and confirm the UI loads from the local Vite address and the API is reachable at `http://127.0.0.1:3456`.
5. Confirm the server refuses a non-loopback HOST configuration. Do not try to make remote access work by setting HOST to `0.0.0.0`.

Record the date, Windows version, Node version, FFmpeg version, and PASS/FAIL for each check. Do not include secrets in the record.

## B. Database backup and restore drill

Perform the first restore drill against a disposable copy, not the only production database.

1. Stop ToonFlow cleanly.
2. Copy `data/toonflow.db` and the entire `data/backups/` folder to a separate test folder. Keep the original untouched.
3. Start ToonFlow against a disposable clone of the repository/data folder, or use a separate Windows user/profile and a copied working directory.
4. Create a manual backup from Settings → Backup Database. Confirm a new `toonflow-*.db` file appears.
5. Stop the app before running restore. Restore a known-good backup in the disposable environment:

   ```powershell
   npm run db:restore -- "data/backups/backup-file.db"
   ```

6. Start the app and verify projects, settings, schedule, affiliates, and publication history are present.
7. On the same Windows user profile, verify encrypted settings can still be read by the app. A database-only restore to a different Windows profile or PC will require reconnecting credentials because the DPAPI key is user-bound and is not included in database backups.
8. Confirm rendered media under `output/` and exports under `exports/` separately exist or have their own backup. SQLite backups do not include those folders.

Do not delete the original database or its backups until the disposable restore drill passes.

## C. YouTube OAuth and upload

1. In Google Cloud Console, confirm the OAuth consent configuration, enabled YouTube Data API, authorized test users (if the app is in testing), and the exact redirect URI:
   `http://localhost:3456/api/auth/youtube/callback`.
2. Enter the YouTube Client ID and Client Secret only in ToonFlow Settings. Save, then start OAuth from the app.
3. Confirm the callback reports the expected channel title and Settings shows YouTube connected.
4. Restart ToonFlow and confirm the connection remains present without exposing any token in the UI or `GET /api/settings`.
5. Confirm the token refresh path while using an account with a valid refresh token. Do not manually edit the SQLite token values.
6. For upload acceptance, use a dedicated test channel or explicitly approve a public test post. The current immediate YouTube upload path sets `privacyStatus=public`; avoid triggering it on a production channel unintentionally.
7. Confirm the resulting video ID/URL, playback, title, description, audio, aspect ratio, and publication log.

## D. TikTok OAuth and delivery

1. In TikTok Developer Portal, confirm Login Kit / Content Posting API configuration, approved scopes, and exact redirect URI:
   `http://localhost:3456/api/auth/tiktok/callback`.
2. Keep the post mode at `INBOX_DRAFT` for the first test. Enter Client Key and Client Secret only in ToonFlow Settings and complete OAuth.
3. Confirm the expected username appears and Settings reports TikTok connected.
4. Send a short test video. Confirm the API reports a delivery state and the creator can find the draft/inbox notification in the TikTok mobile app.
5. Do not switch to `DIRECT_POST` until TikTok has approved the app for the required production scopes and the account is ready for public posting. `DIRECT_POST_PRIVATE` requests SELF_ONLY privacy but still requires the applicable TikTok permissions and review.
6. Record the publish ID and final state, but never record the access token.

## E. Facebook Page connection and Reels publishing

1. Confirm the Meta app, Page role, required Page permissions, and Page access token are valid for the intended Page.
2. Enter Page ID and Page Access Token only in ToonFlow Settings, then use the Facebook connection test.
3. Confirm the Page name is returned and Settings shows Facebook connected.
4. The connection test is a read-only Page lookup. It does not prove Reels publishing permission.
5. The current Reels uploader explicitly finishes with `video_state=PUBLISHED`. Only run an upload test against a dedicated test Page or when a public test Reel is approved.
6. Confirm the Reel URL, playback, caption, and publication log.

## F. Go-live gate

Enable scheduled production or public publishing only after all applicable items below are checked:

- [ ] Target Windows PC build, database test, and full local pipeline test pass.
- [ ] Disposable restore drill passes and media folders have a separate backup plan.
- [ ] YouTube OAuth reconnect and an intentionally approved upload test pass.
- [ ] TikTok OAuth reconnect and Inbox Draft delivery pass; Direct Post is separately approved before use.
- [ ] Facebook Page read-only connection test passes; a public Reels test is explicitly approved.
- [ ] Schedule and autopilot are configured only after individual tests pass.
- [ ] The operator knows how to stop the app and restore a known-good database backup.

A GitHub Actions PASS is not a substitute for these acceptance tests. Record each result as PASS, FAIL, or NOT RUN, with date and non-secret evidence.
