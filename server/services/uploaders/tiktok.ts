import crypto from 'node:crypto';
import fs from 'node:fs';
import type { AppSettings, VideoProject } from '../../../shared/types.js';
import { getSettings, listAffiliates, updateSettings } from '../../db.js';

let pendingCodeVerifier = '';

export function buildTikTokAuthUrl(settings: AppSettings): string {
  // TikTok Login Kit for Desktop requires PKCE with HEX-encoded SHA-256 code_challenge
  pendingCodeVerifier = crypto.randomBytes(32).toString('hex');
  const codeChallenge = crypto
    .createHash('sha256')
    .update(pendingCodeVerifier)
    .digest('hex');

  const scopes =
    settings.tiktokPostMode === 'DIRECT_POST' || settings.tiktokPostMode === 'DIRECT_POST_PRIVATE'
      ? 'user.info.basic,video.upload,video.publish'
      : 'user.info.basic,video.upload';

  const params = new URLSearchParams({
    client_key: settings.tiktokClientKey,
    response_type: 'code',
    scope: scopes,
    redirect_uri: settings.tiktokRedirectUri,
    state: 'toonflow_oauth',
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
  });
  return `https://www.tiktok.com/v2/auth/authorize/?${params.toString()}`;
}

export async function exchangeTikTokCode(code: string): Promise<{ username: string }> {
  const settings = getSettings();
  const bodyParams: Record<string, string> = {
    client_key: settings.tiktokClientKey,
    client_secret: settings.tiktokClientSecret,
    code,
    grant_type: 'authorization_code',
    redirect_uri: settings.tiktokRedirectUri,
  };
  if (pendingCodeVerifier) {
    bodyParams.code_verifier = pendingCodeVerifier;
  }

  const res = await fetch('https://open.tiktokapis.com/v2/oauth/token/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(bodyParams),
  });
  const data: any = await res.json();
  if (!res.ok || !data.access_token) {
    throw new Error(`TikTok token exchange gagal: ${JSON.stringify(data)}`);
  }

  let username = 'TikTok Creator';
  try {
    const infoRes = await fetch('https://open.tiktokapis.com/v2/user/info/?fields=open_id,display_name', {
      headers: { Authorization: `Bearer ${data.access_token}` },
    });
    const info: any = await infoRes.json();
    username = info?.data?.user?.display_name || username;
  } catch {
    // ignore
  }

  updateSettings({
    tiktokAccessToken: data.access_token,
    tiktokRefreshToken: data.refresh_token || settings.tiktokRefreshToken,
    tiktokUsername: username,
  });

  return { username };
}

async function getValidTikTokToken(): Promise<string> {
  const settings = getSettings();
  if (!settings.tiktokAccessToken && !settings.tiktokRefreshToken) {
    throw new Error('TikTok belum terhubung. Buka Koneksi & Pengaturan untuk login TikTok API.');
  }
  if (!settings.tiktokRefreshToken) return settings.tiktokAccessToken;

  try {
    const res = await fetch('https://open.tiktokapis.com/v2/oauth/token/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_key: settings.tiktokClientKey,
        client_secret: settings.tiktokClientSecret,
        grant_type: 'refresh_token',
        refresh_token: settings.tiktokRefreshToken,
      }),
    });
    const data: any = await res.json();
    if (res.ok && data.access_token) {
      updateSettings({
        tiktokAccessToken: data.access_token,
        tiktokRefreshToken: data.refresh_token || settings.tiktokRefreshToken,
      });
      return data.access_token;
    }
  } catch {
    // keep existing token
  }
  return settings.tiktokAccessToken;
}

