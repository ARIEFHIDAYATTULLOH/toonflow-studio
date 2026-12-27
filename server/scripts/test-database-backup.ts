import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { backupDatabase } from '../db.js';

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
