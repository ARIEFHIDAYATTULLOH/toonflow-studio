import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const DATA = path.join(process.cwd(), 'data');
const DB_PATH = path.join(DATA, 'toonflow.db');
const BACKUP_DIR = path.join(DATA, 'backups');

function main(): void {
  if (!fs.existsSync(DB_PATH)) throw new Error('Database ToonFlow belum ditemukan.');
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const database = new DatabaseSync(DB_PATH);
  try {
    const checkpoint = database.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get() as { busy?: number } | undefined;
    if (checkpoint?.busy) throw new Error('Database sedang aktif/terkunci. Tutup ToonFlow sebelum backup manual.');
  } finally {
    database.close();
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const fileName = `toonflow-manual-${stamp}.db`;
  const destination = path.join(BACKUP_DIR, fileName);
  fs.copyFileSync(DB_PATH, destination);
  const check = new DatabaseSync(destination, { readOnly: true });
  try {
    const result = check.prepare('PRAGMA integrity_check').get() as { integrity_check?: string } | undefined;
    if (result?.integrity_check !== 'ok') {
      fs.rmSync(destination, { force: true });
      throw new Error('Backup gagal melewati pemeriksaan integritas SQLite.');
    }
  } finally {
    check.close();
  }
  console.log(`Backup berhasil: ${destination}`);
}

main();
