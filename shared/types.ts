export type NicheId = 'pertanian' | 'kesehatan' | 'keuangan' | 'fakta_unik';

export type BackgroundId =
  | 'sawah_desa'
  | 'kolam_bioflok'
  | 'pos_ronda'
  | 'halaman_jemur'
  | 'dapur_nutrisi'
  | 'warung_umkm'
  | 'lab_sains'
  | 'kebun_organik';

export type HatStyle = 'caping' | 'peci' | 'bandana' | 'koki' | 'kacamata' | 'none';

export type OutfitStyle = 'petani' | 'sarung' | 'kaos' | 'apron' | 'jas' | 'kemeja';

export type Expression =
  | 'normal'
  | 'kaget'
  | 'senang'
  | 'curiga'
  | 'bingung'
  | 'bangga'
  | 'marah';

export type Pose =
  | 'berdiri'
  | 'menunjuk'
  | 'menabur'
  | 'melompat'
  | 'pegang_hp'
  | 'menggeleng'
  | 'angkat_tangan';

export type PropId =
  | 'none'
  | 'ember_ikan'
  | 'bibit_padi'
  | 'koin_rp'
  | 'tanda_tanya'
  | 'centang_hijau'
  | 'silang_merah'
  | 'vitamin'
  | 'grafik_naik'
  | 'lampu_ide'
  | 'papan_info';

export type CameraMotion = 'zoom_in' | 'zoom_out' | 'pan_left' | 'pan_right' | 'static';

export type TimeOfDay = 'pagi' | 'siang' | 'sore' | 'malam';

export type SfxId = 'whoosh' | 'pop' | 'ding' | 'splash';

export type PlatformId = 'youtube' | 'tiktok' | 'facebook' | 'export';

export interface SceneCharacter {
  id: string;
  name: string;
  side: 'left' | 'right' | 'center';
  hat: HatStyle;
  outfit: OutfitStyle;
  bodyColor: string;
  expression: Expression;
  pose: Pose;
  speaking: boolean;
}

export interface SubtitleChunk {
  text: string;
  startSec: number;
  endSec: number;
  emphasisWord?: string;
}

export interface StoryboardScene {
  id: string;
  index: number;
  narration: string;
  durationSec: number;
  background: BackgroundId;
  aiBackgroundPath?: string;
  cameraMotion: CameraMotion;
  timeOfDay: TimeOfDay;
  characters: SceneCharacter[];
  prop: PropId;
  highlightText?: string;
  sfx?: SfxId;
  audioPath?: string;
  subtitles?: SubtitleChunk[];
}

export interface VideoProject {
  id: string;
  title: string;
  slug: string;
  niche: NicheId;
  hookText: string;
  description: string;
  hashtags: string[];
  ctaQuestion: string;
  status: 'draft' | 'rendering' | 'ready' | 'published' | 'failed';
  scenes: StoryboardScene[];
  totalDurationSec: number;
  videoPath?: string;
  thumbnailPath?: string;
  exportDir?: string;
  affiliateId?: string;
  createdAt: string;
  updatedAt: string;
  lastError?: string;
  monetizationScore?: {
    total: number;
    durationOk: boolean;
    hasHook: boolean;
    hasCta: boolean;
    originalAudio: boolean;
    hasAffiliate: boolean;
    notes: string[];
  };
}

export interface ScheduleConfig {
  enabled: boolean;
  youtubeTime: string; // HH:mm
  tiktokTime: string;
  facebookTime: string;
  timezone: string;
  videosPerDay: number;
  nicheRotation: NicheId[]; // 7 entries Mon-Sun or Sun-Sat (0=Sun..6=Sat)
  autoPublishPlatforms: PlatformId[];
  lastAutopilotRunAt?: string;
  lastAutopilotProjectId?: string;
}

