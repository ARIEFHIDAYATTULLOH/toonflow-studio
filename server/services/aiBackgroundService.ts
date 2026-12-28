import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { BG_CACHE_DIR } from '../db.js';
import type { AppSettings, BackgroundId, TimeOfDay } from '../../shared/types.js';

const BG_PROMPTS: Record<BackgroundId, string> = {
  sawah_desa: 'Stylized 3D low-poly Indonesian rice paddy landscape with flooded teal water, rice seedlings, village hut, tropical trees and distant hills',
  kolam_bioflok: 'Stylized 3D low-poly Indonesian backyard aquaculture setting with round blue tarpaulin fish ponds, aeration equipment and tropical greenery',
  pos_ronda: 'Stylized 3D low-poly Indonesian neighborhood street with wooden village guard post, tropical trees and local houses',
  halaman_jemur: 'Stylized 3D low-poly Indonesian village courtyard with tiled-roof house, wooden fence and sunlit concrete drying yard',
  dapur_nutrisi: 'Stylized 3D bright pastel Indonesian home kitchen with tiled wall, counter, window and fresh ingredients',
  warung_umkm: 'Stylized 3D low-poly Indonesian small grocery stall with colorful awning, shelves, local products and village street',
  lab_sains: 'Stylized 3D colorful educational science laboratory with glassware, experiment benches, instruments and cyan accent lighting',
  kebun_organik: 'Stylized 3D low-poly sunny organic vegetable garden with raised soil beds, leafy plants, tools and tropical trees',
};

export interface SceneBackgroundContext {
  storyTitle: string;
  sceneIndex: number;
  narration: string;
}

export async function getOrGenerateAiBackground(
  bgId: BackgroundId,
  timeOfDay: TimeOfDay,
  settings: AppSettings,
  sceneContext?: SceneBackgroundContext
): Promise<string | undefined> {
  if (settings.bgProvider === 'procedural') return undefined;

  const basePrompt = BG_PROMPTS[bgId];
  const scenePrompt = sceneContext
    ? `Story: ${sceneContext.storyTitle}. Scene ${sceneContext.sceneIndex + 1}: ${sceneContext.narration}. Create a visually distinct environment and composition that depicts the place, objects, weather, and physical activity implied by this scene. Keep the setting consistent with the selected location category, but vary camera viewpoint, foreground objects, background details, and composition for this scene.`
    : '';
  const prompt = [
    basePrompt,
    scenePrompt,
    `Lighting and atmosphere: ${timeOfDay}.`,
    'Vertical 9:16 composition, polished colorful stylized 3D animation environment, cinematic depth, detailed setting, no people, no characters, no lettering, no captions, no logos.',
  ].filter(Boolean).join(' ');

  // Cache each story scene by its full visual prompt. The old category-only key
  // caused every story using the same location and time to reuse one image.
  const digest = crypto.createHash('sha256')
    .update(`${settings.bgProvider}_${prompt}`)
    .digest('hex');
  const cachePath = path.join(BG_CACHE_DIR, `${digest}.png`);
  if (fs.existsSync(cachePath) && fs.statSync(cachePath).size > 2000) {
    return cachePath;
  }

  const seed = crypto.createHash('sha256').update(digest).digest().readUInt32BE(0) % 2147483647;

  try {
    if (settings.bgProvider === 'pollinations') {
      const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=720&height=1280&nologo=true&seed=${seed}`;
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
