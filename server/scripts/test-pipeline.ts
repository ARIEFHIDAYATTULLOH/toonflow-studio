import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { generateProjectFromIdea } from '../services/ideaGenerator.js';
import { renderProjectVideo } from '../services/videoRenderer.js';
import { exportProjectBundle } from '../services/uploaders/exportBundle.js';
import { OUTPUT_DIR, saveProject } from '../db.js';

function runFfprobe(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const proc = spawn('ffprobe', [
      '-v', 'error',
      '-print_format', 'json',
      '-show_format',
      '-show_streams',
      filePath,
    ]);
    let out = '';
    proc.stdout.on('data', (d) => (out += d.toString()));
    proc.on('close', (code) => (code === 0 ? resolve(out) : reject(new Error(`ffprobe exit ${code}`))));
    proc.on('error', reject);
  });
}

function extractFrame(videoPath: string, sec: number, outPng: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const proc = spawn('ffmpeg', [
      '-y', '-ss', String(sec),
      '-i', videoPath,
      '-frames:v', '1',
      outPng,
    ]);
    proc.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg frame exit ${code}`))));
    proc.on('error', reject);
  });
}

async function main() {
  console.log('=== ToonFlow Studio End-to-End Pipeline Test ===');
  const t0 = Date.now();

  const project = await generateProjectFromIdea({
    niche: 'pertanian',
    topicKey: 'minapadi_ikan_sawah',
    forceProvider: 'local',
  });

  // Regression checks for the reported visual repetition bug. These run before
  // the short render smoke-test trims scenes, so they validate the full story.
  const secondStory = await generateProjectFromIdea({
    niche: 'kesehatan',
    topicKey: 'cara_olah_kluwek_kecombrang',
    forceProvider: 'local',
  });
  const firstCast = project.scenes[0]?.characters.map((character) => character.name).join('|');
  const secondCast = secondStory.scenes[0]?.characters.map((character) => character.name).join('|');
  if (!firstCast || !secondCast || firstCast === secondCast) {
    throw new Error(`Story character regression: casts are not distinct (${firstCast} / ${secondCast})`);
  }
  const distinctBackgrounds = new Set(
    [...project.scenes, ...secondStory.scenes].map((scene) => scene.background)
  );
  if (distinctBackgrounds.size < 3) {
    throw new Error(`Story background regression: expected at least 3 distinct locations across two different stories, got ${[...distinctBackgrounds].join(', ')}`);
  }
  console.log(`[visual regression] Distinct casts OK; ${distinctBackgrounds.size} locations across two different stories.`);

  // Keep CI deterministic and fast: exercise the complete render/export path
  // with two short scenes. Set TOONFLOW_FULL_PIPELINE_TEST=1 for a full-length run.
  if (process.env.TOONFLOW_FULL_PIPELINE_TEST !== '1') {
    project.title = 'ToonFlow Render Smoke Test';
    project.hookText = 'UJI RENDER TOONFLOW';
    project.scenes = project.scenes.slice(0, 2).map((scene, index) => ({
      ...scene,
      narration: index === 0
        ? 'Ini adalah pengujian render ToonFlow Studio.'
        : 'Video berhasil dibuat dan siap diperiksa.',
    }));
  }

  saveProject(project);
  console.log(`[1/4] Draft dibuat: "${project.title}" (${project.scenes.length} adegan)`);

  const rendered = await renderProjectVideo(project);
  const videoAbs = path.join(OUTPUT_DIR, rendered.id, 'video.mp4');
  const thumbAbs = path.join(OUTPUT_DIR, rendered.id, 'thumbnail.png');
  console.log(`[2/4] Video dirender: ${videoAbs} (${rendered.totalDurationSec}s, ${(fs.statSync(videoAbs).size / 1024 / 1024).toFixed(2)} MB)`);

  const bundle = exportProjectBundle(rendered, videoAbs, thumbAbs);
  console.log(`[3/4] Bundle ekspor dibuat: ${bundle.exportDir}`);

  const probeJson = await runFfprobe(videoAbs);
  const probe = JSON.parse(probeJson);
  const vStream = probe.streams?.find((s: any) => s.codec_type === 'video');
  const aStream = probe.streams?.find((s: any) => s.codec_type === 'audio');
  console.log(`[4/4] ffprobe OK:`, {
    duration: Number(probe.format?.duration).toFixed(2),
    videoCodec: vStream?.codec_name,
    resolution: `${vStream?.width}x${vStream?.height}`,
    pixFmt: vStream?.pix_fmt,
    fps: vStream?.r_frame_rate,
    audioCodec: aStream?.codec_name,
  });

  // Extract 3 sample frames for visual audit
  const auditDir = path.join(OUTPUT_DIR, '_audit');
  fs.mkdirSync(auditDir, { recursive: true });
  const dur = Number(probe.format?.duration) || rendered.totalDurationSec;
  await extractFrame(videoAbs, Math.min(1.5, dur * 0.05), path.join(auditDir, 'frame_hook.png'));
  await extractFrame(videoAbs, Math.min(16, dur * 0.25), path.join(auditDir, 'frame_mid.png'));
  await extractFrame(videoAbs, Math.min(40, dur * 0.65), path.join(auditDir, 'frame_tip.png'));
  await extractFrame(videoAbs, Math.max(1, dur - 3.0), path.join(auditDir, 'frame_cta.png'));
  fs.copyFileSync(thumbAbs, path.join(auditDir, 'thumbnail.png'));

  console.log(`Audit frames tersimpan di: ${auditDir}`);
  console.log(`Total waktu test: ${((Date.now() - t0) / 1000).toFixed(1)}s`);
}

main().catch((err) => {
  console.error('PIPELINE TEST FAILED:', err);
  process.exit(1);
});
