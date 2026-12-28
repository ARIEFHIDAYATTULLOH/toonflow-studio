import crypto from 'node:crypto';
import {
  getActiveAffiliateForNiche,
  getRecentTopicTitles,
  getSettings,
  getUsedTopicKeys,
  markTopicUsed,
} from '../db.js';
import {
  TOPIC_BANK,
  estimateDurationFromNarration,
  type TopicTemplate,
} from '../data/topicBank.js';
import { callGeminiGenerateText } from './geminiClient.js';
import type {
  BackgroundId,
  CameraMotion,
  Expression,
  HatStyle,
  NicheId,
  OutfitStyle,
  Pose,
  PropId,
  SceneCharacter,
  SfxId,
  StoryboardScene,
  TimeOfDay,
  TopicIdea,
  VideoProject,
} from '../../shared/types.js';

export function slugify(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'video'
  );
}

function resolveSceneBackground(
  niche: NicheId,
  narration: string,
  fallback: BackgroundId,
  storyTitle: string,
  sceneIndex: number
): BackgroundId {
  const text = narration.toLowerCase();

  // Explicit narrative locations always take priority over template defaults.
  if (/(kolam|bioflok|lele|bibit ikan|ikan nila|ikan mas|parit keliling|tambak)/.test(text)) return 'kolam_bioflok';
  if (/(sawah|minapadi|padi|wereng|tanam padi|bibit padi|batang padi)/.test(text)) return 'sawah_desa';
  if (/(jemur|gabah|hasil panen|padi menguning|karung beras|gabah kering|panen raya)/.test(text)) return 'halaman_jemur';
  if (/(warung|pasar|jualan|pedagang|pembeli|toko|pelanggan)/.test(text)) return 'warung_umkm';
  if (/(kebun|sayuran|bedengan|kompos|pupuk organik|tanaman cabai|menyiram tanaman)/.test(text)) return 'kebun_organik';
  if (/(pos ronda|warga berkumpul|tetangga|rapat warga|balai desa)/.test(text)) return 'pos_ronda';
  if (/(memasak|resep|bahan makanan|sayur|buah|dapur|sarapan|memotong bahan)/.test(text)) return 'dapur_nutrisi';
  if (/(eksperimen|laboratorium|reaksi kimia|mikroskop|percobaan|peneliti|sampel)/.test(text)) return 'lab_sains';

  // If a template repeats only its niche's generic setting, rotate through
  // relevant environments deterministically so identical categories do not
  // force every scene and every story into the same background.
  const nicheDefault: Record<NicheId, BackgroundId> = {
    pertanian: 'sawah_desa',
    kesehatan: 'dapur_nutrisi',
    keuangan: 'warung_umkm',
    fakta_unik: 'lab_sains',
  };
  if (fallback !== nicheDefault[niche]) return fallback;

  const choices: Record<NicheId, BackgroundId[]> = {
    pertanian: ['sawah_desa', 'kolam_bioflok', 'halaman_jemur', 'kebun_organik', 'warung_umkm'],
    kesehatan: ['dapur_nutrisi', 'kebun_organik', 'lab_sains', 'warung_umkm'],
    keuangan: ['warung_umkm', 'pos_ronda', 'halaman_jemur', 'dapur_nutrisi'],
    fakta_unik: ['lab_sains', 'dapur_nutrisi', 'kebun_organik', 'pos_ronda'],
  };
  const options = choices[niche];
  return options[stableTopicIndex(`${storyTitle}:${sceneIndex}:${text}`, options.length)];
}

