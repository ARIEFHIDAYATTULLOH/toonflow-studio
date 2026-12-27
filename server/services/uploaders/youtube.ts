import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import type { AppSettings, VideoProject } from '../../../shared/types.js';
import { getSettings, listAffiliates, updateSettings } from '../../db.js';

const pendingStates = new Map<string, number>();
const OAUTH_TTL_MS = 10 * 60 * 1000;

export function buildYoutubeAuthUrl(settings: AppSettings): string {
  const now = Date.now();
  for (const [key, expiry] of pendingStates) if (expiry <= now) pendingStates.delete(key);
  const state = crypto.randomBytes(32).toString('hex');
  pendingStates.set(state, now + OAUTH_TTL_MS);
  const params = new URLSearchParams({
    client_id: settings.youtubeClientId,
    redirect_uri: settings.youtubeRedirectUri,
    response_type: 'code',
    state,
    access_type: 'offline',
    prompt: 'consent',
    scope: [
      'https://www.googleapis.com/auth/youtube.upload',
      'https://www.googleapis.com/auth/youtube.readonly',
      'https://www.googleapis.com/auth/youtube.force-ssl',
    ].join(' '),
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

export async function exchangeYoutubeCode(code: string, state: string): Promise<{ channelTitle: string }> {
  const expiry = pendingStates.get(state);
  pendingStates.delete(state);
  if (!state || !expiry || expiry <= Date.now()) throw new Error('OAuth YouTube state tidak valid atau kedaluwarsa. Silakan ulangi proses koneksi.');
  const settings = getSettings();
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: settings.youtubeClientId,
      client_secret: settings.youtubeClientSecret,
      redirect_uri: settings.youtubeRedirectUri,
      grant_type: 'authorization_code',
    }),
  });
  const data: any = await res.json();
  if (!res.ok || !data.access_token) {
    throw new Error(`YouTube token exchange gagal: ${JSON.stringify(data)}`);
  }

  let channelTitle = 'YouTube Channel';
  try {
    const chRes = await fetch('https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true', {
      headers: { Authorization: `Bearer ${data.access_token}` },
    });
    const chData: any = await chRes.json();
    channelTitle = chData?.items?.[0]?.snippet?.title || channelTitle;
  } catch {
    // ignore channel lookup errors
  }

  updateSettings({
    youtubeAccessToken: data.access_token,
    youtubeRefreshToken: data.refresh_token || settings.youtubeRefreshToken,
    youtubeAccessTokenExpiresAt: Date.now() + Math.max(0, Number(data.expires_in || 3600) - 60) * 1000,
    youtubeChannelTitle: channelTitle,
  });

  return { channelTitle };
}

async function refreshYoutubeTokenOnce(): Promise<string> {
  const settings = getSettings();
  if (!settings.youtubeRefreshToken && !settings.youtubeAccessToken) {
    throw new Error('YouTube belum terhubung. Buka Koneksi & Pengaturan untuk OAuth2.');
  }
  const hasKnownExpiry = Number(settings.youtubeAccessTokenExpiresAt) > 0;
  if (settings.youtubeAccessToken && hasKnownExpiry && settings.youtubeAccessTokenExpiresAt > Date.now() + 60_000) {
    return settings.youtubeAccessToken;
  }
  if (!settings.youtubeRefreshToken) {
    if (settings.youtubeAccessToken && !hasKnownExpiry) return settings.youtubeAccessToken;
    throw new Error('Access token YouTube sudah kedaluwarsa dan refresh token tidak tersedia. Hubungkan ulang akun YouTube.');
  }

  try {
    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: settings.youtubeClientId,
        client_secret: settings.youtubeClientSecret,
        refresh_token: settings.youtubeRefreshToken,
        grant_type: 'refresh_token',
      }),
    });
    const data: any = await res.json();
    if (res.ok && data.access_token) {
      updateSettings({
        youtubeAccessToken: data.access_token,
        youtubeAccessTokenExpiresAt: Date.now() + Math.max(0, Number(data.expires_in || 3600) - 60) * 1000,
      });
      return data.access_token;
    }
    const reason = data?.error_description || data?.error || `HTTP ${res.status}`;
    if (settings.youtubeAccessToken && (!hasKnownExpiry || settings.youtubeAccessTokenExpiresAt > Date.now())) {
      console.warn(`[youtube] Refresh token gagal; memakai access token lama yang masih dapat digunakan: ${reason}`);
      return settings.youtubeAccessToken;
    }
    throw new Error(`Refresh token YouTube gagal: ${reason}. Hubungkan ulang akun YouTube.`);
  } catch (err) {
    if (settings.youtubeAccessToken && (!hasKnownExpiry || settings.youtubeAccessTokenExpiresAt > Date.now())) {
      console.warn(`[youtube] Refresh token gagal; memakai access token lama yang masih dapat digunakan: ${(err as Error).message}`);
      return settings.youtubeAccessToken;
    }
    throw err;
  }
}

let pendingYoutubeToken: Promise<string> | null = null;
export function getValidYoutubeAccessToken(): Promise<string> {
  if (!pendingYoutubeToken) {
    pendingYoutubeToken = refreshYoutubeTokenOnce().finally(() => {
      pendingYoutubeToken = null;
    });
  }
  return pendingYoutubeToken;
}

