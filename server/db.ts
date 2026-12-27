import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { decryptSecret, encryptSecret, isEncryptedSecret } from './services/secretStore.js';
import type {
  AffiliateItem,
  AppSettings,
  NicheId,
  PublishLog,
  ScheduleConfig,
  VideoProject,
} from '../shared/types.js';

export const ROOT_DIR = process.cwd();
export const DATA_DIR = path.join(ROOT_DIR, 'data');
export const OUTPUT_DIR = path.join(ROOT_DIR, 'output');
export const EXPORTS_DIR = path.join(ROOT_DIR, 'exports');
export const BG_CACHE_DIR = path.join(DATA_DIR, 'bg_cache');

for (const dir of [DATA_DIR, OUTPUT_DIR, EXPORTS_DIR, BG_CACHE_DIR]) {
  fs.mkdirSync(dir, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'toonflow.db');
const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL;');

export const BACKUP_DIR = path.join(DATA_DIR, 'backups');
const BACKUP_RETENTION_DAYS = 30;

/**
 * Creates a consistent SQLite snapshot after checkpointing the WAL.
 * The application uses one synchronous SQLite connection on the event loop,
 * so no application write can interleave between checkpoint and file copy.
 */
export function backupDatabase(): { filePath: string; fileName: string } {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const checkpoint = db.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get() as
    | { busy?: number; log?: number; checkpointed?: number }
    | undefined;
  if (checkpoint?.busy) {
    throw new Error('Database sedang digunakan proses lain. Backup dibatalkan agar file tidak korup.');
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const fileName = `toonflow-${stamp}.db`;
  const filePath = path.join(BACKUP_DIR, fileName);
  fs.copyFileSync(DB_PATH, filePath);

  const verification = new DatabaseSync(filePath, { readOnly: true });
  try {
    const result = verification.prepare('PRAGMA integrity_check').get() as { integrity_check?: string } | undefined;
    if (result?.integrity_check !== 'ok') {
      fs.rmSync(filePath, { force: true });
      throw new Error('Verifikasi integritas backup gagal.');
    }
  } finally {
    verification.close();
  }

  const cutoff = Date.now() - BACKUP_RETENTION_DAYS * 24 * 60 * 60 * 1000;
  for (const name of fs.readdirSync(BACKUP_DIR)) {
    if (!/^toonflow-.*\.db$/.test(name)) continue;
    const candidate = path.join(BACKUP_DIR, name);
    try {
      if (fs.statSync(candidate).mtimeMs < cutoff) fs.rmSync(candidate, { force: true });
    } catch {
      // Ignore a backup that was removed by another maintenance process.
    }
  }
  return { filePath, fileName };
}

db.exec(`
  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS projects (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    slug TEXT NOT NULL,
    niche TEXT NOT NULL,
    hook_text TEXT NOT NULL,
    description TEXT NOT NULL,
    hashtags TEXT NOT NULL,
    cta_question TEXT NOT NULL,
    status TEXT NOT NULL,
    scenes TEXT NOT NULL,
    total_duration_sec REAL NOT NULL DEFAULT 0,
    video_path TEXT,
    thumbnail_path TEXT,
    export_dir TEXT,
    affiliate_id TEXT,
    last_error TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS topic_history (
    id TEXT PRIMARY KEY,
    niche TEXT NOT NULL,
    title TEXT NOT NULL,
    topic_key TEXT,
    project_id TEXT,
    used_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS schedules (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    config TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS publish_logs (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    project_title TEXT NOT NULL,
    platform TEXT NOT NULL,
    status TEXT NOT NULL,
    remote_id TEXT,
    remote_url TEXT,
    message TEXT NOT NULL,
    scheduled_for TEXT,
    published_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS affiliates (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    niche TEXT NOT NULL,
    url TEXT NOT NULL,
    cta_template TEXT NOT NULL,
    estimated_commission_rp INTEGER NOT NULL DEFAULT 5000,
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
  );
`);

export const DEFAULT_SETTINGS: AppSettings = {
  channelHandle: '@ToonFlowID',
  channelName: 'ToonFlow ID',
  targetDurationSec: 64,
  textProvider: 'local',
  geminiApiKey: '',
  openaiApiKey: '',
  bgProvider: 'procedural',
  ttsProvider: 'edge',
  ttsVoice: 'id-ID-ArdiNeural',
  ttsRate: '+12%',
  elevenlabsApiKey: '',
  elevenlabsVoiceId: 'pNInz6obpgDQGcFmaJgB',
  youtubeClientId: '',
  youtubeClientSecret: '',
  youtubeRedirectUri: 'http://localhost:3456/api/auth/youtube/callback',
  youtubeAccessToken: '',
  youtubeRefreshToken: '',
  youtubeAccessTokenExpiresAt: 0,
  youtubeChannelTitle: '',
  tiktokClientKey: '',
  tiktokClientSecret: '',
  tiktokRedirectUri: 'http://localhost:3456/api/auth/tiktok/callback',
  tiktokAccessToken: '',
  tiktokRefreshToken: '',
  tiktokAccessTokenExpiresAt: 0,
  tiktokPostMode: 'INBOX_DRAFT',
  tiktokUsername: '',
  enableBgm: true,
  bgmVolume: 0.16,
  enableSfx: true,
};

export const DEFAULT_SCHEDULE: ScheduleConfig = {
  enabled: false,
  youtubeTime: '17:00',
  tiktokTime: '18:30',
  timezone: 'Asia/Jakarta',
  videosPerDay: 2,
  nicheRotation: [
    'fakta_unik', // Sun
    'pertanian', // Mon
    'kesehatan', // Tue
    'keuangan', // Wed
    'fakta_unik', // Thu
    'pertanian', // Fri
    'kesehatan', // Sat
  ],
  autoPublishPlatforms: ['youtube', 'tiktok', 'export'],
};

function seedDefaults(): void {
  const existingSchedule = db.prepare('SELECT id FROM schedules WHERE id = 1').get();
  if (!existingSchedule) {
    db.prepare('INSERT INTO schedules (id, config) VALUES (1, ?)').run(JSON.stringify(DEFAULT_SCHEDULE));
  }

  // Remove retired Facebook integration credentials and schedule fields.
  db.prepare("DELETE FROM settings WHERE key IN ('facebookPageId', 'facebookPageAccessToken', 'facebookPageName')").run();
  const scheduleRow = db.prepare('SELECT config FROM schedules WHERE id = 1').get() as { config: string } | undefined;
  if (scheduleRow) {
    try {
      const config = JSON.parse(scheduleRow.config) as Record<string, unknown>;
      const { facebookTime: _retiredFacebookTime, ...cleanConfig } = config;
      if (Array.isArray(cleanConfig.autoPublishPlatforms)) {
        cleanConfig.autoPublishPlatforms = cleanConfig.autoPublishPlatforms.filter((platform) => platform !== 'facebook');
      }
      db.prepare('UPDATE schedules SET config = ? WHERE id = 1').run(JSON.stringify(cleanConfig));
    } catch {
      throw new Error('Konfigurasi jadwal ToonFlow tidak valid saat migrasi penghapusan Facebook.');
    }
  }
  const existingSettings = db.prepare('SELECT count(*) as c FROM settings').get() as { c: number };
  if (existingSettings.c === 0) {
    const stmt = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?)');
    for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) {
      stmt.run(k, JSON.stringify(v));
    }
  }

  const existingAff = db.prepare('SELECT count(*) as c FROM affiliates').get() as { c: number };
  if (existingAff.c === 0) {
    const now = new Date().toISOString();
    const defaults: Omit<AffiliateItem, 'createdAt'>[] = [
      {
        id: crypto.randomUUID(),
        name: 'Paket Probiotik & Pupuk Organik Minapadi',
        niche: 'pertanian',
        url: 'https://s.shopee.co.id/contoh-pertanian',
        ctaTemplate: 'Rekomendasi probiotik & perlengkapan tani hemat cek di sini:',
        estimatedCommissionRp: 8500,
        active: true,
      },
      {
        id: crypto.randomUUID(),
        name: 'Botol Infused Water & Buku Resep Sehat',
        niche: 'kesehatan',
        url: 'https://s.shopee.co.id/contoh-nutrisi',
        ctaTemplate: 'Alat dapur & panduan hidup sehat harian cek link:',
        estimatedCommissionRp: 6500,
        active: true,
      },
      {
        id: crypto.randomUUID(),
        name: 'Buku Catatan Keuangan UMKM Anti Boncos',
        niche: 'keuangan',
        url: 'https://s.shopee.co.id/contoh-umkm',
        ctaTemplate: 'Template pembukuan & buku bisnis pemula cek di sini:',
        estimatedCommissionRp: 12000,
        active: true,
      },
      {
        id: crypto.randomUUID(),
        name: 'Kit Eksperimen Sains Edukasi Keluarga',
        niche: 'fakta_unik',
        url: 'https://s.shopee.co.id/contoh-sains',
        ctaTemplate: 'Peralatan edukasi unik & seru ada di link ini:',
        estimatedCommissionRp: 9000,
        active: true,
      },
    ];
    const stmt = db.prepare(
      'INSERT INTO affiliates (id, name, niche, url, cta_template, estimated_commission_rp, active, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    );
    for (const a of defaults) {
      stmt.run(a.id, a.name, a.niche, a.url, a.ctaTemplate, a.estimatedCommissionRp, a.active ? 1 : 0, now);
    }
  }
}

seedDefaults();

export function closeDatabase(): void {
  db.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get();
  db.close();
}

const ENCRYPTED_SETTING_KEYS: ReadonlySet<string> = new Set([
  'geminiApiKey', 'openaiApiKey', 'elevenlabsApiKey',
  'youtubeClientSecret', 'youtubeAccessToken', 'youtubeRefreshToken',
  'tiktokClientSecret', 'tiktokAccessToken', 'tiktokRefreshToken',
  'facebookPageAccessToken',
]);

const TRIM_SETTING_KEYS: ReadonlySet<string> = new Set([
  'tiktokClientKey',
  'tiktokClientSecret',
  'tiktokAccessToken',
  'tiktokRefreshToken',
  'tiktokRedirectUri',
  'youtubeClientId',
  'youtubeClientSecret',
  'youtubeAccessToken',
  'youtubeRefreshToken',
  'youtubeRedirectUri',
  'geminiApiKey',
  'openaiApiKey',
  'elevenlabsApiKey',
  'elevenlabsVoiceId',
]);

// Settings
export function getSettings(): AppSettings {
  const rows = db.prepare('SELECT key, value FROM settings').all() as { key: string; value: string }[];
  const merged: Record<string, any> = { ...DEFAULT_SETTINGS };
  const migrate = db.prepare('UPDATE settings SET value = ? WHERE key = ?');
  for (const r of rows) {
    try {
      merged[r.key] = JSON.parse(r.value);
    } catch {
      merged[r.key] = r.value;
    }
    if (ENCRYPTED_SETTING_KEYS.has(r.key) && typeof merged[r.key] === 'string' && merged[r.key]) {
      if (isEncryptedSecret(merged[r.key])) {
        merged[r.key] = decryptSecret(merged[r.key]);
      } else {
        // Transparently encrypt existing plaintext credentials on first read.
        migrate.run(JSON.stringify(encryptSecret(merged[r.key])), r.key);
      }
    }
    if (TRIM_SETTING_KEYS.has(r.key) && typeof merged[r.key] === 'string') {
      merged[r.key] = merged[r.key].trim();
    }
  }
  return merged as AppSettings;
}

export function updateSettings(partial: Partial<AppSettings>): AppSettings {
  const current = getSettings();
  const next: Record<string, any> = { ...current, ...partial };
  const stmt = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
  for (const [k, rawVal] of Object.entries(next)) {
    const v = TRIM_SETTING_KEYS.has(k) && typeof rawVal === 'string' ? rawVal.trim() : rawVal;
    next[k] = v;
    const storedValue = ENCRYPTED_SETTING_KEYS.has(k) && typeof v === 'string' && v
      ? encryptSecret(v)
      : v;
    stmt.run(k, JSON.stringify(storedValue));
  }
  return next as AppSettings;
}

// Schedule
export function getSchedule(): ScheduleConfig {
  const row = db.prepare('SELECT config FROM schedules WHERE id = 1').get() as { config: string } | undefined;
  if (!row) return { ...DEFAULT_SCHEDULE };
  return { ...DEFAULT_SCHEDULE, ...JSON.parse(row.config) };
}

export function updateSchedule(partial: Partial<ScheduleConfig>): ScheduleConfig {
  const next = { ...getSchedule(), ...partial };
  db.prepare('UPDATE schedules SET config = ? WHERE id = 1').run(JSON.stringify(next));
  return next;
}

// Monetization score helper
export function computeMonetizationScore(project: VideoProject): NonNullable<VideoProject['monetizationScore']> {
  const durationOk = project.totalDurationSec >= 60;
  const hasHook = project.hookText.trim().length >= 12;
  const hasCta = project.ctaQuestion.trim().length >= 8;
  const originalAudio = true; // synthesized narration + original procedural BGM
  const hasAffiliate = Boolean(project.affiliateId);

  const notes: string[] = [];
  let total = 0;
  if (durationOk) {
    total += 35;
    notes.push('Durasi >60 detik: Memenuhi syarat durasi untuk TikTok Creator Rewards dan YouTube Shorts.');
  } else {
    notes.push(`Durasi ${Math.round(project.totalDurationSec)} detik (<60d): Perpanjang naskah agar lolos TikTok Creator Rewards.`);
  }
  if (hasHook) total += 20;
  else notes.push('Tambahkan Hook rasa penasaran kuat di 3 detik pertama.');
  if (hasCta) total += 15;
  else notes.push('Tambahkan pertanyaan CTA untuk memancing komentar & retensi.');
  if (originalAudio) total += 15;
  if (hasAffiliate) total += 15;
  else notes.push('Pilih link Affiliate agar video tetap menghasilkan uang bahkan sebelum syarat AdSense terpenuhi.');

  return { total, durationOk, hasHook, hasCta, originalAudio, hasAffiliate, notes };
}

// Projects
function rowToProject(r: any): VideoProject {
  const proj: VideoProject = {
    id: r.id,
    title: r.title,
    slug: r.slug,
    niche: r.niche as NicheId,
    hookText: r.hook_text,
    description: r.description,
    hashtags: JSON.parse(r.hashtags || '[]'),
    ctaQuestion: r.cta_question,
    status: r.status,
    scenes: JSON.parse(r.scenes || '[]'),
    totalDurationSec: Number(r.total_duration_sec || 0),
    videoPath: r.video_path || undefined,
    thumbnailPath: r.thumbnail_path || undefined,
    exportDir: r.export_dir || undefined,
    affiliateId: r.affiliate_id || undefined,
    lastError: r.last_error || undefined,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
  proj.monetizationScore = computeMonetizationScore(proj);
  return proj;
}

export function listProjects(): VideoProject[] {
  const rows = db.prepare('SELECT * FROM projects ORDER BY created_at DESC').all();
  return rows.map(rowToProject);
}

export function getProject(id: string): VideoProject | null {
  const row = db.prepare('SELECT * FROM projects WHERE id = ?').get(id);
  return row ? rowToProject(row) : null;
}

export function saveProject(p: VideoProject): VideoProject {
  const now = new Date().toISOString();
  p.updatedAt = now;
  if (!p.createdAt) p.createdAt = now;
  db.prepare(`
    INSERT INTO projects (
      id, title, slug, niche, hook_text, description, hashtags, cta_question,
      status, scenes, total_duration_sec, video_path, thumbnail_path, export_dir,
      affiliate_id, last_error, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      title = excluded.title,
      slug = excluded.slug,
      niche = excluded.niche,
      hook_text = excluded.hook_text,
      description = excluded.description,
      hashtags = excluded.hashtags,
      cta_question = excluded.cta_question,
      status = excluded.status,
      scenes = excluded.scenes,
      total_duration_sec = excluded.total_duration_sec,
      video_path = excluded.video_path,
      thumbnail_path = excluded.thumbnail_path,
      export_dir = excluded.export_dir,
      affiliate_id = excluded.affiliate_id,
      last_error = excluded.last_error,
      updated_at = excluded.updated_at
  `).run(
    p.id,
    p.title,
    p.slug,
    p.niche,
    p.hookText,
    p.description,
    JSON.stringify(p.hashtags),
    p.ctaQuestion,
    p.status,
    JSON.stringify(p.scenes),
    p.totalDurationSec,
    p.videoPath ?? null,
    p.thumbnailPath ?? null,
    p.exportDir ?? null,
    p.affiliateId ?? null,
    p.lastError ?? null,
    p.createdAt,
    p.updatedAt
  );
  p.monetizationScore = computeMonetizationScore(p);
  return p;
}

export function deleteProject(id: string): boolean {
  const res = db.prepare('DELETE FROM projects WHERE id = ?').run(id);
  const outDir = path.resolve(OUTPUT_DIR, id);
  const outputRoot = path.resolve(OUTPUT_DIR) + path.sep;
  if (outDir.startsWith(outputRoot) && fs.existsSync(outDir)) {
    fs.rmSync(outDir, { recursive: true, force: true });
  }
  return Number(res.changes) > 0;
}

// Topic history
export function getUsedTopicKeys(): Set<string> {
  const rows = db.prepare('SELECT topic_key, title FROM topic_history').all() as { topic_key: string | null; title: string }[];
  const set = new Set<string>();
  for (const r of rows) {
    if (r.topic_key) set.add(r.topic_key);
    set.add(r.title.toLowerCase());
  }
  return set;
}

export function getRecentTopicTitles(limit = 30): string[] {
  const rows = db.prepare('SELECT title FROM topic_history ORDER BY used_at DESC LIMIT ?').all(limit) as { title: string }[];
  return rows.map((r) => r.title);
}

export function markTopicUsed(niche: NicheId, title: string, topicKey?: string, projectId?: string): void {
  db.prepare('INSERT INTO topic_history (id, niche, title, topic_key, project_id, used_at) VALUES (?, ?, ?, ?, ?, ?)').run(
    crypto.randomUUID(),
    niche,
    title,
    topicKey ?? null,
    projectId ?? null,
    new Date().toISOString()
  );
}

// Publish logs
export function addPublishLog(log: Omit<PublishLog, 'id' | 'publishedAt'>): PublishLog {
  const full: PublishLog = {
    ...log,
    id: crypto.randomUUID(),
    publishedAt: new Date().toISOString(),
  };
  db.prepare(`
    INSERT INTO publish_logs (id, project_id, project_title, platform, status, remote_id, remote_url, message, scheduled_for, published_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    full.id,
    full.projectId,
    full.projectTitle,
    full.platform,
    full.status,
    full.remoteId ?? null,
    full.remoteUrl ?? null,
    full.message,
    full.scheduledFor ?? null,
    full.publishedAt
  );
  return full;
}

export function listPublishLogs(limit = 80): PublishLog[] {
  const rows = db.prepare('SELECT * FROM publish_logs ORDER BY published_at DESC LIMIT ?').all(limit) as any[];
  return rows.map((r) => ({
    id: r.id,
    projectId: r.project_id,
    projectTitle: r.project_title,
    platform: r.platform,
    status: r.status,
    remoteId: r.remote_id || undefined,
    remoteUrl: r.remote_url || undefined,
    message: r.message,
    scheduledFor: r.scheduled_for || undefined,
    publishedAt: r.published_at,
  }));
}

// Affiliates
export function listAffiliates(): AffiliateItem[] {
  const rows = db.prepare('SELECT * FROM affiliates ORDER BY created_at DESC').all() as any[];
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    niche: r.niche as NicheId,
    url: r.url,
    ctaTemplate: r.cta_template,
    estimatedCommissionRp: Number(r.estimated_commission_rp),
    active: r.active === 1,
    createdAt: r.created_at,
  }));
}

export function getActiveAffiliateForNiche(niche: NicheId): AffiliateItem | undefined {
  const all = listAffiliates().filter((a) => a.active);
  return all.find((a) => a.niche === niche) || all[0];
}

export function saveAffiliate(a: Omit<AffiliateItem, 'id' | 'createdAt'> & { id?: string }): AffiliateItem {
  const id = a.id || crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO affiliates (id, name, niche, url, cta_template, estimated_commission_rp, active, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name,
      niche = excluded.niche,
      url = excluded.url,
      cta_template = excluded.cta_template,
      estimated_commission_rp = excluded.estimated_commission_rp,
      active = excluded.active
  `).run(id, a.name, a.niche, a.url, a.ctaTemplate, a.estimatedCommissionRp, a.active ? 1 : 0, now);
  return { ...a, id, createdAt: now };
}

export function deleteAffiliate(id: string): boolean {
  const res = db.prepare('DELETE FROM affiliates WHERE id = ?').run(id);
  return Number(res.changes) > 0;
}
