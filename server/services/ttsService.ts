import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';
import type { AppSettings, SubtitleChunk } from '../../shared/types.js';

export interface TtsResult {
  audioPath: string;
  durationSec: number;
  subtitles: SubtitleChunk[];
  providerUsed: string;
}

export function probeAudioDuration(filePath: string): Promise<number> {
  return new Promise((resolve) => {
    const proc = spawn('ffprobe', [
      '-v', 'error',
      '-show_entries', 'format=duration',
      '-of', 'default=noprint_wrappers=1:nokey=1',
      filePath,
    ]);
    let out = '';
    proc.stdout.on('data', (d) => (out += d.toString()));
    proc.on('close', () => {
      const val = parseFloat(out.trim());
      resolve(Number.isFinite(val) && val > 0 ? val : 4.5);
    });
    proc.on('error', () => resolve(4.5));
  });
}

const POWER_WORDS = new Set([
  'ribuan', 'gratis', 'rahasia', 'kaget', 'dobel', 'hemat', 'boncos', 'untung',
  'juta', 'jutaan', 'hama', 'panen', 'minapadi', 'bioflok', 'salibu', 'azolla',
  'superfood', 'tempe', 'vitamin', 'gula', 'modal', 'rumus', 'stop', 'jangan',
  'bakteri', 'alami', 'bau', 'patah', 'otak', 'kucing', 'bawang', 'hujan', 'biru',
  'oranye', 'garam', 'kelapa', 'yuyu', 'cabai', 'silase', 'petrichor', '50%',
  '3x', '2x', '40%', 'rp5000', 'rp19900', 'rp12000', '10',
]);

function pickEmphasisWord(chunkText: string): string | undefined {
  const words = chunkText.split(/\s+/);
  for (const w of words) {
    const clean = w.toLowerCase().replace(/[^a-z0-9%]/g, '');
    if (POWER_WORDS.has(clean) || /\d/.test(clean)) return w;
  }
  return undefined;
}

export function buildChunkedSubtitlesFromText(
  text: string,
  startOffsetSec: number,
  spokenDurationSec: number
): SubtitleChunk[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];

  // Group into punchy 2-3 word CapCut-style chunks
  const groups: string[][] = [];
  let i = 0;
  while (i < words.length) {
    const rem = words.length - i;
    let take = 2;
    if (rem === 3) take = 3;
    else if (words[i].length <= 3 && rem >= 3) take = 3;
    else if (words[i].length + (words[i + 1]?.length || 0) <= 10 && rem >= 3) take = 3;
    groups.push(words.slice(i, i + take));
    i += take;
  }

  const totalChars = groups.reduce((acc, g) => acc + g.join(' ').length, 0) || 1;
  let cursor = startOffsetSec;
  return groups.map((g, idx) => {
    const chunkText = g.join(' ');
    const share = chunkText.length / totalChars;
    const dur = Math.max(0.35, spokenDurationSec * share);
    const startSec = cursor;
    const endSec = idx === groups.length - 1 ? startOffsetSec + spokenDurationSec : cursor + dur;
    cursor = endSec;
    return {
      text: chunkText,
      startSec: Math.round(startSec * 1000) / 1000,
      endSec: Math.round(endSec * 1000) / 1000,
      emphasisWord: pickEmphasisWord(chunkText),
    };
  });
}

async function synthesizeEdgeTtsOnce(
  text: string,
  outMp3Path: string,
  voice: string,
  rate: string
): Promise<void> {
  const tts = new MsEdgeTTS();
  try {
    await tts.setMetadata(voice || 'id-ID-ArdiNeural', OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
    const { audioStream } = tts.toStream(text, { rate: rate || '+12%' });

    await new Promise<void>((resolve, reject) => {
      const ws = fs.createWriteStream(outMp3Path);
      let settled = false;
      const done = (err?: Error) => {
        if (settled) return;
        settled = true;
        ws.end();
        if (err) reject(err);
        else resolve();
      };
      audioStream.pipe(ws);
      audioStream.on('error', (err) => done(err as Error));
      ws.on('finish', () => done());
      ws.on('error', (err) => done(err as Error));
    });

    if (!fs.existsSync(outMp3Path) || fs.statSync(outMp3Path).size < 400) {
      throw new Error('Edge TTS produced empty audio file');
    }
  } finally {
    try {
      tts.close();
    } catch {
      // ignore close errors
    }
  }
}

const edgeVoiceCooldownUntil = new Map<string, number>();

function isEdgeVoiceInCooldown(voice: string): boolean {
  const until = edgeVoiceCooldownUntil.get(voice);
  if (!until) return false;
  if (Date.now() >= until) {
    edgeVoiceCooldownUntil.delete(voice);
    return false;
  }
  return true;
}

function markEdgeVoiceCooldown(voice: string, durationMs = 10 * 60 * 1000): void {
  edgeVoiceCooldownUntil.set(voice, Date.now() + durationMs);
}

async function synthesizeEdgeTts(
  text: string,
  outMp3Path: string,
  voice: string,
  rate: string
): Promise<void> {
  let lastErr: Error | null = null;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      await synthesizeEdgeTtsOnce(text, outMp3Path, voice, rate);
      return;
    } catch (err) {
      lastErr = err as Error;
      if (attempt < 2) {
        await new Promise((r) => setTimeout(r, 800 * attempt));
      }
    }
  }
  markEdgeVoiceCooldown(voice);
  throw lastErr || new Error('Edge TTS gagal setelah 2 percobaan');
}

