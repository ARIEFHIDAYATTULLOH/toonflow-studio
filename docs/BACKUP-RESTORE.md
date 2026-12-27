# ToonFlow Studio: Backup and Restore

## Automatic backup

- While the ToonFlow server is running, it creates a verified SQLite backup every day at **02:15 Asia/Jakarta**. If the PC is off or the application is closed at that time, the scheduled backup does not run retroactively.
- Automatic backup is independent of the video autopilot enabled/disabled setting.
- Backups are stored in `data/backups/`.
- Backup files in this folder older than 30 days are removed after a successful new automatic backup. This includes automatic, manual, and pre-restore snapshots.
- Each backup is checked with SQLite `PRAGMA integrity_check` before it is kept.

Keep the Windows account and `data/backups/` folder private. A database backup contains application settings and connected-platform credentials, with secret values encrypted at rest. On Windows, the encryption key is protected by DPAPI and remains on the same Windows user profile. Do not upload backups to public storage or commit them to Git.

## Manual backup

The **Backup Sekarang** button in Settings can create a backup while ToonFlow is running. For a command-line backup, stop ToonFlow Studio first, then run:

```powershell
npm run db:backup
```

The script checkpoints SQLite WAL, copies the database, and verifies the resulting file.

## Restore

1. Stop ToonFlow Studio and make sure no second ToonFlow process is running.
2. Confirm the selected backup is inside `data/backups/`.
3. Run:

```powershell
npm run db:restore -- "data/backups/toonflow-YYYY-MM-DDTHH-MM-SS-sssZ.db"
```

4. Start ToonFlow Studio and verify projects, settings, schedules, and publish history.

The restore script refuses to proceed when SQLite WAL/SHM files indicate the application may still be running. It validates the selected backup, creates a pre-restore safety copy of the current database, installs the backup through a temporary file, and checks the restored database again. Restore on the same Windows user profile to retain access to encrypted credentials. Moving the database to another Windows account or PC requires reconnecting platform accounts and entering API keys again; the DPAPI key is intentionally not included in backups.

## Important limitations

- Automatic backups are local to the same computer and drive. They do not protect against drive failure, theft, ransomware, or loss of the whole PC. Copy selected backups periodically to an encrypted external drive or private cloud folder.
- Restore is deliberately a manual operation. Do not restore while the application is running.
- This is a database backup only. Rendered videos and exported bundles live in `output/` and `exports/`; back those folders up separately if they must be preserved.
