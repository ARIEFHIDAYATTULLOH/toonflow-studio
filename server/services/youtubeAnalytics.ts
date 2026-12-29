import { getSettings } from '../db.js';
import { getValidYoutubeAccessToken } from './uploaders/youtube.js';

export interface YoutubeVideoMetric {
  videoId: string;
  title: string;
  publishedAt: string;
  views: number;
  likes: number;
  comments: number;
  likeRatePct: number;
  commentRatePct: number;
  url: string;
}

export interface YoutubePerformanceReport {
  ok: boolean;
  channelTitle?: string;
  subscribers: number;
  totalChannelViews: number;
  totalChannelVideos: number;
  recentVideos: YoutubeVideoMetric[];
  avgViews: number;
  avgLikeRatePct: number;
  totalRecentComments: number;
  bestVideo?: YoutubeVideoMetric;
  diagnosis: string[];
  winningPromptHint?: string;
  error?: string;
}

/**
 * Fetches real YouTube channel & recent video performance via YouTube Data API v3
 * (uses existing youtube.readonly OAuth scope) and produces actionable growth hints.
 */
export async function fetchYoutubePerformance(maxVideos = 10): Promise<YoutubePerformanceReport> {
  const settings = getSettings();
  if (!settings.youtubeRefreshToken && !settings.youtubeAccessToken) {
    return {
      ok: false,
      subscribers: 0,
      totalChannelViews: 0,
      totalChannelVideos: 0,
      recentVideos: [],
      avgViews: 0,
      avgLikeRatePct: 0,
      totalRecentComments: 0,
      diagnosis: ['YouTube belum terhubung OAuth2.'],
      error: 'YouTube belum terhubung.',
    };
  }

  try {
    const accessToken = await getValidYoutubeAccessToken();

    // 1. Channel stats & uploads playlist
    const chRes = await fetch(
      'https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics,contentDetails&mine=true',
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    const chData: any = await chRes.json();
    if (!chRes.ok || !chData?.items?.[0]) {
      throw new Error(`Gagal membaca statistik channel (${chRes.status}): ${JSON.stringify(chData)}`);
    }

    const ch = chData.items[0];
    const channelTitle = String(ch.snippet?.title || 'YouTube Channel');
    const subscribers = Number(ch.statistics?.subscriberCount || 0);
    const totalChannelViews = Number(ch.statistics?.viewCount || 0);
    const totalChannelVideos = Number(ch.statistics?.videoCount || 0);
    const uploadsPlaylistId = ch.contentDetails?.relatedPlaylists?.uploads;

    const recentVideos: YoutubeVideoMetric[] = [];
    if (uploadsPlaylistId) {
      const plRes = await fetch(
        `https://www.googleapis.com/youtube/v3/playlistItems?part=contentDetails&playlistId=${encodeURIComponent(uploadsPlaylistId)}&maxResults=${Math.min(20, maxVideos)}`,
        { headers: { Authorization: `Bearer ${accessToken}` } }
      );
      const plData: any = await plRes.json();
      const ids: string[] = (plData?.items || [])
        .map((it: any) => it?.contentDetails?.videoId)
        .filter(Boolean);

      if (ids.length > 0) {
        const vRes = await fetch(
          `https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics&id=${encodeURIComponent(ids.join(','))}`,
          { headers: { Authorization: `Bearer ${accessToken}` } }
        );
        const vData: any = await vRes.json();
        for (const item of vData?.items || []) {
          const views = Number(item.statistics?.viewCount || 0);
          const likes = Number(item.statistics?.likeCount || 0);
          const comments = Number(item.statistics?.commentCount || 0);
          const likeRatePct = views > 0 ? Math.round((likes / views) * 1000) / 10 : 0;
          const commentRatePct = views > 0 ? Math.round((comments / views) * 1000) / 10 : 0;
          recentVideos.push({
            videoId: item.id,
            title: String(item.snippet?.title || ''),
            publishedAt: String(item.snippet?.publishedAt || ''),
            views,
            likes,
            comments,
            likeRatePct,
            commentRatePct,
            url: `https://youtube.com/shorts/${item.id}`,
          });
        }
      }
    }

    const count = recentVideos.length;
    const avgViews = count > 0 ? Math.round(recentVideos.reduce((s, v) => s + v.views, 0) / count) : 0;
    const avgLikeRatePct =
      count > 0
        ? Math.round((recentVideos.reduce((s, v) => s + v.likeRatePct, 0) / count) * 10) / 10
        : 0;
    const totalRecentComments = recentVideos.reduce((s, v) => s + v.comments, 0);
    const bestVideo =
      recentVideos.length > 0
        ? [...recentVideos].sort((a, b) => b.views - a.views || b.likes - a.likes)[0]
        : undefined;

    const diagnosis: string[] = [];
    if (avgViews < 500) {
      diagnosis.push('Rata-rata views masih rendah (<500): perkuat hook 2 detik pertama, tempo narasi lebih cepat (+12%), dan durasi padat 61–67 detik.');
    } else if (avgViews < 2500) {
      diagnosis.push('Views mulai tumbuh: pertahankan konsistensi 2x/hari prime time & gunakan open-loop di tengah video agar AVD >85%.');
    } else {
      diagnosis.push('Distribusi Shorts sehat! Duplikasi pola topik pemenang dan dorong seri Part 2.');
    }

    if (avgLikeRatePct < 3.5) {
      diagnosis.push('Rasio Like rendah (<3.5%): sisipkan visual micro-CTA "Like kalau baru tahu!" di pertengahan video.');
    }
    if (totalRecentComments === 0) {
      diagnosis.push('Belum ada komentar penonton: gunakan pertanyaan debat A vs B dan auto-komentar pertama di setiap Shorts.');
    }
    if (subscribers < 100) {
      diagnosis.push('Tahap awal subscriber (<100): perjelas janji konten harian di CTA akhir agar penonton baru mau subscribe.');
    }

    const likeBoost = avgLikeRatePct < 2.5
      ? ' Rasio like masih di bawah 2.5%: WAJIB sisipkan 1 momen "fakta bikin kaget + ajakan like singkat" di adegan 5–6 dan pertanyaan pilihan mudah A vs B yang memancing debat di adegan 10.'
      : '';
    const winningPromptHint = bestVideo && bestVideo.views > 0
      ? `Video performa terbaik channel sejauh ini berjudul "${bestVideo.title}" (${bestVideo.views} views, ${bestVideo.likes} likes). Buat gaya hook & rasa penasaran yang sama kuatnya atau lebih tajam, dengan sudut pandang baru yang segar.${likeBoost}`
      : `Channel masih tahap awal pertumbuhan: wajib buka dengan hook kontras ekstrem 1.5 detik pertama, open loop di detik 3, dan pertanyaan debat A vs B di akhir untuk memancing komentar & subscribe.${likeBoost}`;

    return {
      ok: true,
      channelTitle,
      subscribers,
      totalChannelViews,
      totalChannelVideos,
      recentVideos,
      avgViews,
      avgLikeRatePct,
      totalRecentComments,
      bestVideo,
      diagnosis,
      winningPromptHint,
    };
  } catch (err) {
    return {
      ok: false,
      subscribers: 0,
      totalChannelViews: 0,
      totalChannelVideos: 0,
      recentVideos: [],
      avgViews: 0,
      avgLikeRatePct: 0,
      totalRecentComments: 0,
      diagnosis: [`Gagal mengambil analitik YouTube: ${(err as Error).message}`],
      error: (err as Error).message,
    };
  }
}
