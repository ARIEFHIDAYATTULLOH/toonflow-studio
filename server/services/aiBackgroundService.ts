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

export async function getOrGenerateAiBackground(
  bgId: BackgroundId,
  timeOfDay: TimeOfDay,
  settings: AppSettings
): Promise<string | undefined> {
  if (settings.bgProvider === 'procedural') return undefined;

  const key = crypto
    .createHash('md5')
    .update(`${settings.bgProvider}_${bgId}_${timeOfDay}`)
    .digest('hex');
  const cachePath = path.join(BG_CACHE_DIR, `${key}.png`);
  if (fs.existsSync(cachePath) && fs.statSync(cachePath).size > 2000) {
    return cachePath;
  }

  const prompt = `${BG_PROMPTS[bgId]}, lighting: ${timeOfDay}`;

  try {
    if (settings.bgProvider === 'pollinations') {
      const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=720&height=1280&nologo=true&seed=42`;
      const res = await fetch(url, { signal: AbortSignal.timeout(25000) });
      if (!res.ok) throw new Error(`Pollinations ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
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
    console.warn(`[aiBackgroundService] ${settings.bgProvider} failed (${bgId}): ${(err as Error).message}. Falling back to procedural 2.5D.`);
  }

  return undefined;
}
