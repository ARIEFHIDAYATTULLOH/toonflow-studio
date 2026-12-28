import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createCanvas, GlobalFonts, loadImage } from '@napi-rs/canvas';
import { renderFrame } from '../../shared/renderer.js';
import type { RenderProgress, SubtitleChunk, VideoProject } from '../../shared/types.js';
import { OUTPUT_DIR, getSettings, saveProject } from '../db.js';
import { synthesizeSceneAudio } from './ttsService.js';
import { mixMasterAudio } from './audioMixer.js';
import { getOrGenerateAiBackground } from './aiBackgroundService.js';

const WIDTH = 1080;
const HEIGHT = 1920;
const FPS = 30;

// Register Windows crisp bold fonts once
let fontsRegistered = false;
function ensureFonts(): void {
  if (fontsRegistered) return;
  fontsRegistered = true;
  const candidates: Array<{ file: string; family: string }> = [
    // Windows bold fonts
    { file: 'C:\\Windows\\Fonts\\ariblk.ttf', family: 'Arial Black' },
    { file: 'C:\\Windows\\Fonts\\segoeuib.ttf', family: 'Segoe UI Bold' },
    { file: 'C:\\Windows\\Fonts\\seguibl.ttf', family: 'Segoe UI Black' },
    { file: 'C:\\Windows\\Fonts\\arialbd.ttf', family: 'Arial' },
    // Linux (GitHub Actions / Ubuntu) bold fonts
    { file: '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', family: 'DejaVu Sans' },
    { file: '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf', family: 'Liberation Sans' },
    { file: '/usr/share/fonts/truetype/freefont/FreeSansBold.ttf', family: 'Arial Black' },
  ];
  for (const c of candidates) {
    if (fs.existsSync(c.file)) {
      try {
        GlobalFonts.registerFromPath(c.file, c.family);
      } catch {
        // ignore if already registered
      }
    }
  }
}

const progressMap = new Map<string, RenderProgress>();

export function getRenderProgress(projectId: string): RenderProgress {
  return (
    progressMap.get(projectId) || {
      projectId,
      phase: 'idle',
      percent: 0,
      message: 'Siap dirender',
      updatedAt: new Date().toISOString(),
    }
  );
}

function setProgress(projectId: string, phase: RenderProgress['phase'], percent: number, message: string): void {
  progressMap.set(projectId, {
    projectId,
    phase,
    percent: Math.round(percent),
    message,
    updatedAt: new Date().toISOString(),
  });
}

function findActiveSubtitle(subtitles: SubtitleChunk[], globalTime: number): SubtitleChunk | null {
  for (const sub of subtitles) {
    if (globalTime >= sub.startSec && globalTime <= sub.endSec + 0.05) {
      return sub;
    }
  }
  return null;
}

