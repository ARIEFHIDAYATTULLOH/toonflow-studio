import fs from 'node:fs';
import path from 'node:path';
import type { AppSettings } from '../../shared/types.js';
import { DATA_DIR, deleteAffiliate, listAffiliates, saveAffiliate, updateSettings } from '../db.js';
import {
  autoReplyTikTokBusinessComments,
  autoReplyYouTubeComments,
} from '../services/commentAutoReply.js';
import { fetchYoutubePerformance } from '../services/youtubeAnalytics.js';

const REPLIED_FILE = path.join(DATA_DIR, 'ci-replied-comments.json');

function loadRepliedIds(): Set<string> {
  if (!fs.existsSync(REPLIED_FILE)) return new Set();
  try {
    const arr = JSON.parse(fs.readFileSync(REPLIED_FILE, 'utf-8'));
    return new Set(Array.isArray(arr) ? arr.map(String) : []);
  } catch {
    return new Set();
  }
}

function saveRepliedIds(ids: Set<string>): void {
  fs.mkdirSync(path.dirname(REPLIED_FILE), { recursive: true });
  const list = [...ids].slice(-1000);
  fs.writeFileSync(REPLIED_FILE, JSON.stringify(list, null, 2) + '\n', 'utf-8');
}

function hydrateEnv(): void {
  const env = process.env;
  const patch: Partial<AppSettings> = {};
  if (env.CHANNEL_HANDLE) patch.channelHandle = env.CHANNEL_HANDLE;
  if (env.GEMINI_API_KEY) patch.geminiApiKey = env.GEMINI_API_KEY;
  if (env.YOUTUBE_CLIENT_ID) patch.youtubeClientId = env.YOUTUBE_CLIENT_ID;
  if (env.YOUTUBE_CLIENT_SECRET) patch.youtubeClientSecret = env.YOUTUBE_CLIENT_SECRET;
  if (env.YOUTUBE_REFRESH_TOKEN) patch.youtubeRefreshToken = env.YOUTUBE_REFRESH_TOKEN;
  if (Object.keys(patch).length > 0) updateSettings(patch);

  for (const aff of listAffiliates()) {
    if (aff.url.includes('contoh-')) deleteAffiliate(aff.id);
  }
  if (env.AFFILIATE_URL && env.AFFILIATE_URL.trim()) {
    saveAffiliate({
      id: 'ci-default-affiliate',
      name: env.AFFILIATE_NAME?.trim() || 'Produk Rekomendasi Pilihan',
      niche: 'pertanian',
      url: env.AFFILIATE_URL.trim(),
      ctaTemplate: env.AFFILIATE_CTA?.trim() || 'Rekomendasi produk cek link di sini:',
      estimatedCommissionRp: 8500,
      active: true,
    });
  }
}

function writeSummary(md: string): void {
  const p = process.env.GITHUB_STEP_SUMMARY;
  if (p) fs.appendFileSync(p, md + '\n', 'utf-8');
}

async function main() {
  const dryRun = String(process.env.DRY_RUN || '').toLowerCase() === 'true';
  console.log(`=== ToonFlow Studio AI Auto-Reply Comments (dryRun=${dryRun}) ===`);
  hydrateEnv();

  const repliedIds = loadRepliedIds();
  const [yt, tt, ytPerf] = await Promise.all([
    autoReplyYouTubeComments(repliedIds, { dryRun, maxReplies: 10 }),
    autoReplyTikTokBusinessComments(repliedIds, { dryRun, maxReplies: 10 }),
    fetchYoutubePerformance(10),
  ]);

  console.log(`[YT] ${yt.status}: ${yt.message}`);
  console.log(`[TT] ${tt.status}: ${tt.message}`);
  if (ytPerf.ok) {
    console.log(
      `[YT STATS] ${ytPerf.channelTitle}: ${ytPerf.subscribers} subs, ${ytPerf.totalChannelViews} views, avg ${ytPerf.avgViews} views/video, avg like ${ytPerf.avgLikeRatePct}%`
    );
  }

  if (!dryRun) saveRepliedIds(repliedIds);

  const lines = [...yt.replies, ...tt.replies].map(
    (r) => `| ${r.platform.toUpperCase()} | ${r.author} | ${r.commentText.replace(/\|/g, '/').slice(0, 80)} | ${r.replyText.replace(/\|/g, '/')} |`
  );

  const perfMd = ytPerf.ok
    ? `\n### 📊 Snapshot Performa YouTube (${ytPerf.channelTitle})\n- **Subscribers:** ${ytPerf.subscribers} | **Total Views:** ${ytPerf.totalChannelViews} | **Avg Views:** ${ytPerf.avgViews} | **Avg Like Rate:** ${ytPerf.avgLikeRatePct}%\n${ytPerf.diagnosis.map((d) => `- 💡 ${d}`).join('\n')}\n`
    : '';

  writeSummary(`
## 💬 ToonFlow Studio — Auto-Reply Komentar Summary
- **YouTube:** \`${yt.status}\` — ${yt.message}
- **TikTok:** \`${tt.status}\` — ${tt.message}
- **Dry-Run:** \`${dryRun}\`

${lines.length > 0 ? `| Platform | Penonton | Komentar | Balasan AI |\n| --- | --- | --- | --- |\n${lines.join('\n')}` : '_Tidak ada balasan baru pada run ini._'}
${perfMd}
`);
}

main().catch((err) => {
  console.error('[CI AUTO-REPLY FAILED]', err);
  process.exit(1);
});
