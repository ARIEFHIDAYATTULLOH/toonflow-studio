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

function main(): void {
  const input = process.argv[2];
  if (!input) {
    throw new Error('Gunakan: npm run db:restore -- "data/backups/nama-backup.db"');
  }
  const backupPath = path.resolve(ROOT, input);
  const backupRoot = path.resolve(BACKUP_DIR) + path.sep;
  if (!backupPath.startsWith(backupRoot) || !backupPath.endsWith('.db') || !fs.existsSync(backupPath)) {
    throw new Error('File backup harus berupa .db yang berada di dalam folder data/backups.');
  }
  if (fs.existsSync(DB_PATH + '-wal') || fs.existsSync(DB_PATH + '-shm')) {
    throw new Error('Terdeteksi file WAL/SHM. Pastikan ToonFlow Studio sudah benar-benar berhenti sebelum restore.');
  }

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
  if (fs.existsSync(DB_PATH)) fs.copyFileSync(DB_PATH, safetyPath);
  fs.copyFileSync(backupPath, tempPath);

  try {
    if (fs.existsSync(DB_PATH)) fs.renameSync(DB_PATH, DB_PATH + '.restore-old');
    fs.renameSync(tempPath, DB_PATH);
    fs.rmSync(DB_PATH + '.restore-old', { force: true });
  } catch (error) {
    if (!fs.existsSync(DB_PATH) && fs.existsSync(DB_PATH + '.restore-old')) {
      fs.renameSync(DB_PATH + '.restore-old', DB_PATH);
    }
    fs.rmSync(tempPath, { force: true });
    throw error;
  }

  assertHealthy(DB_PATH);
  console.log(`Restore selesai. Database aktif: ${DB_PATH}`);
  if (fs.existsSync(safetyPath)) console.log(`Snapshot sebelum restore: ${safetyPath}`);
}

main();