function templateToScenes(tpl: TopicTemplate): StoryboardScene[] {
  const storyCharacters = createStoryCharacters(tpl.niche, tpl.title);
  return tpl.scenes.map((s, idx) => {
    const narration = s.narration
      .split(tpl.charA.name).join(storyCharacters.charA.name)
      .split(tpl.charB.name).join(storyCharacters.charB.name);
    const characters: SceneCharacter[] = [
      {
        id: 'char_a',
        name: storyCharacters.charA.name,
        side: s.showB ? 'left' : 'center',
        hat: storyCharacters.charA.hat,
        outfit: storyCharacters.charA.outfit,
        hairStyle: stableTopicIndex(`${tpl.title}:hair-a`, 4) === 0 ? 'short' : stableTopicIndex(`${tpl.title}:hair-a`, 4) === 1 ? 'curly' : stableTopicIndex(`${tpl.title}:hair-a`, 4) === 2 ? 'long' : 'bald',
        bodyColor: storyCharacters.charA.bodyColor,
        expression: s.aExpr,
        pose: s.aPose,
        speaking: s.speaker === 'a' || s.speaker === 'both' || s.speaker === 'narrator',
      },
    ];
    if (s.showB) {
      characters.push({
        id: 'char_b',
        name: storyCharacters.charB.name,
        side: 'right',
        hat: storyCharacters.charB.hat,
        outfit: storyCharacters.charB.outfit,
        hairStyle: stableTopicIndex(`${tpl.title}:hair-b`, 4) === 0 ? 'short' : stableTopicIndex(`${tpl.title}:hair-b`, 4) === 1 ? 'curly' : stableTopicIndex(`${tpl.title}:hair-b`, 4) === 2 ? 'long' : 'bald',
        bodyColor: storyCharacters.charB.bodyColor,
        expression: s.bExpr || 'normal',
        pose: s.bPose || 'berdiri',
        speaking: s.speaker === 'b' || s.speaker === 'both',
      });
    }
    return {
      id: `scene_${idx}_${crypto.randomBytes(3).toString('hex')}`,
      index: idx,
      narration,
      durationSec: estimateDurationFromNarration(s.narration),
      background: resolveSceneBackground(tpl.niche, narration, s.background, tpl.title, idx),
      cameraMotion: s.cameraMotion,
      timeOfDay: s.timeOfDay,
      characters,
      prop: s.prop,
      highlightText: s.highlightText,
      sfx: s.sfx,
    };
  });
}

export function listIdeas(niche?: NicheId): TopicIdea[] {
  const used = getUsedTopicKeys();
  const filtered = niche ? TOPIC_BANK.filter((t) => t.niche === niche) : TOPIC_BANK;
  return filtered.map((t) => ({
    id: t.key,
    niche: t.niche,
    title: t.title,
    hookText: t.hookText,
    summary: t.summary,
    hashtags: t.hashtags,
    estimatedViews: t.estimatedViews,
    used: used.has(t.key) || used.has(t.title.toLowerCase()),
    source: 'local',
  }));
}

function parseStrictJson(rawText: string): any {
  const cleaned = rawText
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  return JSON.parse(cleaned);
}

async function callGeminiJson(prompt: string, apiKey: string): Promise<any> {
  const { text, modelUsed } = await callGeminiGenerateText({
    apiKey,
    prompt,
    temperature: 0.9,
    responseMimeType: 'application/json',
  });
  console.log(`[ideaGenerator] Gemini storyboard generated with model: ${modelUsed}`);
  return parseStrictJson(text);
}

async function callOpenAiJson(prompt: string, apiKey: string): Promise<any> {
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: 'gpt-4o-mini',
      temperature: 0.9,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content: 'Kamu adalah penulis naskah video animasi pendek viral Indonesia bergaya @nutritoon_id. Selalu balas dalam JSON valid.',
        },
        { role: 'user', content: prompt },
      ],
    }),
  });
  if (!res.ok) {
    throw new Error(`OpenAI API error ${res.status}: ${await res.text()}`);
  }
  const data: any = await res.json();
  const text = data?.choices?.[0]?.message?.content;
  if (!text) throw new Error('OpenAI returned empty response');
  return parseStrictJson(text);
}

