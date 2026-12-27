import path from 'node:path';
import fs from 'node:fs';
import express from 'express';
import cors from 'cors';
import type { NicheId, PlatformId, VideoProject } from '../shared/types.js';
import {
  BACKUP_DIR,
  EXPORTS_DIR,
  OUTPUT_DIR,
  backupDatabase,
  ROOT_DIR,
  deleteAffiliate,
  deleteProject,
  getProject,
  getSchedule,
  getSettings,
  listAffiliates,
  listProjects,
  listPublishLogs,
  saveAffiliate,
  saveProject,
  updateSchedule,
  updateSettings,
} from './db.js';
import { generateProjectFromIdea, listIdeas, slugify } from './services/ideaGenerator.js';
import { getRenderProgress, renderProjectVideo } from './services/videoRenderer.js';
import {
  getTodayNiche,
  isAutopilotBusy,
  publishProjectToPlatforms,
  reloadScheduler,
  runFullAutopilotNow,
} from './services/scheduler.js';
import { buildYoutubeAuthUrl, exchangeYoutubeCode } from './services/uploaders/youtube.js';
import { buildTikTokAuthUrl, exchangeTikTokCode } from './services/uploaders/tiktok.js';
import { testFacebookPageConnection } from './services/uploaders/facebook.js';
import {
  autoReplyTikTokBusinessComments,
  autoReplyYouTubeComments,
} from './services/commentAutoReply.js';
import { fetchYoutubePerformance } from './services/youtubeAnalytics.js';

const PORT = Number(process.env.PORT || 3456);
const HOST = process.env.HOST || '127.0.0.1';
const isLoopbackHost = ['127.0.0.1', 'localhost', '::1'].includes(HOST);
if (!isLoopbackHost) {
  throw new Error('Untuk keamanan, ToonFlow hanya boleh bind ke loopback (127.0.0.1/localhost/::1). Akses jaringan publik belum didukung.');
}

const app = express();
app.disable('x-powered-by');
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});

const configuredOrigins = (process.env.TOONFLOW_ALLOWED_ORIGINS || '')
  .split(',')
  .map((value) => value.trim())
  .filter(Boolean);
const allowedOrigins = new Set([
  ...configuredOrigins,
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  `http://localhost:${PORT}`,
  `http://127.0.0.1:${PORT}`,
]);

app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.has(origin)) return callback(null, true);
    return callback(null, false);
  },
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type'],
  credentials: false,
  maxAge: 600,
}));
app.use(express.json({ limit: '2mb' }));

const allowedHosts = new Set([
  ...Array.from(allowedOrigins).flatMap((origin) => {
    try { return [new URL(origin).host.toLowerCase()]; } catch { return []; }
  }),
  `localhost:${PORT}`,
  `127.0.0.1:${PORT}`,
  `[::1]:${PORT}`,
]);

// Reject DNS-rebinding Host headers and browser cross-site requests to the local control API.
// OAuth provider callbacks are top-level navigations and are exempt from Fetch Metadata checks.
app.use((req, res, next) => {
  const host = (req.get('host') || '').toLowerCase();
  if (!allowedHosts.has(host)) {
    return res.status(421).json({ error: 'Host tidak diizinkan.' });
  }
  const origin = req.get('origin');
  if (origin && !allowedOrigins.has(origin)) {
    return res.status(403).json({ error: 'Origin tidak diizinkan.' });
  }
  const isOAuthCallback = req.path === '/api/auth/youtube/callback' || req.path === '/api/auth/tiktok/callback';
  if (!isOAuthCallback && req.get('sec-fetch-site') === 'cross-site') {
    return res.status(403).json({ error: 'Permintaan lintas situs ditolak.' });
  }
  next();
});

