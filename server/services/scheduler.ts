import path from 'node:path';
import cron, { type ScheduledTask } from 'node-cron';
import type { NicheId, PlatformId, PublishLog, VideoProject } from '../../shared/types.js';
import {
  OUTPUT_DIR,
  backupDatabase,
  addPublishLog,
  getProject,
  getSchedule,
  getSettings,
  listProjects,
  saveProject,
  updateSchedule,
} from '../db.js';
import { generateProjectFromIdea } from './ideaGenerator.js';
import { renderProjectVideo } from './videoRenderer.js';
import { uploadToYouTube } from './uploaders/youtube.js';
import { uploadToTikTok } from './uploaders/tiktok.js';
import { uploadToFacebookReels } from './uploaders/facebook.js';
import { exportProjectBundle } from './uploaders/exportBundle.js';

let activeTasks: ScheduledTask[] = [];
let autopilotBusy = false;
const activePublishes = new Set<string>();

export function isAutopilotBusy(): boolean {
  return autopilotBusy;
}

function parseTime(hhmm: string): { hour: number; minute: number } {
  const [h, m] = (hhmm || '17:00').split(':').map((x) => parseInt(x, 10));
  return {
    hour: Number.isFinite(h) ? Math.max(0, Math.min(23, h)) : 17,
    minute: Number.isFinite(m) ? Math.max(0, Math.min(59, m)) : 0,
  };
}

function subtractMinutes(hhmm: string, mins: number): string {
  const { hour, minute } = parseTime(hhmm);
  let total = hour * 60 + minute - mins;
  if (total < 0) total += 1440;
  const nh = Math.floor(total / 60);
  const nm = total % 60;
  return `${String(nh).padStart(2, '0')}:${String(nm).padStart(2, '0')}`;
}

export async function publishProjectToPlatforms(
  project: VideoProject,
  platforms: PlatformId[]
): Promise<PublishLog[]> {
  const logs: PublishLog[] = [];
  const videoAbs = path.join(OUTPUT_DIR, project.id, 'video.mp4');
  const thumbAbs = path.join(OUTPUT_DIR, project.id, 'thumbnail.png');
  const settings = getSettings();

  for (const platform of platforms) {
    const lockKey = `${project.id}:${platform}`;
    if (activePublishes.has(lockKey)) {
      logs.push(addPublishLog({
        projectId: project.id,
        projectTitle: project.title,
        platform,
        status: 'queued',
        message: 'Publikasi untuk proyek dan platform ini sedang berjalan. Permintaan duplikat dilewati.',
      }));
      continue;
    }
    activePublishes.add(lockKey);
    try {
      if (platform === 'export') {
        const res = exportProjectBundle(project, videoAbs, thumbAbs);
        project.exportDir = res.exportDir;
        saveProject(project);
        logs.push(
          addPublishLog({
            projectId: project.id,
            projectTitle: project.title,
            platform: 'export',
            status: 'exported',
            message: res.message,
          })
        );
      } else if (platform === 'youtube') {
        if (!settings.youtubeAccessToken && !settings.youtubeRefreshToken) {
          const bundle = exportProjectBundle(project, videoAbs, thumbAbs);
          logs.push(
            addPublishLog({
              projectId: project.id,
              projectTitle: project.title,
              platform: 'youtube',
              status: 'exported',
              message: `YouTube belum terhubung OAuth — disimpan ke folder siap unggah: ${bundle.exportDir}`,
            })
          );
          continue;
        }
        const res = await uploadToYouTube(project, videoAbs, undefined, thumbAbs);
        logs.push(
          addPublishLog({
            projectId: project.id,
            projectTitle: project.title,
            platform: 'youtube',
            status: 'success',
            remoteId: res.remoteId,
            remoteUrl: res.remoteUrl,
            message: res.message,
          })
        );
      } else if (platform === 'tiktok') {
        if (!settings.tiktokAccessToken && !settings.tiktokRefreshToken) {
          const bundle = exportProjectBundle(project, videoAbs, thumbAbs);
          logs.push(
            addPublishLog({
              projectId: project.id,
              projectTitle: project.title,
              platform: 'tiktok',
              status: 'exported',
              message: `TikTok belum terhubung OAuth — disimpan ke folder siap unggah: ${bundle.exportDir}`,
            })
          );
          continue;
        }
        const res = await uploadToTikTok(project, videoAbs);
        logs.push(
          addPublishLog({
            projectId: project.id,
              projectTitle: project.title,
            platform: 'tiktok',
            status: 'success',
            remoteId: res.remoteId,
            message: res.message,
          })
        );
      } else if (platform === 'facebook') {
        if (!settings.facebookPageId || !settings.facebookPageAccessToken) {
          const bundle = exportProjectBundle(project, videoAbs, thumbAbs);
          logs.push(
            addPublishLog({
              projectId: project.id,
              projectTitle: project.title,
              platform: 'facebook',
              status: 'exported',
              message: `Facebook Page belum terhubung — disimpan ke folder siap unggah: ${bundle.exportDir}`,
            })
          );
          continue;
        }
        const res = await uploadToFacebookReels(project, videoAbs);
        logs.push(
          addPublishLog({
            projectId: project.id,
            projectTitle: project.title,
            platform: 'facebook',
            status: 'success',
            remoteId: res.remoteId,
            remoteUrl: res.remoteUrl,
            message: res.message,
          })
        );
      }
    } catch (err) {
      logs.push(
        addPublishLog({
          projectId: project.id,
          projectTitle: project.title,
          platform,
          status: 'failed',
          message: (err as Error).message,
        })
      );
    } finally {
      activePublishes.delete(lockKey);
    }
  }

  const anySuccess = logs.some((l) => l.status === 'success');
  if (anySuccess) {
    project.status = 'published';
    saveProject(project);
  }
  return logs;
}

