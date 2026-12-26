import fs from 'node:fs';
import path from 'node:path';
import type { VideoProject } from '../../../shared/types.js';
import { EXPORTS_DIR, listAffiliates } from '../../db.js';

export function exportProjectBundle(
  project: VideoProject,
  videoAbsPath: string,
  thumbAbsPath?: string
): { exportDir: string; message: string } {
  const dateFolder = new Date().toISOString().slice(0, 10);
  const exportDir = path.join(EXPORTS_DIR, dateFolder, `${project.slug}-${project.id.slice(0, 6)}`);
  fs.mkdirSync(exportDir, { recursive: true });

  if (fs.existsSync(videoAbsPath)) {
    fs.copyFileSync(videoAbsPath, path.join(exportDir, 'video.mp4'));
  }
  if (thumbAbsPath && fs.existsSync(thumbAbsPath)) {
    fs.copyFileSync(thumbAbsPath, path.join(exportDir, 'thumbnail.png'));
  }

  const aff = listAffiliates().find((a) => a.id === project.affiliateId && a.active);
  const hashtagsLine = project.hashtags.join(' ');

  const youtubeMeta = [
    `JUDUL YOUTUBE SHORTS:`,
    `${project.title.slice(0, 91)} #Shorts`,
    '',
    `DESKRIPSI:`,
    project.description,
    '',
    project.ctaQuestion,
    ...(aff ? ['', `🛒 ${aff.ctaTemplate}`, aff.url] : []),
    '',
    `${hashtagsLine} #Shorts`,
    '',
    `TAGS:`,
    project.hashtags.map((h) => h.replace('#', '')).join(', ') + ', Shorts, Animasi Indonesia',
  ].join('\n');

  const tiktokMeta = [
    `CAPTION TIKTOK (Durasi ${Math.round(project.totalDurationSec)} detik — ${project.totalDurationSec >= 60 ? 'LOLOS Creator Rewards >60d' : 'Perpanjang ke >60d untuk Creator Rewards'}):`,
    '',
    project.description,
    '',
    project.ctaQuestion,
    ...(aff ? ['', `Rekomendasi produk cek link di bio (${aff.name})`] : []),
    '',
    hashtagsLine,
  ].join('\n');

  const fbMeta = [
    `CAPTION FACEBOOK REELS:`,
    '',
    project.title,
    '',
    project.description,
    '',
    project.ctaQuestion,
    ...(aff ? ['', `🛒 ${aff.ctaTemplate} ${aff.url}`] : []),
    '',
    hashtagsLine,
  ].join('\n');

  const pinnedComment = aff
    ? `🛒 ${aff.ctaTemplate}\n${aff.url}\n\n${project.ctaQuestion}`
    : `${project.ctaQuestion}\nJangan lupa follow untuk cerita animasi seru setiap hari!`;

  fs.writeFileSync(path.join(exportDir, 'youtube_metadata.txt'), youtubeMeta, 'utf-8');
  fs.writeFileSync(path.join(exportDir, 'tiktok_caption.txt'), tiktokMeta, 'utf-8');
  fs.writeFileSync(path.join(exportDir, 'facebook_caption.txt'), fbMeta, 'utf-8');
  fs.writeFileSync(path.join(exportDir, 'pinned_comment_affiliate.txt'), pinnedComment, 'utf-8');

  return {
    exportDir,
    message: `Paket siap unggah tersimpan di: ${exportDir}`,
  };
}
