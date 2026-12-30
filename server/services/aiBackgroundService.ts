import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { BG_CACHE_DIR } from '../db.js';
import type { AppSettings, BackgroundId, TimeOfDay } from '../../shared/types.js';

const BG_PROMPTS: Record<BackgroundId, string> = {
  sawah_desa: 'Stylized 3D low-poly colorful Indonesian village rice paddy field flooded with teal water, green rice seedlings, orange roofed hut, palm trees, distant blue volcano, bright sunny cartoon Pixar blender look, vertical 9:16, no text, no characters',
  kolam_bioflok: 'Stylized 3D low-poly Indonesian backyard round blue tarpaulin biofloc fish pond, tropical banana trees, bright sunny daylight, cheerful cartoon game environment, vertical 9:16, no text, no characters',
  pos_ronda: 'Stylized 3D low-poly Indonesian neighborhood street with wooden gazebo guard post orange terracotta roof, palm trees, asphalt road, colorful cartoon village, vertical 9:16, no text, no characters',
  halaman_jemur: 'Stylized 3D low-poly sunlit Indonesian village courtyard with golden rice grain mound, tiled roof white house, wooden fence, bright blue sky, cartoon style, vertical 9:16, no text, no characters',
  dapur_nutrisi: 'Stylized 3D bright pastel cartoon kitchen counter with fresh broccoli and veggies, sunny window, clean cheerful educational studio look, vertical 9:16, no text, no characters',
  warung_umkm: 'Stylized 3D low-poly colorful Indonesian small grocery stall warung with red white striped awning, village street, bright cheerful cartoon lighting, vertical 9:16, no text, no characters',
  lab_sains: 'Stylized 3D colorful cartoon science laboratory with glowing blue beakers, clean dark navy grid wall, bright cyan highlights, vertical 9:16, no text, no characters',
  kebun_organik: 'Stylized 3D low-poly sunny organic vegetable garden with raised soil beds, green leafy plants, tropical trees, cheerful cartoon rendering, vertical 9:16, no text, no characters',
};

export interface StoryBackgroundContext {
  title?: string;
  narration?: string;
  niche?: string;
  sceneIndex?: number;
}

function extractVisualCues(title = '', narration = ''): string {
  const text = `${title} ${narration}`.toLowerCase();
  const cues: string[] = [];
  if (/kopi|kafe|espresso|ngopi|barista/.test(text)) cues.push('cozy colorful Indonesian coffee shop, espresso bar, warm cups of iced coffee');
  if (/rumah|properti|cicil|kpr|hunian/.test(text)) cues.push('charming modern sunlit Indonesian house exterior, garden, bright sky');
  if (/uang|dompet|gaji|hemat|nabung|investasi|boncos|keuangan|modal|untung/.test(text)) cues.push('bright cheerful cartoon financial room with golden coins, piggy bank, clean table');
  if (/bawang|cabai|tomat|sayur|masak|dapur|makan|nasi|tempe|telur|gula|garam/.test(text)) cues.push('sunny Indonesian wooden kitchen counter with fresh ingredients, colorful bowls, herbs');
  if (/air|minum|botol|sehat|tidur|olahraga|jantung|otak|tubuh|vitamin|dokter/.test(text)) cues.push('bright airy wellness room with plants, fresh water glass, morning sunlight');
  if (/padi|sawah|gabah|pupuk|tani|panen|benih|bibit/.test(text)) cues.push('lush sunlit Indonesian terraced rice paddy field, tropical mountains, clear sky');
  if (/ikan|lele|kolam|bioflok|tambak|ember/.test(text)) cues.push('bright backyard aquaculture pond with sparkling blue water and tropical plants');
  if (/kebun|tanaman|pot|organik|buah|daun/.test(text)) cues.push('vibrant sunny organic garden with wooden raised beds and lush green plants');
  if (/sains|kimia|reaksi|eksperimen|lab|fakta|unik|luar angkasa|planet|bumi|listrik/.test(text)) cues.push('colorful stylized cartoon science discovery studio with glowing soft lights');
  if (/warung|toko|pasar|belanja|umkm|dagang|jualan/.test(text)) cues.push('lively colorful Indonesian street shop stall with stacked products and striped canopy');
  if (/hp|ponsel|aplikasi|internet|ai|teknologi|laptop|komputer/.test(text)) cues.push('clean bright modern creative desk studio with soft neon blue accent lights');
  if (cues.length === 0) return '';
  return cues.slice(0, 2).join(', ');
}

let pollinationsCooldownUntil = 0;
let lastPollinationsCallAt = 0;

