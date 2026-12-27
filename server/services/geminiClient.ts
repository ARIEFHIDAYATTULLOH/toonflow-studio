/**
 * Resilient Gemini API helper with automatic model fallback chain so deprecated
 * or unavailable models (e.g. gemini-2.5-flash 404 for new keys) automatically
 * fall forward to active flash-lite / flash models without breaking autopilot.
 */

const DEFAULT_MODEL_CHAIN = [
  'gemini-3.5-flash-lite',
  'gemini-3.8-flash',
  'gemini-2.5-flash-lite',
  'gemini-2.5-flash',
];

function getModelCandidates(): string[] {
  const custom = (process.env.GEMINI_MODEL || '').trim();
  const list = custom ? [custom, ...DEFAULT_MODEL_CHAIN] : [...DEFAULT_MODEL_CHAIN];
  return [...new Set(list)];
}

export async function callGeminiGenerateText(options: {
  apiKey: string;
  prompt: string;
  temperature?: number;
  maxOutputTokens?: number;
  responseMimeType?: string;
  timeoutMs?: number;
}): Promise<{ text: string; modelUsed: string }> {
  const {
    apiKey,
    prompt,
    temperature = 0.8,
    maxOutputTokens,
    responseMimeType,
    timeoutMs = 25000,
  } = options;

  const models = getModelCandidates();
  const errors: string[] = [];

  for (const model of models) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const generationConfig: Record<string, any> = { temperature };
    if (maxOutputTokens) generationConfig.maxOutputTokens = maxOutputTokens;
    if (responseMimeType) generationConfig.responseMimeType = responseMimeType;

    // Retry transient 503/429 high-demand spikes up to 2 times per model
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig,
          }),
          signal: AbortSignal.timeout(timeoutMs),
        });

        if (!res.ok) {
          const bodyText = await res.text();
          if ((res.status === 503 || res.status === 429) && attempt < 2) {
            await new Promise((r) => setTimeout(r, 2500 * attempt));
            continue;
          }
          errors.push(`${model} (${res.status}): ${bodyText.slice(0, 220)}`);
          if ([400, 404, 429, 500, 503].includes(res.status)) {
            break;
          }
          throw new Error(`Gemini API error ${res.status}: ${bodyText}`);
        }

        const data: any = await res.json();
        const text = String(data?.candidates?.[0]?.content?.parts?.[0]?.text || '').trim();
        if (!text) {
          errors.push(`${model}: empty response`);
          break;
        }
        return { text, modelUsed: model };
      } catch (err) {
        if (attempt < 2) {
          await new Promise((r) => setTimeout(r, 2000));
          continue;
        }
        errors.push(`${model}: ${(err as Error).message}`);
      }
    }
  }

  throw new Error(`Semua model Gemini gagal (${errors.join(' | ')})`);
}
