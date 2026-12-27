import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { backupDatabase } from '../db.js';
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
  fs.rmSync(backup.filePath, { force: true });
}

console.log('Database backup smoke test: PASS');