function buildAiStoryboardPrompt(
  niche: NicheId,
  customTopic: string,
  avoidTitles: string[],
  performanceHint?: string
): string {
  const bgList = 'sawah_desa, kolam_bioflok, pos_ronda, halaman_jemur, dapur_nutrisi, warung_umkm, lab_sains, kebun_organik';
  const propList = 'none, ember_ikan, bibit_padi, koin_rp, tanda_tanya, centang_hijau, silang_merah, vitamin, grafik_naik, lampu_ide, papan_info';
  const hatList = 'caping, peci, bandana, koki, kacamata, none';
  const outfitList = 'petani, sarung, kaos, apron, jas, kemeja';
  const poseList = 'berdiri, menunjuk, menabur, melompat, pegang_hp, menggeleng, angkat_tangan';
  const exprList = 'normal, kaget, senang, curiga, bingung, bangga, marah';

  return `
Buat 1 skenario video animasi vertikal 9:16 berbahasa Indonesia bergaya storytelling VIRAL FYP/Shorts (seperti @nutritoon_id / edukasi animasi 1 juta+ views).
Niche: ${niche}
Topik/Arahan: ${customTopic || 'Pilih topik baru yang bikin kaget, sangat relevan untuk orang Indonesia sehari-hari, dan punya efek "baru tahu!"'}
Hindari topik yang sudah dipakai: ${avoidTitles.slice(0, 20).join('; ') || 'tidak ada'}
${performanceHint ? `DATA PERFORMA CHANNEL: ${performanceHint}` : ''}

ATURAN IDENTITAS VISUAL (WAJIB):
- Buat dua karakter dengan nama Indonesia yang berbeda dan spesifik untuk cerita ini. Jangan memakai nama tokoh yang sama terus-menerus dari video sebelumnya.
- Pilih profesi, aksesori kepala, dan kostum yang benar-benar sesuai dengan topik dan lokasi cerita. Petani memakai pakaian kerja pertanian; peneliti memakai jas lab; pedagang memakai pakaian pemilik toko; koki memakai apron/topi koki.
- Jangan memberi kostum yang sama kepada semua tokoh. Bedakan siluet dan warna dominan kedua karakter.
- Pertahankan nama, kostum, dan warna karakter yang sama di seluruh adegan dalam satu cerita.
- Setiap adegan harus memilih lokasi yang paling tepat dengan narasi. Variasikan sudut pandang dan detail lokasi; jangan menaruh semua adegan di satu latar jika narasi berpindah tempat.
- Jangan memakai nama Pak Slamet, Juragan Ipul, Mas Budi, atau Prof. Darto sebagai karakter default.

ATURAN KETAT ALGORITMA VIEWER, LIKE, KOMEN & FOLLOW (WAJIB DIPATUHI):
1. DURASI SWEET SPOT: Total kata narasi HARUS tepat 152 hingga 170 kata (agar saat dibaca kecepatan +12% durasinya 61–67 detik — lolos syarat TikTok Creator Rewards >60 detik SEKALIGUS sangat padat agar Average Percentage Viewed YouTube Shorts & TikTok tinggi).
2. 10 ADEGAN DINAMIS (14–18 kata per adegan, TANPA basa-basi pembuka seperti "Halo guys" atau "Pernahkah kamu..."):
   - Adegan 1 (HOOK 2 DETIK PERTAMA): Langsung lempar fakta kontras / konflik mengejutkan + OPEN LOOP! Contoh: "Jangan kaget! Ternyata..." atau "Banyak orang Indonesia masih salah besar soal..." agar orang berhenti scroll seketika.
   - Adegan 2–4: Bangun konflik lucu/mengejutkan antara Karakter A & B lalu masuk ke fakta inti yang bikin penasaran.
   - Adegan 5 (MID-VIDEO RE-HOOK): Sisipkan kalimat penahan retensi seperti "Tapi tunggu dulu, fakta nomor dua ini yang paling bikin melongo!" agar penonton tidak swipe di tengah.
   - Adegan 6–8: Berikan payoff/trik praktis bernilai tinggi yang bikin penonton ingin LIKE & SIMPAN (SAVE).
   - Adegan 9: Dampak nyata / hasil mengejutkan + ajakan singkat simpan/bagikan ke keluarga/teman.
   - Adegan 10 (DEBAT CTA + SUBSCRIBE/FOLLOW): Wajib ajukan pertanyaan pilihan mudah A vs B ("Kalau kamu tim A atau tim B? Tulis di komentar!") + ajakan follow/subscribe untuk episode seru besok.
3. HOOK TEXT: Maksimal 7 kata HURUF BESAR, kontras tajam, memancing klik & rasa ingin tahu tinggi.
4. HASHTAGS: Berikan 6–8 hashtag SEO Indonesia campuran (tag niche + #ceritaanimasi + #edukasi + #faktamenarik + #animasiindonesia).

Balas dengan JSON persis seperti struktur ini:
{
  "title": "Judul klik-worthy & SEO Indonesia maks 78 karakter (tanpa #Shorts)",
  "hookText": "TEKS HOOK KONTRAS HURUF BESAR MAKS 7 KATA!",
  "description": "Deskripsi 2 kalimat memicu penasaran + manfaat nonton sampai akhir",
  "hashtags": ["#ceritaanimasi", "#animasiindonesia", "#edukasi", "#faktamenarik", "#tag5", "#tag6"],
  "ctaQuestion": "Pertanyaan pilihan mudah A vs B untuk kolom komentar?",
  "charA": { "name": "Nama A", "hat": "satu dari: ${hatList}", "outfit": "satu dari: ${outfitList}", "bodyColor": "#16A34A" },
  "charB": { "name": "Nama B", "hat": "satu dari: ${hatList}", "outfit": "satu dari: ${outfitList}", "bodyColor": "#7C3AED" },
  "scenes": [
    {
      "narration": "14-18 kata bahasa Indonesia natural, punchy, storytelling...",
      "background": "satu dari: ${bgList}",
      "timeOfDay": "pagi | siang | sore | malam",
      "cameraMotion": "zoom_in | zoom_out | pan_left | pan_right | static",
      "prop": "satu dari: ${propList}",
      "highlightText": "WAJIB DI 6+ ADEGAN: 2-3 KATA HURUF BESAR",
      "sfx": "whoosh | pop | ding | splash",
      "speaker": "a | b | both | narrator",
      "aPose": "satu dari: ${poseList}",
      "aExpr": "satu dari: ${exprList}",
      "bPose": "satu dari: ${poseList}",
      "bExpr": "satu dari: ${exprList}",
      "showB": true
    }
  ]
}
`.trim();
}