export function getTodayNiche(): NicheId {
  const sched = getSchedule();
  // Day index in Jakarta time (0=Sun..6=Sat)
  const dayName = new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    timeZone: sched.timezone || 'Asia/Jakarta',
  }).format(new Date());
  const map: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  const idx = map[dayName] ?? 0;
  return sched.nicheRotation[idx] || 'pertanian';
}

export async function runFullAutopilotNow(options?: {
  niche?: NicheId;
  publishImmediately?: boolean;
}): Promise<{ project: VideoProject; logs: PublishLog[] }> {
  if (autopilotBusy) {
    throw new Error('Autopilot sedang berjalan. Mohon tunggu hingga video saat ini selesai.');
  }
  autopilotBusy = true;
  try {
    const sched = getSchedule();
    const niche = options?.niche || getTodayNiche();
    console.log(`[Autopilot] Memulai produksi otomatis untuk niche: ${niche}`);

    const draft = await generateProjectFromIdea({ niche });
    saveProject(draft);

    const rendered = await renderProjectVideo(draft);

    let logs: PublishLog[] = [];
    if (options?.publishImmediately !== false) {
      const targetPlatforms = sched.autoPublishPlatforms.length > 0
        ? sched.autoPublishPlatforms
        : (['export'] as PlatformId[]);
      logs = await publishProjectToPlatforms(rendered, targetPlatforms);
    } else {
      logs = await publishProjectToPlatforms(rendered, ['export']);
    }

    updateSchedule({
      lastAutopilotRunAt: new Date().toISOString(),
      lastAutopilotProjectId: rendered.id,
    });

    return { project: rendered, logs };
  } finally {
    autopilotBusy = false;
  }
}

async function ensureTodayReadyProject(): Promise<VideoProject | null> {
  const sched = getSchedule();
  if (sched.lastAutopilotProjectId) {
    const p = getProject(sched.lastAutopilotProjectId);
    if (p && (p.status === 'ready' || p.status === 'published')) {
      return p;
    }
  }
  const ready = listProjects().find((p) => p.status === 'ready');
  return ready || null;
}

export function reloadScheduler(): void {
  for (const t of activeTasks) {
    t.stop();
  }
  activeTasks = [];

  // Database backup runs independently from content autopilot settings.
  activeTasks.push(
    cron.schedule('15 2 * * *', () => {
      try {
        const backup = backupDatabase();
        console.log(`[Backup] Database tersimpan dan terverifikasi: ${backup.fileName}`);
      } catch (err) {
        console.error('[Backup] Backup database gagal:', (err as Error).message);
      }
    }, { timezone: 'Asia/Jakarta' })
  );

  const sched = getSchedule();
  if (!sched.enabled) {
    console.log('[Scheduler] Autopilot harian nonaktif; backup database tetap aktif pukul 02:15 Asia/Jakarta.');
    return;
  }

  const tz = sched.timezone || 'Asia/Jakarta';
  const earliest = [sched.youtubeTime, sched.tiktokTime, sched.facebookTime].sort()[0] || '17:00';
  const prepTime = subtractMinutes(earliest, 30);
  const prep = parseTime(prepTime);

  // 1. Daily generation job 30 min before earliest upload
  activeTasks.push(
    cron.schedule(
      `${prep.minute} ${prep.hour} * * *`,
      async () => {
        try {
          console.log(`[Scheduler] Menjalankan persiapan video otomatis (${prepTime} ${tz})`);
          await runFullAutopilotNow({ publishImmediately: false });
        } catch (err) {
          console.error('[Scheduler] Persiapan video gagal:', (err as Error).message);
        }
      },
      { timezone: tz }
    )
  );

  // 2. Platform upload prime-time slots
  const slots: Array<{ platform: PlatformId; time: string }> = [
    { platform: 'youtube', time: sched.youtubeTime },
    { platform: 'tiktok', time: sched.tiktokTime },
    { platform: 'facebook', time: sched.facebookTime },
  ];

  for (const slot of slots) {
    if (!sched.autoPublishPlatforms.includes(slot.platform)) continue;
    const tm = parseTime(slot.time);
    activeTasks.push(
      cron.schedule(
        `${tm.minute} ${tm.hour} * * *`,
        async () => {
          try {
            console.log(`[Scheduler] Slot upload ${slot.platform} (${slot.time} ${tz})`);
            const proj = await ensureTodayReadyProject();
            if (!proj) {
              console.warn(`[Scheduler] Belum ada video siap unggah untuk ${slot.platform}`);
              return;
            }
            await publishProjectToPlatforms(proj, [slot.platform]);
          } catch (err) {
            console.error(`[Scheduler] Upload ${slot.platform} gagal:`, (err as Error).message);
          }
        },
        { timezone: tz }
      )
    );
  }

  console.log(
    `[Scheduler] Aktif (${tz}): Produksi ${prepTime} | YT ${sched.youtubeTime} | TT ${sched.tiktokTime} | FB ${sched.facebookTime}`
  );
}
