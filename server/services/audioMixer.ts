import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import type { NicheId, SfxId, StoryboardScene } from '../../shared/types.js';

const SAMPLE_RATE = 44100;

function writeWavMono(filePath: string, samples: Float32Array): void {
  const numSamples = samples.length;
  const buffer = Buffer.alloc(44 + numSamples * 2);
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + numSamples * 2, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20); // PCM
  buffer.writeUInt16LE(1, 22); // Mono
  buffer.writeUInt32LE(SAMPLE_RATE, 24);
  buffer.writeUInt32LE(SAMPLE_RATE * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(numSamples * 2, 40);

  for (let i = 0; i < numSamples; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    buffer.writeInt16LE(Math.round(s * 32767), 44 + i * 2);
  }
  fs.writeFileSync(filePath, buffer);
}

/**
 * Generates an upbeat, 100% original royalty-free BGM loop tailored to the niche
 * (village kalimba or modern energetic synth-marimba groove + light rhythmic pulse)
 * — safe for YouTube/TikTok monetization and keeps viewer retention high!
 */
export function generateBgmWav(filePath: string, durationSec: number, niche: NicheId = 'pertanian'): void {
  const totalSamples = Math.ceil(durationSec * SAMPLE_RATE);
  const out = new Float32Array(totalSamples);
  const isUpbeatModern = niche === 'fakta_unik' || niche === 'keuangan';
  const bpm = isUpbeatModern ? 116 : 108;
  const beatDur = 60 / bpm;
  const eighth = beatDur / 2;

  const chords = isUpbeatModern
    ? [
        [293.66, 349.23, 440.0, 587.33], // Dm (curious/viral)
        [233.08, 293.66, 349.23, 466.16], // Bb
        [261.63, 329.63, 392.0, 523.25], // C
        [220.0, 261.63, 329.63, 440.0], // Am
      ]
    : [
        [261.63, 329.63, 392.0, 523.25], // C (cheerful storytelling)
        [196.0, 246.94, 293.66, 392.0], // G
        [220.0, 261.63, 329.63, 440.0], // Am
        [174.61, 220.0, 261.63, 349.23], // F
      ];
  const melodyPattern = isUpbeatModern ? [0, 2, 3, 1, 2, 3, 1, 2] : [0, 2, 1, 3, 2, 1, 0, 2];

  const totalEighths = Math.ceil(durationSec / eighth);
  for (let step = 0; step < totalEighths; step++) {
    const bar = Math.floor(step / 8);
    const chord = chords[bar % chords.length];
    const startSec = step * eighth;
    const startIdx = Math.floor(startSec * SAMPLE_RATE);
    const noteFreq = chord[melodyPattern[step % 8]];

    // Plucked kalimba/marimba melody note
    const noteSamples = Math.floor(0.42 * SAMPLE_RATE);
    for (let i = 0; i < noteSamples && startIdx + i < totalSamples; i++) {
      const t = i / SAMPLE_RATE;
      const env = Math.exp(-t * 8.0) * Math.min(1, t / 0.005);
      const tone =
        Math.sin(2 * Math.PI * noteFreq * t) +
        0.28 * Math.sin(2 * Math.PI * noteFreq * 2 * t) +
        (isUpbeatModern ? 0.1 * Math.sin(2 * Math.PI * noteFreq * 3 * t) : 0);
      out[startIdx + i] += tone * env * 0.22;
    }

    // Soft rhythmic kick/bass pulse on beats 1 & 3
    if (step % 4 === 0) {
      const bassFreq = chord[0] / 2;
      const bassSamples = Math.floor(0.62 * SAMPLE_RATE);
      for (let i = 0; i < bassSamples && startIdx + i < totalSamples; i++) {
        const t = i / SAMPLE_RATE;
        const env = Math.exp(-t * 4.5) * Math.min(1, t / 0.01);
        const kick = Math.sin(2 * Math.PI * (95 - t * 220) * t) * Math.exp(-t * 32) * 0.18;
        out[startIdx + i] += (Math.sin(2 * Math.PI * bassFreq * t) * env * 0.22) + kick;
      }
    }

    // Subtle crisp off-beat shaker for Shorts/TikTok forward momentum
    if (step % 2 === 1) {
      const shakerSamples = Math.floor(0.045 * SAMPLE_RATE);
      for (let i = 0; i < shakerSamples && startIdx + i < totalSamples; i++) {
        const t = i / SAMPLE_RATE;
        const env = Math.exp(-t * 65);
        const pseudoNoise = Math.sin((startIdx + i) * 1.71) * Math.cos((startIdx + i) * 0.89);
        out[startIdx + i] += pseudoNoise * env * 0.045;
      }
    }
  }

  // Smooth fade in & fade out
  const fadeSamples = Math.min(totalSamples, Math.floor(1.2 * SAMPLE_RATE));
  for (let i = 0; i < fadeSamples; i++) {
    const g = i / fadeSamples;
    out[i] *= g;
    out[totalSamples - 1 - i] *= g;
  }

  writeWavMono(filePath, out);
}