const VALID_BGS: BackgroundId[] = ['sawah_desa', 'kolam_bioflok', 'pos_ronda', 'halaman_jemur', 'dapur_nutrisi', 'warung_umkm', 'lab_sains', 'kebun_organik'];
const VALID_PROPS: PropId[] = ['none', 'ember_ikan', 'bibit_padi', 'koin_rp', 'tanda_tanya', 'centang_hijau', 'silang_merah', 'vitamin', 'grafik_naik', 'lampu_ide', 'papan_info'];
const VALID_HATS: HatStyle[] = ['caping', 'peci', 'bandana', 'koki', 'kacamata', 'none'];
const VALID_OUTFITS: OutfitStyle[] = ['petani', 'sarung', 'kaos', 'apron', 'jas', 'kemeja'];
const VALID_POSES: Pose[] = ['berdiri', 'menunjuk', 'menabur', 'melompat', 'pegang_hp', 'menggeleng', 'angkat_tangan'];
const VALID_EXPRS: Expression[] = ['normal', 'kaget', 'senang', 'curiga', 'bingung', 'bangga', 'marah'];
const VALID_CAMERAS: CameraMotion[] = ['zoom_in', 'zoom_out', 'pan_left', 'pan_right', 'static'];
const VALID_TIMES: TimeOfDay[] = ['pagi', 'siang', 'sore', 'malam'];
const VALID_SFX: SfxId[] = ['whoosh', 'pop', 'ding', 'splash'];

function pickValid<T extends string>(val: any, allowed: T[], fallback: T): T {
  return allowed.includes(val) ? val : fallback;
}

const LOCAL_NAME_PAIRS: Array<[string, string]> = [
  ['Raka', 'Naya'], ['Dimas', 'Alya'], ['Bayu', 'Sinta'], ['Fajar', 'Mira'],
  ['Rendi', 'Laras'], ['Arga', 'Tari'], ['Ilham', 'Citra'], ['Bima', 'Keira'],
  ['Rafi', 'Nadia'], ['Yoga', 'Intan'], ['Danu', 'Vina'], ['Adit', 'Zahra'],
];