export async function uploadToTikTok(
  project: VideoProject,
  videoAbsPath: string
): Promise<{ remoteId: string; remoteUrl?: string; message: string }> {
  if (!fs.existsSync(videoAbsPath)) {
    throw new Error(`File video tidak ditemukan: ${videoAbsPath}`);
  }
  const settings = getSettings();
  const accessToken = await getValidTikTokToken();
  const aff = listAffiliates().find((a) => a.id === project.affiliateId && a.active);
  const videoSize = fs.statSync(videoAbsPath).size;

  const caption = [
    project.description,
    project.ctaQuestion,
    ...(aff ? [`Cek rekomendasi produk di link bio! (${aff.name})`] : []),
    project.hashtags.join(' '),
  ]
    .filter(Boolean)
    .join('\n\n')
    .slice(0, 2100);

  const isDirect =
    settings.tiktokPostMode === 'DIRECT_POST' || settings.tiktokPostMode === 'DIRECT_POST_PRIVATE';
  const privacyLevel =
    settings.tiktokPostMode === 'DIRECT_POST' ? 'PUBLIC_TO_EVERYONE' : 'SELF_ONLY';
  const initEndpoint = isDirect
    ? 'https://open.tiktokapis.com/v2/post/publish/video/init/'
    : 'https://open.tiktokapis.com/v2/post/publish/inbox/video/init/';

  const body = isDirect
    ? {
        post_info: {
          title: caption,
          privacy_level: privacyLevel,
          disable_duet: false,
          disable_comment: false,
          disable_stitch: false,
        },
        source_info: {
          source: 'FILE_UPLOAD',
          video_size: videoSize,
          chunk_size: videoSize,
          total_chunk_count: 1,
        },
      }
    : {
        source_info: {
          source: 'FILE_UPLOAD',
          video_size: videoSize,
          chunk_size: videoSize,
          total_chunk_count: 1,
        },
      };

  const initRes = await fetch(initEndpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json; charset=UTF-8',
    },
    body: JSON.stringify(body),
  });
  const initData: any = await initRes.json();
  if (!initRes.ok || !initData?.data?.upload_url) {
    throw new Error(`TikTok init gagal (${initRes.status}): ${JSON.stringify(initData)}`);
  }

  const videoBuf = fs.readFileSync(videoAbsPath);
  const putRes = await fetch(initData.data.upload_url, {
    method: 'PUT',
    headers: {
      'Content-Type': 'video/mp4',
      'Content-Length': String(videoSize),
      'Content-Range': `bytes 0-${videoSize - 1}/${videoSize}`,
    },
    body: videoBuf,
  });

  if (!putRes.ok) {
    throw new Error(`TikTok upload binary gagal (${putRes.status}): ${await putRes.text()}`);
  }

  const publishId = initData.data.publish_id || 'unknown';

  // Poll TikTok publish status to verify real delivery / catch silent rejections
  let finalStatus = 'PROCESSING';
  let failReason = '';
  for (let attempt = 1; attempt <= 6; attempt++) {
    await new Promise((r) => setTimeout(r, 3000));
    try {
      const stRes = await fetch('https://open.tiktokapis.com/v2/post/publish/status/fetch/', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json; charset=UTF-8',
        },
        body: JSON.stringify({ publish_id: publishId }),
      });
      const stData: any = await stRes.json();
      const st = stData?.data?.status;
      if (st) {
        finalStatus = st;
        if (st === 'FAILED') {
          failReason = stData?.data?.fail_reason || JSON.stringify(stData?.error || stData);
          break;
        }
        if (st === 'SEND_TO_USER_INBOX' || st === 'PUBLISH_COMPLETE') {
          break;
        }
      }
    } catch {
      // ignore transient status poll errors
    }
  }

  if (finalStatus === 'FAILED') {
    throw new Error(`TikTok menolak video (${failReason || 'unknown'}) — publish_id: ${publishId}`);
  }

  return {
    remoteId: publishId,
    message: isDirect
      ? `Berhasil Direct Post [${privacyLevel}] (status: ${finalStatus}, publish_id: ${publishId}).`
      : `Terkirim ke Inbox Draft TikTok (status: ${finalStatus}, publish_id: ${publishId}). Cek aplikasi TikTok HP → Kotak Masuk → Notifikasi Sistem.`,
  };
}
