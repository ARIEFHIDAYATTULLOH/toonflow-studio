import fs from 'node:fs';
import path from 'node:path';
import type { AppSettings, VideoProject } from '../../../shared/types.js';
import { getSettings, listAffiliates, updateSettings } from '../../db.js';

export function buildYoutubeAuthUrl(settings: AppSettings): string {
  const params = new URLSearchParams({
    client_id: settings.youtubeClientId,
    redirect_uri: settings.youtubeRedirectUri,
    response_type: 'code',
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

export async function exchangeYoutubeCode(code: string): Promise<{ channelTitle: string }> {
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
    youtubeChannelTitle: channelTitle,
  });

  return { channelTitle };
}

export async function getValidYoutubeAccessToken(): Promise<string> {
  const settings = getSettings();
  if (!settings.youtubeRefreshToken && !settings.youtubeAccessToken) {
    throw new Error('YouTube belum terhubung. Buka Koneksi & Pengaturan untuk OAuth2.');
  }
  if (!settings.youtubeRefreshToken) return settings.youtubeAccessToken;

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
  if (!res.ok || !data.access_token) {
    return settings.youtubeAccessToken;
  }
  updateSettings({ youtubeAccessToken: data.access_token });
  return data.access_token;
}

export async function uploadToYouTube(
  project: VideoProject,
  videoAbsPath: string,
  publishAtIso?: string
): Promise<{ remoteId: string; remoteUrl: string; message: string }> {
  if (!fs.existsSync(videoAbsPath)) {
    throw new Error(`File video tidak ditemukan: ${videoAbsPath}`);
  }
  const accessToken = await getValidYoutubeAccessToken();
  const aff = listAffiliates().find((a) => a.id === project.affiliateId && a.active);

  const tags = project.hashtags.map((h) => h.replace(/^#/, '')).filter(Boolean);
  const titleWithShort = project.title.includes('#Shorts')
    ? project.title.slice(0, 100)
    : `${project.title.slice(0, 91)} #Shorts`;

  const descLines = [
    project.description,
    '',
    project.ctaQuestion,
    ...(aff ? ['', `🛒 ${aff.ctaTemplate}`, aff.url] : []),
    '',
    `${project.hashtags.join(' ')} #Shorts`,
  ];

  const metadata = {
    snippet: {
      title: titleWithShort,
      description: descLines.join('\n'),
      tags: [...tags, 'Shorts', 'AnimasiIndonesia', 'ToonFlow'],
      categoryId: project.niche === 'fakta_unik' ? '27' : '22',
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

  const remoteUrl = `https://youtube.com/shorts/${data.id}`;
  return {
    remoteId: data.id,
    remoteUrl,
    message: publishAtIso
      ? `Berhasil dijadwalkan di YouTube Shorts (${path.basename(videoAbsPath)})`
      : `Berhasil tayang di YouTube Shorts!`,
  };
}