function stableTopicIndex(value: string, modulo: number): number {
  return crypto.createHash('sha256').update(value.toLowerCase().trim()).digest().readUInt32BE(0) % modulo;
}

function createStoryCharacters(niche: NicheId, topic: string): {
  charA: TopicTemplate['charA'];
  charB: TopicTemplate['charB'];
} {
  const [nameA, nameB] = LOCAL_NAME_PAIRS[stableTopicIndex(topic, LOCAL_NAME_PAIRS.length)];
  const palette = [
    ['#0F766E', '#D97706'], ['#2563EB', '#BE185D'], ['#7C3AED', '#0F766E'],
    ['#B45309', '#1D4ED8'], ['#047857', '#9333EA'], ['#C2410C', '#0369A1'],
  ][stableTopicIndex(`palette:${topic}`, 6)];
  const topicText = topic.toLowerCase();
  const defaultRoles: Record<NicheId, [HatStyle, OutfitStyle, HatStyle, OutfitStyle]> = {
    pertanian: ['caping', 'petani', 'bandana', 'kaos'],
    kesehatan: ['kacamata', 'jas', 'bandana', 'apron'],
    keuangan: ['peci', 'kemeja', 'none', 'kaos'],
    fakta_unik: ['kacamata', 'jas', 'none', 'kemeja'],
  };
  let roles: [HatStyle, OutfitStyle, HatStyle, OutfitStyle] = defaultRoles[niche];

  // Match character clothing to the actual story subject.
  if (niche === 'pertanian') {
    if (/(ikan|kolam|lele|bioflok|tambak)/.test(topicText)) roles = ['caping', 'petani', 'bandana', 'apron'];
    else if (/(pasar|warung|jualan|dagang|umkm)/.test(topicText)) roles = ['peci', 'kemeja', 'bandana', 'apron'];
    else if (/(kebun|sayur|organik|kompos)/.test(topicText)) roles = ['caping', 'petani', 'none', 'kaos'];
  } else if (niche === 'kesehatan') {
    if (/(resep|sarapan|masak|makanan|nutrisi|protein)/.test(topicText)) roles = ['koki', 'apron', 'bandana', 'kaos'];
    else if (/(dokter|vitamin|obat|jantung|laboratorium)/.test(topicText)) roles = ['kacamata', 'jas', 'bandana', 'jas'];
  } else if (niche === 'keuangan') {
    if (/(warung|pasar|jualan|dagang|umkm|usaha)/.test(topicText)) roles = ['peci', 'kemeja', 'bandana', 'apron'];
    else if (/(menabung|hemat|uang|modal|investasi)/.test(topicText)) roles = ['kacamata', 'kemeja', 'none', 'kaos'];
  } else if (niche === 'fakta_unik') {
    if (/(eksperimen|laboratorium|reaksi kimia|mikroskop|sains)/.test(topicText)) roles = ['kacamata', 'jas', 'none', 'kemeja'];
    else roles = ['bandana', 'kaos', 'kacamata', 'kemeja'];
  }
  const [hatA, outfitA, hatB, outfitB] = roles;
  return {
    charA: { name: nameA, hat: hatA, outfit: outfitA, bodyColor: palette[0] },
    charB: { name: nameB, hat: hatB, outfit: outfitB, bodyColor: palette[1] },
  };
}

