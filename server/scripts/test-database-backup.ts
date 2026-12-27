import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { BACKUP_DIR, backupDatabase, closeDatabase } from '../db.js';
import { decryptSecret, encryptSecret } from '../services/secretStore.js';

// Exercise the one-time legacy Facebook cleanup in an isolated temporary data directory.
const migrationRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'toonflow-facebook-migration-'));
const dbModuleUrl = pathToFileURL(path.join(process.cwd(), 'server', 'db.ts')).href;
const migrationScript = `
  import fs from 'node:fs';
  import path from 'node:path';
  import { DatabaseSync } from 'node:sqlite';
  process.chdir(${JSON.stringify(migrationRoot)});
  fs.mkdirSync(path.join(process.cwd(), 'data'), { recursive: true });
  const dbPath = path.join(process.cwd(), 'data', 'toonflow.db');
  const seed = new DatabaseSync(dbPath);
  seed.exec("CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL); CREATE TABLE schedules (id INTEGER PRIMARY KEY CHECK (id = 1), config TEXT NOT NULL); CREATE TABLE publish_logs (id TEXT PRIMARY KEY, project_id TEXT NOT NULL, project_title TEXT NOT NULL, platform TEXT NOT NULL, status TEXT NOT NULL, remote_id TEXT, remote_url TEXT, message TEXT NOT NULL, scheduled_for TEXT, published_at TEXT NOT NULL);");
  const setting = seed.prepare('INSERT INTO settings (key, value) VALUES (?, ?)');
  setting.run('facebookPageId', JSON.stringify('legacy-page'));
  setting.run('facebookPageAccessToken', JSON.stringify('legacy-token'));
  setting.run('facebookPageName', JSON.stringify('legacy-name'));
  setting.run('youtubeClientId', JSON.stringify('keep-this-setting'));
  seed.prepare('INSERT INTO schedules (id, config) VALUES (1, ?)').run(JSON.stringify({ youtubeTime: '17:00', facebookTime: '19:00', autoPublishPlatforms: ['youtube', 'facebook', 'tiktok', 'export'] }));
  seed.prepare('INSERT INTO publish_logs (id, project_id, project_title, platform, status, message, published_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run('old-log', 'project-1', 'Historical post', 'facebook', 'published', 'Keep historical log', new Date().toISOString());
  seed.close();
  await import(${JSON.stringify(dbModuleUrl)});
  const check = new DatabaseSync(dbPath, { readOnly: true });
  const remainingFacebookSettings = check.prepare("SELECT count(*) AS count FROM settings WHERE key IN ('facebookPageId', 'facebookPageAccessToken', 'facebookPageName')").get().count;
  if (remainingFacebookSettings !== 0) throw new Error('Legacy Facebook credentials were not removed');
  const preservedSetting = check.prepare("SELECT value FROM settings WHERE key = 'youtubeClientId'").get();
  if (!preservedSetting || JSON.parse(preservedSetting.value) !== 'keep-this-setting') throw new Error('Unrelated settings were not preserved');
  const schedule = JSON.parse(check.prepare('SELECT config FROM schedules WHERE id = 1').get().config);
  if ('facebookTime' in schedule) throw new Error('Legacy Facebook schedule field was not removed');
  if (JSON.stringify(schedule.autoPublishPlatforms) !== JSON.stringify(['youtube', 'tiktok', 'export'])) throw new Error('Active platform list was not cleaned correctly');
  const historicalLogs = check.prepare("SELECT count(*) AS count FROM publish_logs WHERE id = 'old-log' AND platform = 'facebook'").get().count;
  if (historicalLogs !== 1) throw new Error('Historical Facebook publication log was not preserved');
  check.close();
`;
const migration = spawnSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', migrationScript], {
  cwd: process.cwd(),
  encoding: 'utf8',
  windowsHide: true,
});
try {
  assert.equal(
    migration.status,
    0,
    `legacy Facebook migration should pass. stdout: ${migration.stdout}\\nstderr: ${migration.stderr}`
  );
} finally {
  fs.rmSync(migrationRoot, { recursive: true, force: true });
}

const testSecret = 'toonflow-secret-store-smoke-test';
const encrypted = encryptSecret(testSecret);
assert.notEqual(encrypted, testSecret, 'secret should not be stored as plaintext');
assert.equal(decryptSecret(encrypted), testSecret, 'secret should decrypt to its original value');

const backup = backupDatabase();
assert.ok(fs.existsSync(backup.filePath), 'backup file should exist');
assert.match(backup.fileName, /^toonflow-.*\\.db$/);

const verification = new DatabaseSync(backup.filePath, { readOnly: true });
try {
  const result = verification.prepare('PRAGMA integrity_check').get() as { integrity_check?: string } | undefined;
  assert.equal(result?.integrity_check, 'ok', 'backup should pass SQLite integrity_check');
} finally {
  verification.close();
}

closeDatabase();
const relativeBackupPath = path.relative(process.cwd(), backup.filePath);
const restore = spawnSync(process.execPath, [
  '--import',
  'tsx',
  'server/scripts/restore-database.ts',
  relativeBackupPath,
], { encoding: 'utf8', windowsHide: true });

assert.equal(
  restore.status,
  0,
  `restore command should succeed. stdout: ${restore.stdout}\\nstderr: ${restore.stderr}`
);

const restoredDbPath = path.join(process.cwd(), 'data', 'toonflow.db');
const restored = new DatabaseSync(restoredDbPath, { readOnly: true });
try {
  const result = restored.prepare('PRAGMA integrity_check').get() as { integrity_check?: string } | undefined;
  assert.equal(result?.integrity_check, 'ok', 'restored database should pass SQLite integrity_check');
} finally {
  restored.close();
}

fs.rmSync(backup.filePath, { force: true });
for (const name of fs.readdirSync(BACKUP_DIR)) {
  if (name.startsWith('toonflow-pre-restore-')) fs.rmSync(path.join(BACKUP_DIR, name), { force: true });
}

console.log('Facebook migration, database backup/restore, and secret encryption smoke tests: PASS');