const rateBuckets = new Map<string, { count: number; resetAt: number }>();
function rateLimit(maxRequests: number, windowMs: number) {
  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const now = Date.now();
    const key = `${req.ip || 'local'}:${req.path}`;
    const bucket = rateBuckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      if (rateBuckets.size > 2000) {
        for (const [entry, value] of rateBuckets) if (value.resetAt <= now) rateBuckets.delete(entry);
      }
      return next();
    }
    if (bucket.count >= maxRequests) {
      res.setHeader('Retry-After', String(Math.ceil((bucket.resetAt - now) / 1000)));
      return res.status(429).json({ error: 'Terlalu banyak permintaan. Coba lagi beberapa saat.' });
    }
    bucket.count += 1;
    next();
  };
}

function routeId(req: express.Request): string {
  const value = req.params.id;
  return typeof value === 'string' ? value : '';
}

function validProjectId(req: express.Request, res: express.Response, next: express.NextFunction) {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(routeId(req))) {
    return res.status(400).json({ error: 'ID proyek tidak valid.' });
  }
  next();
}

const validNiches = new Set(['pertanian', 'kesehatan', 'keuangan', 'fakta_unik']);
const validPlatforms = new Set(['youtube', 'tiktok', 'facebook', 'export']);
function isSafeHttpUrl(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 2048) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

// Static media serving with Range request support for smooth HTML5 video scrubbing
app.use('/media/output', express.static(OUTPUT_DIR));
app.use('/media/exports', express.static(EXPORTS_DIR));

function maskSettings(s: ReturnType<typeof getSettings>) {
  const secretKeys = [
    'geminiApiKey', 'openaiApiKey', 'elevenlabsApiKey',
    'youtubeClientSecret', 'youtubeAccessToken', 'youtubeRefreshToken',
    'tiktokClientSecret', 'tiktokAccessToken', 'tiktokRefreshToken',
    'facebookPageAccessToken',
  ] as const;
  const safe = { ...s } as Record<string, unknown>;
  for (const key of secretKeys) {
    safe[key] = '';
    safe[`has${key[0].toUpperCase()}${key.slice(1)}`] = Boolean(s[key]);
  }
  return {
    ...safe,
    youtubeConnected: Boolean(s.youtubeAccessToken || s.youtubeRefreshToken),
    tiktokConnected: Boolean(s.tiktokAccessToken || s.tiktokRefreshToken),
    facebookConnected: Boolean(s.facebookPageId && s.facebookPageAccessToken),
  };
}