function buildCustomLocalTemplate(niche: NicheId, customTopic: string): TopicTemplate {
  const defaultBg: BackgroundId =
    niche === 'pertanian' ? 'sawah_desa' :
    niche === 'kesehatan' ? 'dapur_nutrisi' :
    niche === 'keuangan' ? 'warung_umkm' : 'lab_sains';

  const topic = customTopic.trim();
  return {
    key: `custom_${slugify(topic)}`,
    niche,
    title: `${topic} — Rahasia Praktis yang Jarang Diketahui!`,
    hookText: `${topic.toUpperCase().slice(0, 42)}?!`,
    summary: `Cerita edukasi singkat seputar ${topic}.`,
    description: `Banyak orang masih salah paham soal ${topic}. Tonton cerita animasi singkat ini sampai habis untuk tahu trik praktis yang bisa langsung dicoba!`,
    hashtags: ['#ceritaanimasi', '#edukasi', '#tipspraktis', `#${niche.replace('_', '')}`],
    ctaQuestion: `Menurut kamu, cara soal ${topic} ini sudah sering dilakukan di tempatmu belum? Tulis di komentar!`,
    estimatedViews: '100K – 400K',
    ...createStoryCharacters(niche, topic),
    scenes: [
      { narration: `Banyak orang masih penasaran dan sering keliru ketika membahas soal ${topic} dalam kehidupan sehari-hari.`, background: defaultBg, timeOfDay: 'pagi', cameraMotion: 'zoom_in', prop: 'tanda_tanya', highlightText: 'BANYAK YANG KELIRU!', sfx: 'whoosh', speaker: 'b', aPose: 'berdiri', aExpr: 'normal', bPose: 'menggeleng', bExpr: 'bingung', showB: true },
      { narration: `Suatu pagi, ${createStoryCharacters(niche, topic).charB.name} langsung heboh karena merasa cara lamanya soal ${topic} ternyata tidak membuahkan hasil maksimal.`, background: defaultBg, timeOfDay: 'pagi', cameraMotion: 'pan_right', prop: 'silang_merah', sfx: 'pop', speaker: 'b', aPose: 'berdiri', aExpr: 'normal', bPose: 'angkat_tangan', bExpr: 'kaget', showB: true },
      { narration: `${createStoryCharacters(niche, topic).charA.name} tersenyum santai lalu mengajak duduk sebentar. Rahasianya bukan kerja makin keras, tapi tahu urutan langkah yang benar.`, background: 'pos_ronda', timeOfDay: 'siang', cameraMotion: 'zoom_in', prop: 'lampu_ide', highlightText: 'TRIK SEDERHANA', sfx: 'ding', speaker: 'a', aPose: 'menunjuk', aExpr: 'bangga', bPose: 'berdiri', bExpr: 'curiga', showB: true },
      { narration: `Langkah pertama dalam ${topic} adalah memahami penyebab utamanya sebelum buru-buru mengeluarkan biaya besar yang tidak perlu.`, background: defaultBg, timeOfDay: 'siang', cameraMotion: 'pan_left', prop: 'papan_info', highlightText: 'LANGKAH 1: AMATI', sfx: 'pop', speaker: 'a', aPose: 'menunjuk', aExpr: 'normal', showB: false },
      { narration: `Langkah kedua, mulai dari percobaan skala kecil terlebih dahulu agar hasilnya bisa kita ukur dengan tenang tanpa risiko berat.`, background: defaultBg, timeOfDay: 'siang', cameraMotion: 'zoom_out', prop: 'centang_hijau', highlightText: 'LANGKAH 2: SKALA KECIL', sfx: 'ding', speaker: 'a', aPose: 'menabur', aExpr: 'senang', showB: false },
      { narration: `Banyak pemula gagal bukan karena tidak mampu, melainkan terlalu terburu-buru ingin langsung mendapatkan hasil instan dalam semalam.`, background: defaultBg, timeOfDay: 'siang', cameraMotion: 'zoom_in', prop: 'silang_merah', sfx: 'whoosh', speaker: 'a', aPose: 'menggeleng', aExpr: 'normal', showB: false },
      { narration: `Langkah ketiga, biasakan mencatat perkembangan setiap minggu supaya kita tahu bagian mana yang paling berdampak besar.`, background: defaultBg, timeOfDay: 'sore', cameraMotion: 'pan_right', prop: 'grafik_naik', highlightText: 'LANGKAH 3: CATAT HASIL', sfx: 'ding', speaker: 'a', aPose: 'pegang_hp', aExpr: 'bangga', showB: false },
      { narration: `Setelah mencoba cara baru ini secara konsisten, ${createStoryCharacters(niche, topic).charB.name} kaget melihat perubahannya jauh lebih rapi, hemat, dan memuaskan.`, background: defaultBg, timeOfDay: 'sore', cameraMotion: 'zoom_in', prop: 'koin_rp', highlightText: 'HASIL MAKSIMAL!', sfx: 'ding', speaker: 'b', aPose: 'berdiri', aExpr: 'senang', bPose: 'melompat', bExpr: 'bangga', showB: true },
      { narration: `Ilmu praktis soal ${topic} seperti ini sangat bermanfaat jika dibagikan ke teman dan keluarga di sekitar kita.`, background: 'pos_ronda', timeOfDay: 'sore', cameraMotion: 'zoom_out', prop: 'centang_hijau', sfx: 'pop', speaker: 'a', aPose: 'angkat_tangan', aExpr: 'senang', showB: false },
      { narration: `Nah, kalau menurut kamu soal ${topic} ini lebih enak dipraktikkan mulai kapan? Tulis pendapatmu di komentar dan follow ya!`, background: 'pos_ronda', timeOfDay: 'sore', cameraMotion: 'static', prop: 'lampu_ide', highlightText: 'KOMEN & FOLLOW!', sfx: 'ding', speaker: 'a', aPose: 'menunjuk', aExpr: 'senang', bPose: 'angkat_tangan', bExpr: 'senang', showB: true },
    ],
  };
}