export async function renderProjectVideo(project: VideoProject): Promise<VideoProject> {
  ensureFonts();
  const settings = getSettings();
  const projDir = path.join(OUTPUT_DIR, project.id);
  const audioDir = path.join(projDir, 'audio');
  fs.mkdirSync(audioDir, { recursive: true });

  project.status = 'rendering';
  project.lastError = undefined;
  saveProject(project);

  try {
    // 1. Synthesize TTS audio per scene + collect exact word-chunked subtitles
    const sceneAudioPaths: string[] = [];
    const allSubtitles: SubtitleChunk[] = [];
    let globalCursor = 0;

    for (let i = 0; i < project.scenes.length; i++) {
      const scene = project.scenes[i];
      setProgress(
        project.id,
        'tts',
        5 + (i / project.scenes.length) * 20,
        `Membuat suara narasi adegan ${i + 1}/${project.scenes.length}...`
      );
      const res = await synthesizeSceneAudio(scene.narration, audioDir, i, globalCursor, settings);
      scene.index = i;
      scene.durationSec = res.durationSec;
      scene.audioPath = `/media/output/${project.id}/audio/${path.basename(res.audioPath)}`;
      scene.subtitles = res.subtitles;
      sceneAudioPaths.push(res.audioPath);
      allSubtitles.push(...res.subtitles);
      globalCursor += res.durationSec;
    }

    const totalDurationSec = Math.round(globalCursor * 100) / 100;
    project.totalDurationSec = totalDurationSec;
    saveProject(project);

    // 2. Optional AI 3D Backgrounds
    setProgress(project.id, 'backgrounds', 27, 'Menyiapkan latar visual 2D-on-3D...');
    const aiBgImages: Map<number, any> = new Map();
    if (settings.bgProvider !== 'procedural') {
      for (let i = 0; i < project.scenes.length; i++) {
        const s = project.scenes[i];
        const bgFile = await getOrGenerateAiBackground(s.background, s.timeOfDay, settings, {
          storyTitle: project.title,
          sceneIndex: i,
          narration: s.narration,
        });
        if (bgFile && fs.existsSync(bgFile)) {
          try {
            aiBgImages.set(i, await loadImage(bgFile));
            s.aiBackgroundPath = bgFile;
          } catch {
            // fallback to procedural
          }
        }
      }
    }

    // 3. Mix voice narration + royalty-free BGM + SFX
    setProgress(project.id, 'audio_mix', 34, 'Mencampur narasi, musik bebas hak cipta & efek suara...');
    const masterAudioPath = await mixMasterAudio({
      scenes: project.scenes,
      sceneAudioPaths,
      outputDir: projDir,
      enableBgm: settings.enableBgm,
      bgmVolume: settings.bgmVolume,
      enableSfx: settings.enableSfx,
      niche: project.niche,
    });

    // 4. Render 1080x1920 @ 30fps frames piped directly into FFmpeg
    const outputMp4 = path.join(projDir, 'video.mp4');
    const canvas = createCanvas(WIDTH, HEIGHT);
    const ctx = canvas.getContext('2d');
    const totalFrames = Math.ceil(totalDurationSec * FPS);

    setProgress(project.id, 'rendering_frames', 40, `Merender animasi HD (${totalFrames} frame)...`);

    const ffmpegArgs = [
      '-y',
      '-f', 'rawvideo',
      '-pix_fmt', 'rgba',
      '-s', `${WIDTH}x${HEIGHT}`,
      '-r', String(FPS),
      '-i', 'pipe:0',
      '-i', masterAudioPath,
      '-c:v', 'libx264',
      '-preset', 'veryfast',
      '-crf', '21',
      '-pix_fmt', 'yuv420p',
      '-c:a', 'aac',
      '-b:a', '192k',
      '-movflags', '+faststart',
      '-shortest',
      outputMp4,
    ];

    const ff = spawn('ffmpeg', ffmpegArgs, { stdio: ['pipe', 'ignore', 'pipe'] });
    let ffStderr = '';
    ff.stderr.on('data', (d) => {
      // Keep diagnostics useful without allowing an unusually noisy FFmpeg process
      // to grow an unbounded in-memory stderr buffer during long renders.
      ffStderr = (ffStderr + d.toString()).slice(-16_384);
    });

    const ffDone = new Promise<void>((resolve, reject) => {
      ff.on('close', (code) => {
        if (code === 0) resolve();
        else reject(new Error(`FFmpeg render failed (code ${code}): ${ffStderr.slice(-900)}`));
      });
      ff.on('error', reject);
    });

    // Precompute scene start times for O(1) lookup
    const sceneStarts: number[] = [];
    let acc = 0;
    for (const s of project.scenes) {
      sceneStarts.push(acc);
      acc += s.durationSec;
    }

    let sceneCursor = 0;
    for (let f = 0; f < totalFrames; f++) {
      const globalTime = f / FPS;
      while (
        sceneCursor < project.scenes.length - 1 &&
        globalTime >= sceneStarts[sceneCursor] + project.scenes[sceneCursor].durationSec
      ) {
        sceneCursor++;
      }
      const scene = project.scenes[sceneCursor];
      const localTime = Math.max(0, globalTime - sceneStarts[sceneCursor]);
      const activeSub = findActiveSubtitle(allSubtitles, globalTime);

      // Natural lip-sync envelope: active during spoken words, closed in pauses
      const inSpeech = Boolean(activeSub);
      const voiceEnergy = inSpeech
        ? 0.45 + 0.5 * Math.abs(Math.sin(globalTime * 11.5) * Math.cos(globalTime * 4.3))
        : 0.05;

      renderFrame({
        ctx,
        width: WIDTH,
        height: HEIGHT,
        scene,
        localTimeSec: localTime,
        totalSceneDur: scene.durationSec,
        globalTimeSec: globalTime,
        totalScenes: project.scenes.length,
        totalDurationSec,
        activeSubtitle: activeSub,
        hookBannerText: project.hookText,
        watermarkHandle: settings.channelHandle,
        aiBgImage: aiBgImages.get(sceneCursor),
        voiceEnergy,
      });

      const imgData = canvas.data();
      const canWrite = ff.stdin.write(imgData);
      if (!canWrite) {
        await new Promise<void>((resolve) => ff.stdin.once('drain', resolve));
      }

      if (f % 30 === 0 || f === totalFrames - 1) {
        const pct = 40 + (f / totalFrames) * 53;
        setProgress(
          project.id,
          'rendering_frames',
          pct,
          `Merender frame ${f + 1}/${totalFrames} (${Math.round((f / totalFrames) * 100)}%)`
        );
      }
    }

    ff.stdin.end();
    await ffDone;

    // 5. Generate crisp hook thumbnail PNG
    setProgress(project.id, 'thumbnail', 95, 'Membuat thumbnail HD...');
    const thumbPath = path.join(projDir, 'thumbnail.png');
    renderFrame({
      ctx,
      width: WIDTH,
      height: HEIGHT,
      scene: project.scenes[0],
      localTimeSec: 0.8,
      totalSceneDur: project.scenes[0].durationSec,
      globalTimeSec: 0.8,
      hookBannerText: project.hookText,
      watermarkHandle: settings.channelHandle,
      aiBgImage: aiBgImages.get(0),
      voiceEnergy: 0.8,
      isThumbnail: true,
    });
    fs.writeFileSync(thumbPath, await canvas.encode('png'));

    project.videoPath = `/media/output/${project.id}/video.mp4`;
    project.thumbnailPath = `/media/output/${project.id}/thumbnail.png`;
    project.status = 'ready';
    saveProject(project);

    setProgress(project.id, 'done', 100, `Selesai! Video ${Math.round(totalDurationSec)} detik siap ditonton & diunggah.`);
    return project;
  } catch (err) {
    const msg = (err as Error).message;
    project.status = 'failed';
    project.lastError = msg;
    saveProject(project);
    setProgress(project.id, 'error', 0, `Gagal render: ${msg}`);
    throw err;
  }
}
