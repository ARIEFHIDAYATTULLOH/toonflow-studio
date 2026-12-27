import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const ROOT = process.cwd();
const DATA = path.join(ROOT, 'data');
const DB_PATH = path.join(DATA, 'toonflow.db');
const BACKUP_DIR = path.join(DATA, 'backups');

function assertHealthy(filePath: string): void {
  const database = new DatabaseSync(filePath, { readOnly: true });
  try {
    const result = database.prepare('PRAGMA integrity_check').get() as { integrity_check?: string } | undefined;
    if (result?.integrity_check !== 'ok') {
      throw new Error(`SQLite integrity_check gagal untuk ${filePath}`);
    }
  } finally {
    database.close();
  }
}

function resolveBackupPath(input: string): string {
  if (!fs.existsSync(BACKUP_DIR)) {
    throw new Error('Folder data/backups tidak ditemukan.');
  }

  const backupRoot = fs.realpathSync(BACKUP_DIR);
  const requestedPath = path.resolve(ROOT, input);
  if (!requestedPath.endsWith('.db') || !fs.existsSync(requestedPath)) {
    throw new Error('File backup harus berupa file .db yang ada di dalam folder data/backups.');
  }

  // Resolve symlinks before checking containment so a link inside backups/
  // cannot be used to restore an arbitrary database from elsewhere.
  const backupPath = fs.realpathSync(requestedPath);
  const relative = path.relative(backupRoot, backupPath);
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative) || path.extname(backupPath).toLowerCase() !== '.db') {
    throw new Error('File backup harus berupa .db yang berada di dalam folder data/backups.');
  }
  return backupPath;
}

function main(): void {
  const input = process.argv[2];
  if (!input) {
    throw new Error('Gunakan: npm run db:restore -- "data/backups/nama-backup.db"');
  }
  const backupPath = resolveBackupPath(input);

  if (fs.existsSync(DB_PATH + '-wal') || fs.existsSync(DB_PATH + '-shm')) {
    throw new Error('Terdeteksi file WAL/SHM. Pastikan ToonFlow Studio sudah benar-benar berhenti sebelum restore.');
  }

  // Validate the source before touching the current database.
  assertHealthy(backupPath);
  fs.mkdirSync(DATA, { recursive: true });
  fs.mkdirSync(BACKUP_DIR, { recursive: true });

  if (fs.existsSync(DB_PATH)) {
    const current = new DatabaseSync(DB_PATH);
    try {
      const result = current.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get() as { busy?: number } | undefined;
      if (result?.busy) throw new Error('Database aktif atau terkunci. Tutup semua proses ToonFlow sebelum restore.');
    } finally {
      current.close();
    }
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const safetyPath = path.join(BACKUP_DIR, `toonflow-pre-restore-${stamp}.db`);
  const tempPath = DB_PATH + '.restore-tmp';
  const oldPath = DB_PATH + '.restore-old';
  const hadCurrentDatabase = fs.existsSync(DB_PATH);

  if (hadCurrentDatabase) {
    fs.copyFileSync(DB_PATH, safetyPath);
    assertHealthy(safetyPath);
  }

  let originalMoved = false;
  let newDatabasePromoted = false;
  try {
    fs.copyFileSync(backupPath, tempPath);
    // Validate the exact file that will be promoted, not just the source.
    assertHealthy(tempPath);

    if (fs.existsSync(oldPath)) {
      throw new Error(`Ditemukan file pemulihan lama: ${oldPath}. Periksa secara manual sebelum melanjutkan.`);
    }

    if (hadCurrentDatabase) {
      fs.renameSync(DB_PATH, oldPath);
      originalMoved = true;
    }
    fs.renameSync(tempPath, DB_PATH);
    newDatabasePromoted = true;

    // Keep the previous database until the promoted database passes integrity_check.
    assertHealthy(DB_PATH);
  } catch (error) {
    try {
      if (newDatabasePromoted && fs.existsSync(DB_PATH)) fs.rmSync(DB_PATH, { force: true });
      if (originalMoved && fs.existsSync(oldPath)) fs.renameSync(oldPath, DB_PATH);
    } catch (rollbackError) {
      throw new Error(
        `Restore gagal dan rollback otomatis juga gagal. Database lama mungkin masih tersedia di ${oldPath}. ${String(rollbackError)}`,
        { cause: error },
      );
    } finally {
      fs.rmSync(tempPath, { force: true });
    }
    throw error;
  }

  // Only discard the rollback copy after the restored database is verified.
  if (fs.existsSync(oldPath)) fs.rmSync(oldPath, { force: true });

  console.log(`Restore selesai. Database aktif: ${DB_PATH}`);
  if (fs.existsSync(safetyPath)) console.log(`Snapshot sebelum restore: ${safetyPath}`);
}

main();
