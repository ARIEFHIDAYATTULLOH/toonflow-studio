import fs from 'node:fs';
import type { VideoProject } from '../../../shared/types.js';
import { getSettings, listAffiliates, updateSettings } from '../../db.js';

export async function testFacebookPageConnection(
  pageId: string,
  pageAccessToken: string
): Promise<{ name: string; followers?: number }> {
  const url = `https://graph.facebook.com/v21.0/${encodeURIComponent(pageId)}?fields=id,name,followers_count`;
  // Keep the Page token out of the URL so it is less likely to be copied into
  // browser history, reverse-proxy access logs, or diagnostic URL captures.
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${pageAccessToken}` },
  });
  const data: any = await res.json();
  if (!res.ok || data.error) {
    throw new Error(`Facebook Graph API error: ${data?.error?.message || res.status}`);
  }
  updateSettings({
    facebookPageId: pageId,
    facebookPageAccessToken: pageAccessToken,
    facebookPageName: data.name || 'Facebook Page',
  });
  return { name: data.name, followers: data.followers_count };
}

export async function uploadToFacebookReels(
  project: VideoProject,
  videoAbsPath: string
): Promise<{ remoteId: string; remoteUrl?: string; message: string }> {
  const settings = getSettings();
  if (!settings.facebookPageId || !settings.facebookPageAccessToken) {
    throw new Error('Facebook Page belum terhubung. Isi Page ID & Page Access Token di Pengaturan.');
  }
  if (!fs.existsSync(videoAbsPath)) {
    throw new Error(`File video tidak ditemukan: ${videoAbsPath}`);
  }

  const pageId = settings.facebookPageId;
  const token = settings.facebookPageAccessToken;
  const aff = listAffiliates().find((a) => a.id === project.affiliateId && a.active);
  const fileBuf = fs.readFileSync(videoAbsPath);

  // Step 1: Start Reel upload session
  const startRes = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(pageId)}/video_reels`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      upload_phase: 'start',
      access_token: token,
    }),
  });
  const startData: any = await startRes.json();
  if (!startRes.ok || !startData.video_id || !startData.upload_url) {
    throw new Error(`Facebook Reels start gagal: ${JSON.stringify(startData)}`);
  }

  // Step 2: Upload binary to rupload.facebook.com
  const uploadRes = await fetch(startData.upload_url, {
    method: 'POST',
    headers: {
      Authorization: `OAuth ${token}`,
      offset: '0',
      file_size: String(fileBuf.length),
      'Content-Type': 'application/octet-stream',
    },
    body: fileBuf,
  });
  if (!uploadRes.ok) {
    throw new Error(`Facebook Reels upload binary gagal (${uploadRes.status}): ${await uploadRes.text()}`);
  }

  // Step 3: Finish & Publish Reel
  const caption = [
    project.title,
    '',
    project.description,
    '',
    project.ctaQuestion,
    ...(aff ? ['', `🛒 ${aff.ctaTemplate} ${aff.url}`] : []),
    '',
    project.hashtags.join(' '),
  ].join('\n');

  const finishParams = new URLSearchParams({
    access_token: token,
    video_id: startData.video_id,
    upload_phase: 'finish',
    video_state: 'PUBLISHED',
    description: caption,
  });
  const finishRes = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(pageId)}/video_reels`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: finishParams,
  });
  const finishData: any = await finishRes.json();
  if (!finishRes.ok || finishData.error) {
    throw new Error(`Facebook Reels finish gagal: ${JSON.stringify(finishData)}`);
  }

  return {
    remoteId: startData.video_id,
    remoteUrl: `https://www.facebook.com/reel/${startData.video_id}`,
    message: 'Berhasil tayang di Facebook Reels!',
  };
}