function splitForGoogleTts(text: string, maxLen = 175): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return [clean];
  const chunks: string[] = [];
  let current = '';
  for (const word of clean.split(' ')) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length > maxLen && current) {
      chunks.push(current);
      current = word;
    } else {
      current = candidate;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

async function applyAtempoMp3(inPath: string, outPath: string, tempo = 1.12): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const proc = spawn('ffmpeg', [
      '-y',
      '-i', inPath,
      '-filter:a', `atempo=${tempo.toFixed(2)}`,
      '-c:a', 'libmp3lame',
      '-b:a', '96k',
      outPath,
    ]);
    proc.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`atempo exit ${code}`))));
    proc.on('error', reject);
  });
}

/**
 * Free Indonesian Google Translate TTS fallback (speed-matched to viral pacing)
 * so videos NEVER have silent scenes even if Microsoft Edge TTS drops a WebSocket.
 */
async function synthesizeGoogleTtsFallback(text: string, outMp3Path: string): Promise<void> {
  const chunks = splitForGoogleTts(text, 175);
  const buffers: Buffer[] = [];
  for (const chunk of chunks) {
    const url = `https://translate.google.com/translate_tts?ie=UTF-8&tl=id&client=tw-ob&q=${encodeURIComponent(chunk)}`;
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/125.0 Safari/537.36',
      },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      throw new Error(`Google TTS HTTP ${res.status}`);
    }
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 400) {
      throw new Error('Google TTS produced empty chunk');
    }
    buffers.push(buf);
  }
  const rawTmp = `${outMp3Path}.raw.mp3`;
  fs.writeFileSync(rawTmp, Buffer.concat(buffers));
  try {
    await applyAtempoMp3(rawTmp, outMp3Path, 1.12);
    fs.unlinkSync(rawTmp);
  } catch {
    fs.renameSync(rawTmp, outMp3Path);
  }
}

async function synthesizeOpenAiTts(text: string, outMp3Path: string, apiKey: string): Promise<void> {
  const res = await fetch('https://api.openai.com/v1/audio/speech', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: 'gpt-4o-mini-tts',
      voice: 'alloy',
      input: text,
      response_format: 'mp3',
    }),
  });
  if (!res.ok) throw new Error(`OpenAI TTS error ${res.status}: ${await res.text()}`);
  const buf = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(outMp3Path, buf);
}

async function synthesizeElevenLabsTts(
  text: string,
  outMp3Path: string,
  apiKey: string,
  voiceId: string
): Promise<void> {
  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'xi-api-key': apiKey,
    },
    body: JSON.stringify({
      text,
      model_id: 'eleven_multilingual_v2',
      voice_settings: { stability: 0.45, similarity_boost: 0.78 },
    }),
  });
  if (!res.ok) throw new Error(`ElevenLabs TTS error ${res.status}: ${await res.text()}`);
  const buf = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(outMp3Path, buf);
}