export interface PublishLog {
  id: string;
  projectId: string;
  projectTitle: string;
  platform: PlatformId;
  status: 'success' | 'failed' | 'queued' | 'exported';
  remoteId?: string;
  remoteUrl?: string;
  message: string;
  scheduledFor?: string;
  publishedAt: string;
}

export interface AffiliateItem {
  id: string;
  name: string;
  niche: NicheId;
  url: string;
  ctaTemplate: string;
  estimatedCommissionRp: number;
  active: boolean;
  createdAt: string;
}

export interface AppSettings {
  channelHandle: string;
  channelName: string;
  targetDurationSec: number;
  textProvider: 'local' | 'gemini' | 'openai';
  geminiApiKey: string;
  openaiApiKey: string;
  bgProvider: 'procedural' | 'pollinations' | 'gemini' | 'openai';
  ttsProvider: 'edge' | 'windows' | 'openai' | 'elevenlabs';
  ttsVoice: string;
  ttsRate: string;
  elevenlabsApiKey: string;
  elevenlabsVoiceId: string;
  // OAuth / Platform credentials
  youtubeClientId: string;
  youtubeClientSecret: string;
  youtubeRedirectUri: string;
  youtubeAccessToken: string;
  youtubeRefreshToken: string;
  youtubeAccessTokenExpiresAt: number;
  youtubeChannelTitle: string;
  tiktokClientKey: string;
  tiktokClientSecret: string;
  tiktokRedirectUri: string;
  tiktokAccessToken: string;
  tiktokRefreshToken: string;
  tiktokAccessTokenExpiresAt: number;
  tiktokPostMode: 'DIRECT_POST' | 'DIRECT_POST_PRIVATE' | 'INBOX_DRAFT';
  tiktokUsername: string;
  facebookPageId: string;
  facebookPageAccessToken: string;
  facebookPageName: string;
  enableBgm: boolean;
  bgmVolume: number;
  enableSfx: boolean;
}

export interface TopicIdea {
  id: string;
  niche: NicheId;
  title: string;
  hookText: string;
  summary: string;
  hashtags: string[];
  estimatedViews: string;
  used: boolean;
  source: 'local' | 'gemini' | 'openai';
}

export interface RenderProgress {
  projectId: string;
  phase: 'idle' | 'tts' | 'backgrounds' | 'audio_mix' | 'rendering_frames' | 'thumbnail' | 'export' | 'done' | 'error';
  percent: number;
  message: string;
  updatedAt: string;
}

export const NICHE_LABELS: Record<NicheId, { label: string; emoji: string; color: string; desc: string }> = {
  pertanian: {
    label: 'Pertanian & Cerita Desa',
    emoji: '🌾',
    color: '#10b981',
    desc: 'Tips sawah, kolam, ternak & drama desa ala NutriToon',
  },
  kesehatan: {
    label: 'Nutrisi & Kesehatan',
    emoji: '🥦',
    color: '#22c55e',
    desc: 'Fakta makanan, vitamin, & kebiasaan sehat harian',
  },
  keuangan: {
    label: 'Keuangan & UMKM',
    emoji: '💰',
    color: '#f59e0b',
    desc: 'Tips hemat, bisnis desa, & anti boncos untuk pemula',
  },
  fakta_unik: {
    label: 'Fakta Unik & Sains',
    emoji: '💡',
    color: '#38bdf8',
    desc: 'Fenomena sehari-hari & eksperimen sederhana yang bikin kaget',
  },
};

export const BACKGROUND_LABELS: Record<BackgroundId, string> = {
  sawah_desa: 'Sawah Desa & Gunung',
  kolam_bioflok: 'Kolam Bioflok Biru',
  pos_ronda: 'Pos Ronda RT 05',
  halaman_jemur: 'Halaman Jemur Gabah',
  dapur_nutrisi: 'Dapur Edukasi Nutrisi',
  warung_umkm: 'Warung & UMKM Desa',
  lab_sains: 'Lab Sains Sederhana',
  kebun_organik: 'Kebun Organik Cerah',
};
