import fs from 'node:fs';
import path from 'node:path';
import type { AppSettings, NicheId, PlatformId } from '../../shared/types.js';
import {
  DATA_DIR,
  deleteAffiliate,
  listAffiliates,
  markTopicUsed,
  saveAffiliate,
  saveProject,
  updateSettings,
} from '../db.js';
import { generateProjectFromIdea } from '../services/ideaGenerator.js';
import { renderProjectVideo } from '../services/videoRenderer.js';
import { getTodayNiche, publishProjectToPlatforms } from '../services/scheduler.js';
import { fetchYoutubePerformance } from '../services/youtubeAnalytics.js';

interface CiHistoryEntry {
  niche: NicheId;
  title: string;
  slug: string;
  usedAt: string;
}

const HISTORY_FILE = path.join(DATA_DIR, 'ci-topic-history.json');

function loadCiHistory(): CiHistoryEntry[] {
  if (!fs.existsSync(HISTORY_FILE)) return [];
  try {
    const raw = JSON.parse(fs.readFileSync(HISTORY_FILE, 'utf-8'));
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

function saveCiHistory(entries: CiHistoryEntry[]): void {
  fs.mkdirSync(path.dirname(HISTORY_FILE), { recursive: true });
  fs.writeFileSync(HISTORY_FILE, JSON.stringify(entries, null, 2) + '\n', 'utf-8');
}

function hydrateEnvSettings(): void {
  const env = process.env;
  const patch: Partial<AppSettings> = {};

  if (env.CHANNEL_HANDLE) patch.channelHandle = env.CHANNEL_HANDLE;
  if (env.CHANNEL_NAME) patch.channelName = env.CHANNEL_NAME;
  if (env.TEXT_PROVIDER) patch.textProvider = env.TEXT_PROVIDER as AppSettings['textProvider'];
  if (env.GEMINI_API_KEY) patch.geminiApiKey = env.GEMINI_API_KEY;
  if (env.OPENAI_API_KEY) patch.openaiApiKey = env.OPENAI_API_KEY;
  if (env.BG_PROVIDER) patch.bgProvider = env.BG_PROVIDER as AppSettings['bgProvider'];
  if (env.TTS_PROVIDER) patch.ttsProvider = env.TTS_PROVIDER as AppSettings['ttsProvider'];
  if (env.TTS_VOICE) patch.ttsVoice = env.TTS_VOICE;
  if (env.TTS_RATE) patch.ttsRate = env.TTS_RATE;
  if (env.ELEVENLABS_API_KEY) patch.elevenlabsApiKey = env.ELEVENLABS_API_KEY;
  if (env.ELEVENLABS_VOICE_ID) patch.elevenlabsVoiceId = env.ELEVENLABS_VOICE_ID;

  // Platform credentials
  if (env.YOUTUBE_CLIENT_ID) patch.youtubeClientId = env.YOUTUBE_CLIENT_ID;
  if (env.YOUTUBE_CLIENT_SECRET) patch.youtubeClientSecret = env.YOUTUBE_CLIENT_SECRET;
  if (env.YOUTUBE_REFRESH_TOKEN) patch.youtubeRefreshToken = env.YOUTUBE_REFRESH_TOKEN;
  if (env.TIKTOK_CLIENT_KEY) patch.tiktokClientKey = env.TIKTOK_CLIENT_KEY.trim();
  if (env.TIKTOK_CLIENT_SECRET) patch.tiktokClientSecret = env.TIKTOK_CLIENT_SECRET.trim();
  if (env.TIKTOK_ACCESS_TOKEN) patch.tiktokAccessToken = env.TIKTOK_ACCESS_TOKEN.trim();
  if (env.TIKTOK_REFRESH_TOKEN) patch.tiktokRefreshToken = env.TIKTOK_REFRESH_TOKEN.trim();
  if (env.TIKTOK_POST_MODE) patch.tiktokPostMode = env.TIKTOK_POST_MODE.trim() as AppSettings['tiktokPostMode'];
  if (env.FACEBOOK_PAGE_ID) patch.facebookPageId = env.FACEBOOK_PAGE_ID;
  if (env.FACEBOOK_PAGE_ACCESS_TOKEN) patch.facebookPageAccessToken = env.FACEBOOK_PAGE_ACCESS_TOKEN;

  if (Object.keys(patch).length > 0) {
    updateSettings(patch);
  }

  // Never leak seeded placeholder ("contoh-...") affiliate links into live CI uploads
  for (const aff of listAffiliates()) {
    if (aff.url.includes('contoh-')) {
      deleteAffiliate(aff.id);
    }
  }

  // Hydrate real affiliate link if provided via GitHub Secrets — locked to matching niche
  // so e.g. a Benih Padi link never leaks onto keuangan/kesehatan/fakta_unik videos.
  const validNiches: NicheId[] = ['pertanian', 'kesehatan', 'keuangan', 'fakta_unik'];
  if (env.AFFILIATE_URL && env.AFFILIATE_URL.trim()) {
    const affName = env.AFFILIATE_NAME?.trim() || 'Produk Rekomendasi Pilihan';
    const affUrl = env.AFFILIATE_URL.trim();
    const combined = `${affName} ${affUrl}`.toLowerCase();

    let affiliateNiche: NicheId | null = null;
    if (env.AFFILIATE_NICHE && validNiches.includes(env.AFFILIATE_NICHE.trim().toLowerCase() as NicheId)) {
      affiliateNiche = env.AFFILIATE_NICHE.trim().toLowerCase() as NicheId;
    } else if (/padi|benih|bibit|pupuk|tani|kebun|tanam|hidroponik|bioflok|ikan|lele|pestisida/.test(combined)) {
      affiliateNiche = 'pertanian';
    } else if (/vitamin|kesehatan|madu|herbal|nutrisi|diet|suplemen|minuman|teh|kopi/.test(combined)) {
      affiliateNiche = 'kesehatan';
    } else if (/buku|keuangan|investasi|dompet|tabung|finansial|bisnis|umkm/.test(combined)) {
      affiliateNiche = 'keuangan';
    } else if (validNiches.includes(env.TARGET_NICHE as NicheId)) {
      affiliateNiche = env.TARGET_NICHE as NicheId;
    } else {
      affiliateNiche = getTodayNiche();
    }

    if (affiliateNiche) {
      saveAffiliate({
        id: 'ci-default-affiliate',
        name: affName,
        niche: affiliateNiche,
        url: affUrl,
        ctaTemplate: env.AFFILIATE_CTA?.trim() || 'Rekomendasi produk cek link di sini:',
        estimatedCommissionRp: 8500,
        active: true,
      });
    }
  }

  // Optional per-niche affiliate secrets (e.g. AFFILIATE_URL_KEUANGAN, AFFILIATE_URL_KESEHATAN)
  for (const n of validNiches) {
    const suffix = n.toUpperCase();
    const url = env[`AFFILIATE_URL_${suffix}`]?.trim();
    if (url) {
      saveAffiliate({
        id: `ci-affiliate-${n}`,
        name: env[`AFFILIATE_NAME_${suffix}`]?.trim() || `Rekomendasi ${n.replace('_', ' ')}`,
        niche: n,
        url,
        ctaTemplate: env[`AFFILIATE_CTA_${suffix}`]?.trim() || 'Rekomendasi produk cek link di sini:',
        estimatedCommissionRp: 8500,
        active: true,
      });
    }
  }
}

function writeStepSummary(markdown: string): void {
  const summaryPath = process.env.GITHUB_STEP_SUMMARY;
  if (summaryPath) {
    fs.appendFileSync(summaryPath, markdown + '\n', 'utf-8');
  }
}

async function main() {
  const dryRun = String(process.env.DRY_RUN || '').toLowerCase() === 'true';
  console.log(`=== ToonFlow Studio CI Autopilot (dryRun=${dryRun}) ===`);

  // 1. Hydrate settings & affiliate from env vars
  hydrateEnvSettings();

  // 2. Hydrate previously used topic history from git-tracked JSON
  const history = loadCiHistory();
  for (const h of history) {
    markTopicUsed(h.niche, h.title, h.slug);
  }
  console.log(`[CI] Loaded ${history.length} used topic(s) from ci-topic-history.json`);

  // 3. Pick target niche
  const rawNiche = (process.env.TARGET_NICHE || 'auto').trim().toLowerCase();
  const validNiches: NicheId[] = ['pertanian', 'kesehatan', 'keuangan', 'fakta_unik'];
  const niche: NicheId =
    rawNiche !== 'auto' && validNiches.includes(rawNiche as NicheId)
      ? (rawNiche as NicheId)
      : getTodayNiche();
  console.log(`[CI] Target niche: ${niche}`);

  // 4. Determine target platforms
  const rawPlatforms = (process.env.TARGET_PLATFORMS || 'youtube,tiktok,export')
    .split(',')
    .map((p) => p.trim().toLowerCase())
    .filter((p): p is PlatformId =>
      ['youtube', 'tiktok', 'facebook', 'export'].includes(p)
    );
  const platforms: PlatformId[] = dryRun
    ? ['export']
    : rawPlatforms.length > 0
    ? rawPlatforms
    : ['export'];

  // 4b. Inspect live YouTube performance to guide viral hook & topic selection
  const ytPerf = await fetchYoutubePerformance(10);
  if (ytPerf.ok) {
    console.log(
      `[CI] [YT ANALYTICS] Channel "${ytPerf.channelTitle}": ${ytPerf.subscribers} subs, ${ytPerf.totalChannelViews} total views, avg ${ytPerf.avgViews} views/video, avg like rate ${ytPerf.avgLikeRatePct}%, ${ytPerf.totalRecentComments} comments`
    );
  }

  // 5. Generate draft storyboard (guided by real channel performance when available)
  const episodeNumber = history.filter((h) => h.niche === niche).length + 1;
  const nicheLabelMap: Record<NicheId, string> = {
    pertanian: 'Tani Cerdas',
    keuangan: 'Dompet Pintar',
    kesehatan: 'Hidup Sehat',
    fakta_unik: 'Fakta Unik',
  };
  const draft = await generateProjectFromIdea({
    niche,
    performanceHint: ytPerf.ok ? ytPerf.winningPromptHint : undefined,
  });
  draft.description = `📺 Seri ${nicheLabelMap[niche]} — EP ${episodeNumber}\n${draft.description}`;
  saveProject(draft);
  console.log(`[CI] Draft dibuat (EP ${episodeNumber}): "${draft.title}" (${draft.scenes.length} adegan)`);

  // 6. Render 1080x1920 30fps HD MP4 + thumbnail
  const rendered = await renderProjectVideo(draft);
  console.log(`[CI] Video dirender: ${rendered.totalDurationSec}s (${rendered.videoPath})`);

  // 7. Publish or export bundle
  const logs = await publishProjectToPlatforms(rendered, platforms);
  for (const l of logs) {
    console.log(`[CI] [${l.platform.toUpperCase()}] ${l.status}: ${l.message}`);
  }

  // 7b. Sync rotated TikTok tokens back to GitHub Secrets if SECRETS_SYNC_TOKEN is configured
  const latestSettings = (await import('../db.js')).getSettings();
  const tiktokAccessRotated =
    Boolean(latestSettings.tiktokAccessToken) &&
    latestSettings.tiktokAccessToken !== (process.env.TIKTOK_ACCESS_TOKEN || '');
  const tiktokRefreshRotated =
    Boolean(latestSettings.tiktokRefreshToken) &&
    latestSettings.tiktokRefreshToken !== (process.env.TIKTOK_REFRESH_TOKEN || '');
  if ((tiktokAccessRotated || tiktokRefreshRotated) && process.env.GITHUB_REPOSITORY) {
    const syncToken = process.env.SECRETS_SYNC_TOKEN || '';
    if (syncToken) {
      const { execFileSync } = await import('node:child_process');
      const repo = process.env.GITHUB_REPOSITORY;
      const syncEnv = { ...process.env, GH_TOKEN: syncToken };
      try {
        if (tiktokAccessRotated) {
          execFileSync('gh', ['secret', 'set', 'TIKTOK_ACCESS_TOKEN', '-R', repo], {
            input: latestSettings.tiktokAccessToken,
            env: syncEnv,
            stdio: ['pipe', 'ignore', 'pipe'],
          });
        }
        if (tiktokRefreshRotated) {
          execFileSync('gh', ['secret', 'set', 'TIKTOK_REFRESH_TOKEN', '-R', repo], {
            input: latestSettings.tiktokRefreshToken,
            env: syncEnv,
            stdio: ['pipe', 'ignore', 'pipe'],
          });
        }
        console.log('[CI] [TIKTOK] Token baru hasil rotasi berhasil disinkronkan ke GitHub Secrets.');
      } catch (err) {
        console.warn(`[CI] [TIKTOK] Gagal menyinkronkan token hasil rotasi ke GitHub Secrets: ${(err as Error).message}`);
      }
    } else {
      console.warn(
        '[CI] [TIKTOK] Token TikTok mengalami rotasi, tetapi SECRETS_SYNC_TOKEN belum diset sehingga token baru tidak tersimpan untuk run berikutnya.'
      );
    }
  }

  // 8. Persist used topic to git-tracked JSON
  history.push({
    niche: rendered.niche,
    title: rendered.title,
    slug: rendered.slug,
    usedAt: new Date().toISOString(),
  });
  saveCiHistory(history);

  // 9. Write GitHub Actions Step Summary
  const rows = logs
    .map(
      (l) =>
        `| ${l.platform.toUpperCase()} | \`${l.status}\` | ${l.remoteUrl ? `[Lihat](${l.remoteUrl}) — ` : ''}${l.message.replace(/\|/g, '/')} |`
    )
    .join('\n');

  const analyticsMd = ytPerf.ok
    ? `\n### 📊 Review Performa YouTube (${ytPerf.channelTitle})\n- **Subscribers:** ${ytPerf.subscribers} | **Total Views:** ${ytPerf.totalChannelViews} | **Avg Views (10 terakhir):** ${ytPerf.avgViews} | **Avg Like Rate:** ${ytPerf.avgLikeRatePct}%\n${ytPerf.bestVideo ? `- **Video Terbaik:** [${ytPerf.bestVideo.title}](${ytPerf.bestVideo.url}) (${ytPerf.bestVideo.views} views, ${ytPerf.bestVideo.likes} likes, ${ytPerf.bestVideo.comments} komen)\n` : ''}${ytPerf.diagnosis.map((d) => `- 💡 ${d}`).join('\n')}\n`
    : '';

  writeStepSummary(`
## 🎬 ToonFlow Studio — Daily Autopilot Summary
- **Judul:** ${rendered.title}
- **Niche:** \`${rendered.niche}\`
- **Durasi:** **${rendered.totalDurationSec.toFixed(1)} detik** (${rendered.totalDurationSec >= 60 ? '✅ Lolos Creator Rewards >60d' : '⚠️ <60d'})
- **Skor Monetisasi:** **${rendered.monetizationScore?.total ?? 0}/100**
- **Mode Dry-Run:** \`${dryRun}\`

| Platform | Status | Detail |
| --- | --- | --- |
${rows}
${analyticsMd}
`);
}

main().catch((err) => {
  console.error('[CI AUTOPILOT FAILED]', err);
  process.exit(1);
});