function resolveCuratedBankFallback(bgId: BackgroundId, niche?: string): string | undefined {
  const bankDir = path.resolve(process.cwd(), 'server/assets/backgrounds');
  let key = 'pertanian';
  if (niche === 'pertanian' || niche === 'keuangan' || niche === 'kesehatan' || niche === 'fakta_unik') {
    key = niche;
  } else if (bgId === 'warung_umkm' || bgId === 'pos_ronda') {
    key = 'keuangan';
  } else if (bgId === 'dapur_nutrisi') {
    key = 'kesehatan';
  } else if (bgId === 'lab_sains') {
    key = 'fakta_unik';
  }
  const candidate = path.join(bankDir, `${key}.jpg`);
  return fs.existsSync(candidate) ? candidate : undefined;
}

export async function getOrGenerateAiBackground(
  bgId: BackgroundId,
  timeOfDay: TimeOfDay,
  settings: AppSettings,
  storyContext?: StoryBackgroundContext
): Promise<string | undefined> {
  if (settings.bgProvider === 'procedural') {
    return resolveCuratedBankFallback(bgId, storyContext?.niche);
  }

  const sceneCues = extractVisualCues(storyContext?.title, storyContext?.narration);
  const actBucket = storyContext?.sceneIndex !== undefined ? Math.floor(storyContext.sceneIndex / 4) : 0;
  const storySlug = (storyContext?.title || '').trim().toLowerCase().slice(0, 48);
  const promptParts = [
    sceneCues || BG_PROMPTS[bgId],
    BG_PROMPTS[bgId],
    `lighting: ${timeOfDay}`,
    'colorful vibrant Pixar 3D cartoon style, clean open foreground floor for standing characters, vertical 9:16 composition, no text, no letters, no logo, no watermark, no people, no characters',
  ];
  const prompt = promptParts.filter(Boolean).join(', ');

  // Group by story + actBucket (max ~3 unique AI backgrounds per 10-scene video)
  // so every video looks unique without hitting rate limits on every scene.
  const hashInput = `${settings.bgProvider}_${bgId}_${storySlug}_act${actBucket}`;
  const key = crypto.createHash('md5').update(hashInput).digest('hex');
  const seed = parseInt(key.slice(0, 7), 16) % 999999;
  const cachePath = path.join(BG_CACHE_DIR, `${key}.png`);
  if (fs.existsSync(cachePath) && fs.statSync(cachePath).size > 5000) {
    return cachePath;
  }

  try {
    if (settings.bgProvider === 'pollinations') {
      if (Date.now() < pollinationsCooldownUntil) {
        return resolveCuratedBankFallback(bgId, storyContext?.niche);
      }
      const elapsed = Date.now() - lastPollinationsCallAt;
      if (elapsed < 1800) {
        await new Promise((r) => setTimeout(r, 1800 - elapsed));
      }
      lastPollinationsCallAt = Date.now();
      const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=720&height=1280&nologo=true&seed=${seed}`;
      const res = await fetch(url, { signal: AbortSignal.timeout(25000) });
      if (res.status === 402 || res.status === 429) {
        pollinationsCooldownUntil = Date.now() + 5 * 60 * 1000;
        throw new Error(`Pollinations ${res.status}`);
      }
      if (!res.ok) throw new Error(`Pollinations ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < 5000) throw new Error('Pollinations returned tiny/invalid image');
      fs.writeFileSync(cachePath, buf);
      return cachePath;
    }

    if (settings.bgProvider === 'openai' && settings.openaiApiKey) {
      const res = await fetch('https://api.openai.com/v1/images/generations', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${settings.openaiApiKey}`,
        },
        body: JSON.stringify({
          model: 'gpt-image-1',
          prompt,
          size: '1024x1536',
        }),
      });
      if (!res.ok) throw new Error(`OpenAI Images ${res.status}`);
      const data: any = await res.json();
      const b64 = data?.data?.[0]?.b64_json;
      if (b64) {
        fs.writeFileSync(cachePath, Buffer.from(b64, 'base64'));
        return cachePath;
      }
    }

    if (settings.bgProvider === 'gemini' && settings.geminiApiKey) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/imagen-3.0-generate-002:predict?key=${encodeURIComponent(settings.geminiApiKey)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          instances: [{ prompt }],
          parameters: { sampleCount: 1, aspectRatio: '9:16' },
        }),
      });
      if (!res.ok) throw new Error(`Gemini Imagen ${res.status}`);
      const data: any = await res.json();
      const b64 = data?.predictions?.[0]?.bytesBase64Encoded;
      if (b64) {
        fs.writeFileSync(cachePath, Buffer.from(b64, 'base64'));
        return cachePath;
      }
    }
  } catch (err) {
    console.warn(`[aiBackgroundService] ${settings.bgProvider} failed (${bgId}): ${(err as Error).message}. Falling back to curated 3D bank.`);
  }

  return resolveCuratedBankFallback(bgId, storyContext?.niche);
}