export async function generateProjectFromIdea(options: {
  niche: NicheId;
  topicKey?: string;
  customTopic?: string;
  forceProvider?: 'local' | 'gemini' | 'openai';
  performanceHint?: string;
}): Promise<VideoProject> {
  const settings = getSettings();
  const provider = options.forceProvider || settings.textProvider;
  const avoidTitles = getRecentTopicTitles(25);
  const used = getUsedTopicKeys();

  let chosenTemplate: TopicTemplate | null = null;

  // 1. If a specific local topicKey is picked
  if (options.topicKey) {
    chosenTemplate = TOPIC_BANK.find((t) => t.key === options.topicKey) || null;
  }

  // 2. If AI provider configured & no locked local topicKey
  if (!chosenTemplate && provider === 'gemini' && settings.geminiApiKey) {
    try {
      const prompt = buildAiStoryboardPrompt(
        options.niche,
        options.customTopic || '',
        avoidTitles,
        options.performanceHint
      );
      const raw = await callGeminiJson(prompt, settings.geminiApiKey);
      chosenTemplate = sanitizeAiTemplate(raw, options.niche, 'gemini');
    } catch (err) {
      console.warn('[ideaGenerator] Gemini failed, falling back to local:', (err as Error).message);
    }
  } else if (!chosenTemplate && provider === 'openai' && settings.openaiApiKey) {
    try {
      const prompt = buildAiStoryboardPrompt(
        options.niche,
        options.customTopic || '',
        avoidTitles,
        options.performanceHint
      );
      const raw = await callOpenAiJson(prompt, settings.openaiApiKey);
      chosenTemplate = sanitizeAiTemplate(raw, options.niche, 'openai');
    } catch (err) {
      console.warn('[ideaGenerator] OpenAI failed, falling back to local:', (err as Error).message);
    }
  }

  // 3. If user gave a custom topic text with local provider
  if (!chosenTemplate && options.customTopic?.trim()) {
    chosenTemplate = buildCustomLocalTemplate(options.niche, options.customTopic);
  }

  // 4. Otherwise pick next unused template from TOPIC_BANK matching niche
  if (!chosenTemplate) {
    const nichePool = TOPIC_BANK.filter((t) => t.niche === options.niche);
    const unused = nichePool.filter((t) => !used.has(t.key) && !used.has(t.title.toLowerCase()));
    const pool = unused.length > 0 ? unused : nichePool.length > 0 ? nichePool : TOPIC_BANK;
    chosenTemplate = pool[Math.floor(Math.random() * pool.length)];
  }

  const scenes = templateToScenes(chosenTemplate);
  const totalDurationSec = Math.round(scenes.reduce((acc, s) => acc + s.durationSec, 0) * 10) / 10;
  const affiliate = getActiveAffiliateForNiche(chosenTemplate.niche);
  const id = crypto.randomUUID();
  const now = new Date().toISOString();

  markTopicUsed(chosenTemplate.niche, chosenTemplate.title, chosenTemplate.key, id);

  return {
    id,
    title: chosenTemplate.title,
    slug: slugify(chosenTemplate.title),
    niche: chosenTemplate.niche,
    hookText: chosenTemplate.hookText,
    description: chosenTemplate.description,
    hashtags: chosenTemplate.hashtags,
    ctaQuestion: chosenTemplate.ctaQuestion,
    status: 'draft',
    scenes,
    totalDurationSec,
    affiliateId: affiliate?.id,
    createdAt: now,
    updatedAt: now,
  };
}