function escapeHtml(value: unknown): string {
  const entities: Record<string, string> = {
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  };
  return String(value ?? '').replace(/[&<>"']/g, (char) => entities[char] || char);
}

// Dashboard overview
app.get('/api/dashboard', (_req, res) => {
  const projects = listProjects();
  const logs = listPublishLogs(30);
  const schedule = getSchedule();
  const settings = getSettings();
  const affiliates = listAffiliates();

  const readyCount = projects.filter((p) => p.status === 'ready' || p.status === 'published').length;
  const monetizableCount = projects.filter((p) => p.totalDurationSec >= 60).length;
  const publishedSuccess = logs.filter((l) => l.status === 'success').length;
  const exportedCount = logs.filter((l) => l.status === 'exported').length;

  res.json({
    stats: {
      totalProjects: projects.length,
      readyCount,
      monetizableCount,
      publishedSuccess,
      exportedCount,
      activeAffiliates: affiliates.filter((a) => a.active).length,
    },
    todayNiche: getTodayNiche(),
    autopilotBusy: isAutopilotBusy(),
    schedule,
    connections: {
      youtube: Boolean(settings.youtubeAccessToken || settings.youtubeRefreshToken),
      youtubeChannelTitle: settings.youtubeChannelTitle,
      tiktok: Boolean(settings.tiktokAccessToken || settings.tiktokRefreshToken),
      tiktokUsername: settings.tiktokUsername,
      tiktokPostMode: settings.tiktokPostMode,
      facebook: Boolean(settings.facebookPageId && settings.facebookPageAccessToken),
      facebookPageName: settings.facebookPageName,
    },
    recentProjects: projects.slice(0, 8),
    recentLogs: logs.slice(0, 12),
  });
});

// Ideas
app.get('/api/ideas', (req, res) => {
  const niche = req.query.niche as NicheId | undefined;
  res.json({ ideas: listIdeas(niche || undefined) });
});

// Projects CRUD
app.get('/api/projects', (_req, res) => {
  res.json({ projects: listProjects() });
});

app.get('/api/projects/:id', validProjectId, (req, res) => {
  const p = getProject(routeId(req));
  if (!p) return res.status(404).json({ error: 'Project tidak ditemukan' });
  res.json({ project: p });
});

app.post('/api/projects', async (req, res) => {
  try {
    const { niche = 'pertanian', topicKey, customTopic, forceProvider } = req.body || {};
    if (!validNiches.has(String(niche))) return res.status(400).json({ error: 'Kategori niche tidak valid.' });
    if (customTopic !== undefined && (typeof customTopic !== 'string' || customTopic.length > 300)) {
      return res.status(400).json({ error: 'Topik khusus maksimal 300 karakter.' });
    }
    if (forceProvider !== undefined && !['local', 'gemini', 'openai'].includes(forceProvider)) {
      return res.status(400).json({ error: 'Provider AI tidak valid.' });
    }
    const project = await generateProjectFromIdea({
      niche: niche as NicheId,
      topicKey,
      customTopic,
      forceProvider,
    });
    saveProject(project);
    res.status(201).json({ project });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

app.put('/api/projects/:id', validProjectId, (req, res) => {
  const existing = getProject(routeId(req));
  if (!existing) return res.status(404).json({ error: 'Project tidak ditemukan' });
  const incoming = req.body as Partial<VideoProject>;
  const merged: VideoProject = {
    ...existing,
    ...incoming,
    id: existing.id,
    slug: incoming.title ? slugify(incoming.title) : existing.slug,
  };
  if (Array.isArray(merged.scenes)) {
    merged.totalDurationSec = Math.round(
      merged.scenes.reduce((acc, s) => acc + (Number(s.durationSec) || 5), 0) * 10
    ) / 10;
  }
  saveProject(merged);
  res.json({ project: merged });
});

app.delete('/api/projects/:id', validProjectId, (req, res) => {
  const ok = deleteProject(routeId(req));
  res.json({ deleted: ok });
});

// Render video
app.post('/api/projects/:id/render', validProjectId, rateLimit(3, 5 * 60 * 1000), async (req, res) => {
  const project = getProject(routeId(req));
  if (!project) return res.status(404).json({ error: 'Project tidak ditemukan' });
  if (project.status === 'rendering') {
    return res.status(409).json({ error: 'Video sedang dirender' });
  }

  // Run async in background so UI can poll live progress
  renderProjectVideo(project).catch((err) => {
    console.error('[Render Error]', err);
  });

  res.json({ started: true, projectId: project.id });
});

app.get('/api/projects/:id/progress', validProjectId, (req, res) => {
  res.json({ progress: getRenderProgress(routeId(req)) });
});

// Publish / Export
app.post('/api/projects/:id/publish', validProjectId, rateLimit(5, 10 * 60 * 1000), async (req, res) => {
  const project = getProject(routeId(req));
  if (!project) return res.status(404).json({ error: 'Project tidak ditemukan' });
  if (!project.videoPath) {
    return res.status(400).json({ error: 'Video belum dirender. Klik Render HD MP4 terlebih dahulu.' });
  }
  const requestedPlatforms = req.body?.platforms;
  if (requestedPlatforms !== undefined && (
    !Array.isArray(requestedPlatforms) ||
    requestedPlatforms.length < 1 ||
    requestedPlatforms.length > 4 ||
    requestedPlatforms.some((platform: unknown) => !validPlatforms.has(String(platform))) ||
    new Set(requestedPlatforms).size !== requestedPlatforms.length
  )) {
    return res.status(400).json({ error: 'Daftar platform publikasi tidak valid.' });
  }
  const platforms = (requestedPlatforms || ['export']) as PlatformId[];
  try {
    const logs = await publishProjectToPlatforms(project, platforms);
    res.json({ logs, project: getProject(project.id) });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// Autopilot one-click trigger
app.post('/api/autopilot/run-now', rateLimit(2, 30 * 60 * 1000), async (req, res) => {
  if (isAutopilotBusy()) {
    return res.status(409).json({ error: 'Autopilot sedang memproduksi video lain.' });
  }
  const niche = req.body?.niche as NicheId | undefined;
  if (niche !== undefined && !validNiches.has(String(niche))) {
    return res.status(400).json({ error: 'Kategori niche tidak valid.' });
  }
  if (req.body?.publishImmediately !== undefined && typeof req.body.publishImmediately !== 'boolean') {
    return res.status(400).json({ error: 'Opsi publikasi otomatis tidak valid.' });
  }
  const publishImmediately = req.body?.publishImmediately !== false;
  res.json({ started: true, message: 'Autopilot dimulai di latar belakang!' });
  runFullAutopilotNow({ niche, publishImmediately }).catch((err) => {
    console.error('[Autopilot Error]', err);
  });
});

// Schedule
app.get('/api/schedule', (_req, res) => {
  res.json({ schedule: getSchedule(), todayNiche: getTodayNiche() });
});

app.put('/api/schedule', (req, res) => {
  const incoming = req.body && typeof req.body === 'object' && !Array.isArray(req.body)
    ? req.body as Record<string, unknown>
    : {};
  const allowed = new Set(['enabled', 'youtubeTime', 'tiktokTime', 'facebookTime', 'timezone', 'videosPerDay', 'nicheRotation', 'autoPublishPlatforms']);
  const invalid = Object.keys(incoming).find((key) => !allowed.has(key));
  if (invalid) return res.status(400).json({ error: `Pengaturan jadwal tidak dikenal: ${invalid}` });
  for (const key of ['youtubeTime', 'tiktokTime', 'facebookTime']) {
    const value = incoming[key];
    if (value !== undefined && (typeof value !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value))) {
      return res.status(400).json({ error: `Format waktu ${key} harus HH:mm.` });
    }
  }
  if (incoming.enabled !== undefined && typeof incoming.enabled !== 'boolean') {
    return res.status(400).json({ error: 'Status jadwal tidak valid.' });
  }
  if (incoming.timezone !== undefined) {
    if (typeof incoming.timezone !== 'string' || incoming.timezone.length > 80) return res.status(400).json({ error: 'Zona waktu tidak valid.' });
    try { new Intl.DateTimeFormat('en-US', { timeZone: incoming.timezone }); }
    catch { return res.status(400).json({ error: 'Zona waktu tidak dikenali.' }); }
  }
  if (incoming.videosPerDay !== undefined && (!Number.isInteger(incoming.videosPerDay) || Number(incoming.videosPerDay) < 1 || Number(incoming.videosPerDay) > 10)) {
    return res.status(400).json({ error: 'Jumlah video per hari harus antara 1 sampai 10.' });
  }
  if (incoming.nicheRotation !== undefined && (!Array.isArray(incoming.nicheRotation) || incoming.nicheRotation.length !== 7 || incoming.nicheRotation.some((v) => !validNiches.has(String(v))))) {
    return res.status(400).json({ error: 'Rotasi niche harus berisi tujuh pilihan.' });
  }
  const platforms = ['youtube', 'tiktok', 'facebook', 'export'];
  if (incoming.autoPublishPlatforms !== undefined && (!Array.isArray(incoming.autoPublishPlatforms) || incoming.autoPublishPlatforms.some((v) => !platforms.includes(String(v))))) {
    return res.status(400).json({ error: 'Daftar platform publikasi tidak valid.' });
  }
  const schedule = updateSchedule(incoming as Parameters<typeof updateSchedule>[0]);
  reloadScheduler();
  res.json({ schedule });
});

app.get('/api/publish-logs', (_req, res) => {
  res.json({ logs: listPublishLogs(100) });
});

// Affiliates
app.get('/api/affiliates', (_req, res) => {
  res.json({ affiliates: listAffiliates() });
});

app.post('/api/affiliates', (req, res) => {
  const body = req.body || {};
  if (typeof body.name !== 'string' || !body.name.trim() || body.name.length > 120 || !isSafeHttpUrl(body.url)) {
    return res.status(400).json({ error: 'Nama affiliate (maksimal 120 karakter) dan URL HTTP/HTTPS yang valid wajib diisi.' });
  }
  if (body.niche !== undefined && !validNiches.has(String(body.niche))) {
    return res.status(400).json({ error: 'Kategori niche affiliate tidak valid.' });
  }
  const affiliate = saveAffiliate({
    name: body.name.trim(),
    niche: (body.niche || 'pertanian') as NicheId,
    url: body.url,
    ctaTemplate: String(body.ctaTemplate || 'Cek produk rekomendasi di sini:').slice(0, 500),
    estimatedCommissionRp: Math.max(0, Math.min(1000000000, Number(body.estimatedCommissionRp) || 5000)),
    active: body.active !== false,
  });
  res.status(201).json({ affiliate });
});

app.put('/api/affiliates/:id', (req, res) => {
  const body = req.body || {};
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(routeId(req) || '')) return res.status(400).json({ error: 'ID affiliate tidak valid.' });
  if (typeof body.name !== 'string' || !body.name.trim() || body.name.length > 120 || !isSafeHttpUrl(body.url)) {
    return res.status(400).json({ error: 'Nama affiliate (maksimal 120 karakter) dan URL HTTP/HTTPS yang valid wajib diisi.' });
  }
  if (body.niche !== undefined && !validNiches.has(String(body.niche))) return res.status(400).json({ error: 'Kategori niche affiliate tidak valid.' });
  const affiliate = saveAffiliate({
    id: routeId(req),
    name: body.name.trim(),
    niche: (body.niche || 'pertanian') as NicheId,
    url: body.url,
    ctaTemplate: String(body.ctaTemplate || 'Cek produk rekomendasi di sini:').slice(0, 500),
    estimatedCommissionRp: Math.max(0, Math.min(1000000000, Number(body.estimatedCommissionRp) || 5000)),
    active: body.active !== false,
  });
  res.json({ affiliate });
});

app.delete('/api/affiliates/:id', (req, res) => {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(routeId(req) || '')) return res.status(400).json({ error: 'ID affiliate tidak valid.' });
  res.json({ deleted: deleteAffiliate(routeId(req)) });
});

// Local database backups
app.get('/api/backups', (_req, res) => {
  try {
    if (!fs.existsSync(BACKUP_DIR)) return res.json({ backups: [] });
    const backups = fs.readdirSync(BACKUP_DIR)
      .filter((name) => /^toonflow-.*\.db$/.test(name))
      .map((name) => {
        const filePath = path.join(BACKUP_DIR, name);
        const stat = fs.statSync(filePath);
        return { fileName: name, sizeBytes: stat.size, createdAt: stat.mtime.toISOString() };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    res.setHeader('Cache-Control', 'no-store');
    res.json({ backups });
  } catch (err) {
    res.status(500).json({ error: `Gagal membaca daftar backup: ${(err as Error).message}` });
  }
});

app.post('/api/backups', rateLimit(3, 60 * 60 * 1000), (_req, res) => {
  try {
    const backup = backupDatabase();
    const stat = fs.statSync(backup.filePath);
    res.status(201).json({
      backup: { fileName: backup.fileName, sizeBytes: stat.size, createdAt: stat.mtime.toISOString() },
    });
  } catch (err) {
    res.status(503).json({ error: `Backup gagal: ${(err as Error).message}` });
  }
});

// Settings
app.get('/api/settings', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({ settings: maskSettings(getSettings()) });
});

app.put('/api/settings', (req, res) => {
  const incoming = req.body && typeof req.body === 'object' && !Array.isArray(req.body)
    ? req.body as Record<string, unknown>
    : {};
  const current = getSettings();
  const allowed = new Set(Object.keys(current));
  const secretKeys = new Set([
    'geminiApiKey', 'openaiApiKey', 'elevenlabsApiKey',
    'youtubeClientSecret', 'youtubeAccessToken', 'youtubeRefreshToken',
    'tiktokClientSecret', 'tiktokAccessToken', 'tiktokRefreshToken',
    'facebookPageAccessToken',
  ]);
  const body: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(incoming)) {
    if (!allowed.has(key) || key.endsWith('Connected') || key.startsWith('has')) continue;
    // Blank secret fields mean "leave unchanged"; credentials are never echoed to the browser.
    if (secretKeys.has(key) && (value === '' || value == null)) continue;
    const currentValue = (current as unknown as Record<string, unknown>)[key];
    if (typeof value !== typeof currentValue) continue;
    if (typeof value === 'string' && value.length > 10000) {
      return res.status(400).json({ error: `Nilai pengaturan terlalu panjang: ${key}` });
    }
    if (typeof value === 'number' && !Number.isFinite(value)) {
      return res.status(400).json({ error: `Nilai angka tidak valid: ${key}` });
    }
    body[key] = value;
  }
  const saved = updateSettings(body);
  res.json({ settings: maskSettings(saved) });
});

// OAuth2 endpoints
app.get('/api/auth/youtube/url', rateLimit(10, 10 * 60 * 1000), (_req, res) => {
  const s = getSettings();
  if (!s.youtubeClientId || !s.youtubeClientSecret) {
    return res.status(400).json({ error: 'Isi YouTube Client ID & Client Secret terlebih dahulu.' });
  }
  res.json({ url: buildYoutubeAuthUrl(s) });
});

app.get('/api/auth/youtube/callback', async (req, res) => {
  try {
    const code = String(req.query.code || '');
    const state = String(req.query.state || '');
    const result = await exchangeYoutubeCode(code, state);
    res.send(`<html><body style="font-family:sans-serif;background:#0f172a;color:#fff;padding:40px;text-align:center;">
      <h2>✅ YouTube Berhasil Terhubung!</h2>
      <p>Channel: <strong>${escapeHtml(result.channelTitle)}</strong></p>
      <p>Silakan tutup tab ini dan kembali ke ToonFlow Studio.</p>
    </body></html>`);
  } catch (err) {
    res.status(500).send(`<html><body style="font-family:sans-serif;background:#0f172a;color:#f87171;padding:40px;">
      <h2>Gagal Menghubungkan YouTube</h2><pre>${escapeHtml((err as Error).message)}</pre>
    </body></html>`);
  }
});

app.get('/api/auth/tiktok/url', rateLimit(10, 10 * 60 * 1000), (_req, res) => {
  const s = getSettings();
  if (!s.tiktokClientKey || !s.tiktokClientSecret) {
    return res.status(400).json({ error: 'Isi TikTok Client Key & Client Secret terlebih dahulu.' });
  }
  res.json({ url: buildTikTokAuthUrl(s) });
});

app.get('/api/auth/tiktok/callback', async (req, res) => {
  try {
    const code = String(req.query.code || '');
    const state = String(req.query.state || '');
    const result = await exchangeTikTokCode(code, state);
    res.send(`<html><body style="font-family:sans-serif;background:#0f172a;color:#fff;padding:40px;text-align:center;">
      <h2>✅ TikTok Berhasil Terhubung!</h2>
      <p>Akun: <strong>${escapeHtml(result.username)}</strong></p>
      <p>Silakan tutup tab ini dan kembali ke ToonFlow Studio.</p>
    </body></html>`);
  } catch (err) {
    res.status(500).send(`<html><body style="font-family:sans-serif;background:#0f172a;color:#f87171;padding:40px;">
      <h2>Gagal Menghubungkan TikTok</h2><pre>${escapeHtml((err as Error).message)}</pre>
    </body></html>`);
  }
});

app.post('/api/auth/facebook/test', rateLimit(10, 10 * 60 * 1000), async (req, res) => {
  try {
    const { pageId, pageAccessToken } = req.body || {};
    if (typeof pageId !== 'string' || !pageId.trim() || pageId.length > 200 ||
        typeof pageAccessToken !== 'string' || !pageAccessToken.trim() || pageAccessToken.length > 10000) {
      return res.status(400).json({ error: 'Page ID dan Page Access Token harus diisi dengan format yang valid.' });
    }
    const info = await testFacebookPageConnection(pageId.trim(), pageAccessToken.trim());
    res.json({ connected: true, ...info });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// AI Auto-Reply Comments
app.post('/api/comments/auto-reply', rateLimit(3, 10 * 60 * 1000), async (req, res) => {
  try {
    if (req.body?.dryRun !== undefined && typeof req.body.dryRun !== 'boolean') {
      return res.status(400).json({ error: 'Parameter dryRun harus berupa boolean.' });
    }
    const dryRun = req.body?.dryRun === true;
    const repliedIds = new Set<string>();
    const [youtube, tiktok] = await Promise.all([
      autoReplyYouTubeComments(repliedIds, { dryRun, maxReplies: 10 }),
      autoReplyTikTokBusinessComments(repliedIds, { dryRun, maxReplies: 10 }),
    ]);
    res.json({ youtube, tiktok });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// YouTube Channel & Video Performance Analytics
app.get('/api/analytics/youtube', async (_req, res) => {
  try {
    const report = await fetchYoutubePerformance(10);
    res.json({ report });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// Download Windows Startup script helper
app.get('/api/scripts/windows-autostart', (_req, res) => {
  const projectDir = ROOT_DIR;
  const batContent = `@echo off\r\ntitle ToonFlow Studio Autopilot\r\ncd /d "${projectDir}"\r\nnpm start\r\npause\r\n`;
  const ps1Content = `$action = New-ScheduledTaskAction -Execute "cmd.exe" -Argument '/c "${path.join(projectDir, 'scripts', 'start-toonflow-autopilot.bat')}"'
$trigger = New-ScheduledTaskTrigger -AtLogOn
Register-ScheduledTask -TaskName "ToonFlowStudioAutopilot" -Action $action -Trigger $trigger -Description "Jalankan ToonFlow Studio & Auto-Upload Harian saat Windows menyala" -Force
Write-Host "Task ToonFlowStudioAutopilot berhasil didaftarkan!" -ForegroundColor Green
`;
  const scriptsDir = path.join(projectDir, 'scripts');
  fs.mkdirSync(scriptsDir, { recursive: true });
  fs.writeFileSync(path.join(scriptsDir, 'start-toonflow-autopilot.bat'), batContent, 'utf-8');
  fs.writeFileSync(path.join(scriptsDir, 'register-windows-task.ps1'), ps1Content, 'utf-8');
  res.json({
    saved: true,
    batPath: path.join(scriptsDir, 'start-toonflow-autopilot.bat'),
    ps1Path: path.join(scriptsDir, 'register-windows-task.ps1'),
  });
});

// Serve built React app in production
const distClientDir = path.join(ROOT_DIR, 'dist', 'client');
if (fs.existsSync(distClientDir)) {
  app.use(express.static(distClientDir));
  app.get('/{*splat}', (_req, res) => {
    res.sendFile(path.join(distClientDir, 'index.html'));
  });
}

reloadScheduler();

app.listen(PORT, HOST, () => {
  console.log(`\n🚀 ToonFlow Studio berjalan di http://localhost:${PORT}`);
  console.log(`   API Health: http://localhost:${PORT}/api/dashboard\n`);
});