export async function uploadToYouTube(
  project: VideoProject,
  videoAbsPath: string,
  publishAtIso?: string,
  thumbnailAbsPath?: string
): Promise<{ remoteId: string; remoteUrl: string; message: string }> {
  if (!fs.existsSync(videoAbsPath)) {
    throw new Error(`File video tidak ditemukan: ${videoAbsPath}`);
  }
  const accessToken = await getValidYoutubeAccessToken();
  const aff = listAffiliates().find((a) => a.id === project.affiliateId && a.active);

  const tags = [
    ...new Set([
      ...project.hashtags.map((h) => h.replace(/^#/, '')).filter(Boolean),
      'Shorts',
      'YouTubeShorts',
      'AnimasiIndonesia',
      'CeritaAnimasi',
      'EdukasiIndonesia',
      'FaktaUnik',
      'TipsPraktis',
    ]),
  ].slice(0, 20);

  const titleWithShort = project.title.includes('#Shorts')
    ? project.title.slice(0, 100)
    : `${project.title.slice(0, 91)} #Shorts`;

  const descLines = [
    `🔥 ${project.hookText || project.title}`,
    '',
    project.description,
    '',
    `💬 ${project.ctaQuestion}`,
    '👍 Jangan lupa LIKE, KOMEN, & SUBSCRIBE biar nggak ketinggalan cerita animasi edukasi seru setiap hari!',
    ...(aff ? ['', `🛒 ${aff.ctaTemplate}`, aff.url] : []),
    '',
    `${[...new Set([...project.hashtags, '#Shorts', '#AnimasiIndonesia', '#Edukasi'])].join(' ')}`,
  ];

  const metadata = {
    snippet: {
      title: titleWithShort,
      description: descLines.join('\n'),
      tags,
      // Category 27 = Education (matches educational Shorts audience far better than People & Blogs)
      categoryId: '27',
      defaultLanguage: 'id',
      defaultAudioLanguage: 'id',
    },
    status: publishAtIso
      ? { privacyStatus: 'private', publishAt: publishAtIso, selfDeclaredMadeForKids: false }
      : { privacyStatus: 'public', selfDeclaredMadeForKids: false },
  };

  const fileSize = fs.statSync(videoAbsPath).size;
  const initRes = await fetch(
    'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Length': String(fileSize),
        'X-Upload-Content-Type': 'video/mp4',
      },
      body: JSON.stringify(metadata),
    }
  );

  if (!initRes.ok) {
    throw new Error(`YouTube init upload gagal (${initRes.status}): ${await initRes.text()}`);
  }

  const uploadUrl = initRes.headers.get('location');
  if (!uploadUrl) {
    throw new Error('YouTube tidak mengembalikan resumable upload URL.');
  }

  const videoBuffer = fs.readFileSync(videoAbsPath);
  const uploadRes = await fetch(uploadUrl, {
    method: 'PUT',
    headers: {
      'Content-Type': 'video/mp4',
      'Content-Length': String(fileSize),
    },
    body: videoBuffer,
  });

  const data: any = await uploadRes.json();
  if (!uploadRes.ok || !data.id) {
    throw new Error(`YouTube upload gagal (${uploadRes.status}): ${JSON.stringify(data)}`);
  }

  const videoId: string = data.id;
  const extras: string[] = [];

  // Best-effort custom thumbnail upload (helps Search/Channel grid CTR)
  if (thumbnailAbsPath && fs.existsSync(thumbnailAbsPath)) {
    try {
      const thumbBuf = fs.readFileSync(thumbnailAbsPath);
      const tRes = await fetch(
        `https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${encodeURIComponent(videoId)}&uploadType=media`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'image/png',
            'Content-Length': String(thumbBuf.length),
          },
          body: thumbBuf,
        }
      );
      if (tRes.ok) extras.push('thumbnail HD terpasang');
    } catch {
      // non-fatal (unverified channels may not allow custom thumbnails)
    }
  }

  // Auto-post engaging first comment to jumpstart algorithm discussion (public videos only)
  if (!publishAtIso && project.ctaQuestion?.trim()) {
    try {
      const commentLines = [
        `👇 ${project.ctaQuestion.trim()}`,
        'Tulis jawabanmu di bawah ya! Jangan lupa LIKE & SUBSCRIBE biar besok ketemu cerita seru lagi 🔥',
        ...(aff ? [`🛒 ${aff.ctaTemplate} ${aff.url}`] : []),
      ];
      const cRes = await fetch('https://www.googleapis.com/youtube/v3/commentThreads?part=snippet', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          snippet: {
            videoId,
            topLevelComment: {
              snippet: { textOriginal: commentLines.join('\n') },
            },
          },
        }),
      });
      if (cRes.ok) extras.push('komentar pertama otomatis diposting');
    } catch {
      // non-fatal
    }
  }

  const remoteUrl = `https://youtube.com/shorts/${videoId}`;
  const extraText = extras.length > 0 ? ` (${extras.join(', ')})` : '';
  return {
    remoteId: videoId,
    remoteUrl,
    message: publishAtIso
      ? `Berhasil dijadwalkan di YouTube Shorts (${path.basename(videoAbsPath)})${extraText}`
      : `Berhasil tayang di YouTube Shorts!${extraText}`,
  };
}