async function synthesizeWindowsSapi(text: string, outWavPath: string): Promise<void> {
  const safeText = text.replace(/'/g, "''").replace(/[\r\n]+/g, ' ');
  const safePath = outWavPath.replace(/'/g, "''");
  const psScript = `Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer; $s.Rate = 2; $s.SetOutputToWaveFile('${safePath}'); $s.Speak('${safeText}'); $s.Dispose();`;
  await new Promise<void>((resolve, reject) => {
    const proc = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', psScript]);
    let stderr = '';
    proc.stderr.on('data', (d) => (stderr += d.toString()));
    proc.on('close', (code) => {
      if (code === 0 && fs.existsSync(outWavPath) && fs.statSync(outWavPath).size > 200) {
        resolve();
      } else {
        reject(new Error(`Windows SAPI failed (code ${code}): ${stderr}`));
      }
    });
    proc.on('error', reject);
  });
}

async function generateSilentWav(outWavPath: string, durationSec: number): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const proc = spawn('ffmpeg', [
      '-y', '-f', 'lavfi', '-i', 'anullsrc=r=24000:cl=mono',
      '-t', durationSec.toFixed(2),
      '-c:a', 'pcm_s16le', outWavPath,
    ]);
    proc.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg silence failed ${code}`))));
    proc.on('error', reject);
  });
}

export async function synthesizeSceneAudio(
  text: string,
  outputDir: string,
  sceneIndex: number,
  sceneGlobalStartSec: number,
  settings: AppSettings
): Promise<TtsResult> {
  fs.mkdirSync(outputDir, { recursive: true });
  const basePath = path.join(outputDir, `scene_${sceneIndex}`);
  const mp3Path = `${basePath}.mp3`;
  const wavPath = `${basePath}.wav`;

  let audioPath = mp3Path;
  let providerUsed: string = settings.ttsProvider;
  let triedAltVoice = false;

  try {
    if (settings.ttsProvider === 'elevenlabs' && settings.elevenlabsApiKey) {
      await synthesizeElevenLabsTts(text, mp3Path, settings.elevenlabsApiKey, settings.elevenlabsVoiceId);
      providerUsed = 'elevenlabs';
    } else if (settings.ttsProvider === 'openai' && settings.openaiApiKey) {
      await synthesizeOpenAiTts(text, mp3Path, settings.openaiApiKey);
      providerUsed = 'openai';
    } else if (settings.ttsProvider === 'windows') {
      await synthesizeWindowsSapi(text, wavPath);
      audioPath = wavPath;
      providerUsed = 'windows';
    } else {
      if (sceneIndex > 0) {
        await new Promise((r) => setTimeout(r, 450));
      }
      const primaryVoice = settings.ttsVoice || 'id-ID-GadisNeural';
      const altVoice =
        primaryVoice === 'id-ID-GadisNeural' ? 'id-ID-ArdiNeural' : 'id-ID-GadisNeural';
      const chosenVoice = isEdgeVoiceInCooldown(primaryVoice) ? altVoice : primaryVoice;
      triedAltVoice = chosenVoice === altVoice;
      await synthesizeEdgeTts(text, mp3Path, chosenVoice, settings.ttsRate);
      providerUsed = triedAltVoice ? 'edge_alt_sticky' : 'edge';
    }
  } catch (err) {
    console.warn(`[ttsService] Primary (${settings.ttsProvider}) failed on scene ${sceneIndex}: ${(err as Error).message}`);
    try {
      // Try alternate neural Edge voice once before falling back to Google TTS
      const primaryVoice = settings.ttsVoice || 'id-ID-GadisNeural';
      const altVoice =
        primaryVoice === 'id-ID-GadisNeural' ? 'id-ID-ArdiNeural' : 'id-ID-GadisNeural';
      if (triedAltVoice || isEdgeVoiceInCooldown(altVoice)) {
        throw new Error(`Alternate Edge voice ${altVoice} unavailable`);
      }
      await synthesizeEdgeTtsOnce(text, mp3Path, altVoice, settings.ttsRate);
      audioPath = mp3Path;
      providerUsed = 'edge_alt_fallback';
      console.log(`[ttsService] Scene ${sceneIndex} recovered via Edge neural alt voice (${altVoice}).`);
    } catch {
      try {
        await synthesizeGoogleTtsFallback(text, mp3Path);
        audioPath = mp3Path;
        providerUsed = 'google_id_fallback';
        console.log(`[ttsService] Scene ${sceneIndex} recovered via speed-matched Google TTS Indonesian fallback.`);
      } catch (errG) {
        console.warn(`[ttsService] Google TTS fallback failed on scene ${sceneIndex}: ${(errG as Error).message}`);
        try {
          await synthesizeWindowsSapi(text, wavPath);
          audioPath = wavPath;
          providerUsed = 'windows_fallback';
        } catch (err2) {
          console.warn(`[ttsService] Windows SAPI fallback failed: ${(err2 as Error).message}`);
          const estDur = Math.max(4.5, text.split(/\s+/).length / 2.6);
          await generateSilentWav(wavPath, estDur);
          audioPath = wavPath;
          providerUsed = 'silent_fallback';
        }
      }
    }
  }

  const rawDur = await probeAudioDuration(audioPath);
  // Zero dead-air pacing: crisp 0.08s transition gap keeps viewers hooked
  const sceneDur = Math.round((rawDur + 0.08) * 100) / 100;
  const subtitles = buildChunkedSubtitlesFromText(text, sceneGlobalStartSec, rawDur);

  return { audioPath, durationSec: sceneDur, subtitles, providerUsed };
}