function sanitizeAiTemplate(raw: any, niche: NicheId, src: string): TopicTemplate {
  const safeScenes = Array.isArray(raw?.scenes) ? raw.scenes.slice(0, 12) : [];
  if (safeScenes.length < 4) {
    throw new Error(`${src} returned too few scenes`);
  }
  return {
    key: `${src}_${Date.now()}`,
    niche,
    title: String(raw.title || `Cerita ${niche}`).slice(0, 100),
    hookText: String(raw.hookText || raw.title || 'TONTON SAMPAI HABIS!').toUpperCase().slice(0, 68),
    summary: String(raw.description || '').slice(0, 160),
    description: String(raw.description || ''),
    hashtags: Array.isArray(raw.hashtags) ? raw.hashtags.map((h: any) => (String(h).startsWith('#') ? String(h) : `#${h}`)) : ['#ceritaanimasi', '#edukasi'],
    ctaQuestion: String(raw.ctaQuestion || 'Bagaimana pendapatmu? Tulis di komentar ya!'),
    estimatedViews: '150K – 600K',
    charA: {
      name: String(raw.charA?.name || createStoryCharacters(niche, String(raw.title || 'cerita baru')).charA.name),
      hat: pickValid(raw.charA?.hat, VALID_HATS, createStoryCharacters(niche, String(raw.title || 'cerita baru')).charA.hat),
      outfit: pickValid(raw.charA?.outfit, VALID_OUTFITS, createStoryCharacters(niche, String(raw.title || 'cerita baru')).charA.outfit),
      bodyColor: String(raw.charA?.bodyColor || createStoryCharacters(niche, String(raw.title || 'cerita baru')).charA.bodyColor),
    },
    charB: {
      name: String(raw.charB?.name || createStoryCharacters(niche, String(raw.title || 'cerita baru')).charB.name),
      hat: pickValid(raw.charB?.hat, VALID_HATS, createStoryCharacters(niche, String(raw.title || 'cerita baru')).charB.hat),
      outfit: pickValid(raw.charB?.outfit, VALID_OUTFITS, createStoryCharacters(niche, String(raw.title || 'cerita baru')).charB.outfit),
      bodyColor: String(raw.charB?.bodyColor || createStoryCharacters(niche, String(raw.title || 'cerita baru')).charB.bodyColor),
    },
    scenes: safeScenes.map((s: any) => ({
      narration: String(s.narration || '').trim(),
      background: pickValid(s.background, VALID_BGS, 'sawah_desa'),
      timeOfDay: pickValid(s.timeOfDay, VALID_TIMES, 'siang'),
      cameraMotion: pickValid(s.cameraMotion, VALID_CAMERAS, 'zoom_in'),
      prop: pickValid(s.prop, VALID_PROPS, 'none'),
      highlightText: s.highlightText ? String(s.highlightText).slice(0, 32) : undefined,
      sfx: pickValid(s.sfx, VALID_SFX, 'pop'),
      speaker: ['a', 'b', 'both', 'narrator'].includes(s.speaker) ? s.speaker : 'a',
      aPose: pickValid(s.aPose, VALID_POSES, 'menunjuk'),
      aExpr: pickValid(s.aExpr, VALID_EXPRS, 'normal'),
      bPose: pickValid(s.bPose, VALID_POSES, 'berdiri'),
      bExpr: pickValid(s.bExpr, VALID_EXPRS, 'normal'),
      showB: Boolean(s.showB),
    })),
  };
}
