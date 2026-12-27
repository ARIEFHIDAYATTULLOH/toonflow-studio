import type {
  AffiliateItem,
  AppSettings,
  NicheId,
  PlatformId,
  PublishLog,
  RenderProgress,
  ScheduleConfig,
  TopicIdea,
  VideoProject,
} from '@shared/types';

async function jsonReq<T>(url: string, opts?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(opts?.headers || {}) },
    ...opts,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request gagal (${res.status})`);
  }
  return data as T;
}

export interface DashboardData {
  stats: {
    totalProjects: number;
    readyCount: number;
    monetizableCount: number;
    publishedSuccess: number;
    exportedCount: number;
    activeAffiliates: number;
  };
  todayNiche: NicheId;
  autopilotBusy: boolean;
  schedule: ScheduleConfig;
  connections: {
    youtube: boolean;
    youtubeChannelTitle?: string;
    tiktok: boolean;
    tiktokUsername?: string;
    tiktokPostMode?: string;
    facebook: boolean;
    facebookPageName?: string;
  };
  recentProjects: VideoProject[];
  recentLogs: PublishLog[];
}

export interface DatabaseBackupInfo {
  fileName: string;
  sizeBytes: number;
  createdAt: string;
}

export interface SettingsResponse extends AppSettings {
  hasGeminiApiKey?: boolean;
  hasOpenaiApiKey?: boolean;
  hasElevenlabsApiKey?: boolean;
  hasYoutubeClientSecret?: boolean;
  hasTiktokClientSecret?: boolean;
  youtubeConnected?: boolean;
  tiktokConnected?: boolean;
  facebookConnected?: boolean;
}

export const api = {
  getDashboard: () => jsonReq<DashboardData>('/api/dashboard'),
  getIdeas: (niche?: NicheId) =>
    jsonReq<{ ideas: TopicIdea[] }>(niche ? `/api/ideas?niche=${niche}` : '/api/ideas'),
  getProjects: () => jsonReq<{ projects: VideoProject[] }>('/api/projects'),
  getProject: (id: string) => jsonReq<{ project: VideoProject }>(`/api/projects/${id}`),
  createProject: (payload: {
    niche: NicheId;
    topicKey?: string;
    customTopic?: string;
    forceProvider?: 'local' | 'gemini' | 'openai';
  }) =>
    jsonReq<{ project: VideoProject }>('/api/projects', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateProject: (id: string, payload: Partial<VideoProject>) =>
    jsonReq<{ project: VideoProject }>(`/api/projects/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  deleteProject: (id: string) =>
    jsonReq<{ deleted: boolean }>(`/api/projects/${id}`, { method: 'DELETE' }),
  renderProject: (id: string) =>
    jsonReq<{ started: boolean }>(`/api/projects/${id}/render`, { method: 'POST' }),
  getProgress: (id: string) =>
    jsonReq<{ progress: RenderProgress }>(`/api/projects/${id}/progress`),
  publishProject: (id: string, platforms: PlatformId[]) =>
    jsonReq<{ logs: PublishLog[]; project: VideoProject }>(`/api/projects/${id}/publish`, {
      method: 'POST',
      body: JSON.stringify({ platforms }),
    }),
  runAutopilotNow: (niche?: NicheId, publishImmediately = true) =>
    jsonReq<{ started: boolean; message: string }>('/api/autopilot/run-now', {
      method: 'POST',
      body: JSON.stringify({ niche, publishImmediately }),
    }),
  getSchedule: () => jsonReq<{ schedule: ScheduleConfig; todayNiche: NicheId }>('/api/schedule'),
  updateSchedule: (payload: Partial<ScheduleConfig>) =>
    jsonReq<{ schedule: ScheduleConfig }>('/api/schedule', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  getPublishLogs: () => jsonReq<{ logs: PublishLog[] }>('/api/publish-logs'),
  getAffiliates: () => jsonReq<{ affiliates: AffiliateItem[] }>('/api/affiliates'),
  createAffiliate: (payload: Omit<AffiliateItem, 'id' | 'createdAt'>) =>
    jsonReq<{ affiliate: AffiliateItem }>('/api/affiliates', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateAffiliate: (id: string, payload: Partial<AffiliateItem>) =>
    jsonReq<{ affiliate: AffiliateItem }>(`/api/affiliates/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  deleteAffiliate: (id: string) =>
    jsonReq<{ deleted: boolean }>(`/api/affiliates/${id}`, { method: 'DELETE' }),
  getBackups: () => jsonReq<{ backups: DatabaseBackupInfo[] }>('/api/backups'),
  createBackup: () => jsonReq<{ backup: DatabaseBackupInfo }>('/api/backups', { method: 'POST' }),
  getSettings: () => jsonReq<{ settings: SettingsResponse }>('/api/settings'),
  updateSettings: (payload: Partial<AppSettings>) =>
    jsonReq<{ settings: SettingsResponse }>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  getYoutubeAuthUrl: () => jsonReq<{ url: string }>('/api/auth/youtube/url'),
  getTikTokAuthUrl: () => jsonReq<{ url: string }>('/api/auth/tiktok/url'),
  testFacebook: (pageId: string, pageAccessToken: string) =>
    jsonReq<{ connected: boolean; name: string; followers?: number }>('/api/auth/facebook/test', {
      method: 'POST',
      body: JSON.stringify({ pageId, pageAccessToken }),
    }),
  createWindowsAutostartScripts: () =>
    jsonReq<{ saved: boolean; batPath: string; ps1Path: string }>('/api/scripts/windows-autostart'),
  runAutoReplyComments: (dryRun = false) =>
    jsonReq<{
      youtube: { status: string; message: string; replies: any[] };
      tiktok: { status: string; message: string; replies: any[] };
    }>('/api/comments/auto-reply', {
      method: 'POST',
      body: JSON.stringify({ dryRun }),
    }),
};