export function ensureSfxFiles(sfxDir: string): Record<SfxId, string> {
  fs.mkdirSync(sfxDir, { recursive: true });
  const paths: Record<SfxId, string> = {
    pop: path.join(sfxDir, 'pop.wav'),
    ding: path.join(sfxDir, 'ding.wav'),
    whoosh: path.join(sfxDir, 'whoosh.wav'),
    splash: path.join(sfxDir, 'splash.wav'),
  };

  if (!fs.existsSync(paths.pop)) {
    const n = Math.floor(0.14 * SAMPLE_RATE);
    const s = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const t = i / SAMPLE_RATE;
      const f = 520 - t * 2400;
      s[i] = Math.sin(2 * Math.PI * f * t) * Math.exp(-t * 28) * 0.7;
    }
    writeWavMono(paths.pop, s);
  }

  if (!fs.existsSync(paths.ding)) {
    const n = Math.floor(0.45 * SAMPLE_RATE);
    const s = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const t = i / SAMPLE_RATE;
      const env = Math.exp(-t * 7.5);
      s[i] = (Math.sin(2 * Math.PI * 1046.5 * t) * 0.55 + Math.sin(2 * Math.PI * 1567.98 * t) * 0.35) * env;
    }
    writeWavMono(paths.ding, s);
  }

  if (!fs.existsSync(paths.whoosh)) {
    const n = Math.floor(0.28 * SAMPLE_RATE);
    const s = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const t = i / SAMPLE_RATE;
      const env = Math.sin((t / 0.28) * Math.PI);
      const noise = Math.sin(i * 0.13) * Math.cos(i * 0.07) * 0.5 + (Math.random() * 2 - 1) * 0.5;
      s[i] = noise * env * 0.28;
    }
    writeWavMono(paths.whoosh, s);
  }

  if (!fs.existsSync(paths.splash)) {
    const n = Math.floor(0.38 * SAMPLE_RATE);
    const s = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const t = i / SAMPLE_RATE;
      const env = Math.exp(-t * 8.5) * Math.min(1, t / 0.01);
      const drop = Math.sin(2 * Math.PI * (340 + Math.sin(t * 45) * 140) * t) * 0.35;
      const hiss = (Math.random() * 2 - 1) * 0.45;
      s[i] = (drop + hiss) * env * 0.55;
    }
    writeWavMono(paths.splash, s);
  }

  return paths;
}

export async function mixMasterAudio(options: {
  scenes: StoryboardScene[];
  sceneAudioPaths: string[];
  outputDir: string;
  enableBgm: boolean;
  bgmVolume: number;
  enableSfx: boolean;
  niche?: NicheId;
}): Promise<string> {
  const { scenes, sceneAudioPaths, outputDir, enableBgm, bgmVolume, enableSfx, niche = 'pertanian' } = options;
  const totalDur = scenes.reduce((acc, s) => acc + s.durationSec, 0);
  const masterOut = path.join(outputDir, 'master_audio.aac');
  const sfxDir = path.join(outputDir, '..', '_sfx');
  const sfxPaths = ensureSfxFiles(sfxDir);

  const inputs: string[] = [];
  const filterParts: string[] = [];
  const mixLabels: string[] = [];

  // Voice narration tracks with crisp presence EQ placed cleanly at exact scene start times
  let cursorMs = 0;
  let inputIdx = 0;
  for (let i = 0; i < scenes.length; i++) {
    const audioFile = sceneAudioPaths[i];
    if (audioFile && fs.existsSync(audioFile)) {
      inputs.push('-i', audioFile);
      const lbl = `v${i}`;
      filterParts.push(
        `[${inputIdx}:a]aresample=44100,highpass=f=85,equalizer=f=3200:t=q:w=1.2:g=2.5,adelay=${cursorMs}|${cursorMs},volume=1.25[${lbl}]`
      );
      mixLabels.push(`[${lbl}]`);
      inputIdx++;
    }
    if (enableSfx && scenes[i].sfx && sfxPaths[scenes[i].sfx!]) {
      inputs.push('-i', sfxPaths[scenes[i].sfx!]);
      const lbl = `s${i}`;
      const sfxDelay = cursorMs + (i === 0 ? 120 : 40);
      filterParts.push(`[${inputIdx}:a]aresample=44100,adelay=${sfxDelay}|${sfxDelay},volume=0.38[${lbl}]`);
      mixLabels.push(`[${lbl}]`);
      inputIdx++;
    }
    cursorMs += Math.round(scenes[i].durationSec * 1000);
  }

  // Upbeat mood-matched royalty-free BGM
  if (enableBgm) {
    const bgmPath = path.join(outputDir, 'bgm_loop.wav');
    generateBgmWav(bgmPath, totalDur + 0.5, niche);
    inputs.push('-i', bgmPath);
    const vol = Math.max(0.06, Math.min(0.4, bgmVolume));
    filterParts.push(`[${inputIdx}:a]aresample=44100,volume=${vol.toFixed(2)}[bgm]`);
    mixLabels.push('[bgm]');
    inputIdx++;
  }

  if (mixLabels.length === 0) {
    throw new Error('No audio inputs available for mixing');
  }

  // Broadcast -14 LUFS loudness normalization so Shorts/TikTok audio hits hard on phone speakers
  const filterGraph = [
    ...filterParts,
    `${mixLabels.join('')}amix=inputs=${mixLabels.length}:duration=longest:dropout_transition=0:normalize=0,loudnorm=I=-14:TP=-1.5:LRA=9,alimiter=limit=0.95[outa]`,
  ].join(';');

  const args = [
    '-y',
    ...inputs,
    '-filter_complex', filterGraph,
    '-map', '[outa]',
    '-t', totalDur.toFixed(2),
    '-ac', '2',
    '-ar', '44100',
    '-c:a', 'aac',
    '-b:a', '192k',
    masterOut,
  ];

  await new Promise<void>((resolve, reject) => {
    const proc = spawn('ffmpeg', args);
    let stderr = '';
    proc.stderr.on('data', (d) => (stderr += d.toString()));
    proc.on('close', (code) => {
      if (code === 0 && fs.existsSync(masterOut)) {
        resolve();
      } else {
        reject(new Error(`ffmpeg audio mix failed (code ${code}): ${stderr.slice(-800)}`));
      }
    });
    proc.on('error', reject);
  });

  return masterOut;
}
