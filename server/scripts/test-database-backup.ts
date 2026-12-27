import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { BACKUP_DIR, backupDatabase, closeDatabase } from '../db.js';
import { decryptSecret, encryptSecret } from '../services/secretStore.js';

const testSecret = 'toonflow-secret-store-smoke-test';
const encrypted = encryptSecret(testSecret);
assert.notEqual(encrypted, testSecret, 'secret should not be stored as plaintext');
assert.equal(decryptSecret(encrypted), testSecret, 'secret should decrypt to its original value');

const backup = backupDatabase();
assert.ok(fs.existsSync(backup.filePath), 'backup file should exist');
assert.match(backup.fileName, /^toonflow-.*\.db$/);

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
  `restore command should succeed. stdout: ${restore.stdout}\nstderr: ${restore.stderr}`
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

console.log('Database backup, restore, and secret encryption smoke tests: PASS');
