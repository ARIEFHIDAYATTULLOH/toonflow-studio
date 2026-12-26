import { useState } from 'react';
import {
  CheckCircle2,
  Clock,
  DollarSign,
  ExternalLink,
  Film,
  FolderDown,
  Loader2,
  MessageSquareText,
  Play,
  Rocket,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { NICHE_LABELS, type NicheId, type VideoProject } from '@shared/types';
import { api, type DashboardData } from '../api';

interface Props {
  data: DashboardData | null;
  onRefresh: () => void;
  onOpenProject: (id: string) => void;
  onNavigate: (tab: string) => void;
}

export function DashboardView({ data, onRefresh, onOpenProject, onNavigate }: Props) {
  const [autopilotNiche, setAutopilotNiche] = useState<NicheId | ''>('');
  const [starting, setStarting] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [replying, setReplying] = useState(false);
  const [playerProject, setPlayerProject] = useState<VideoProject | null>(null);
  const [publishingId, setPublishingId] = useState<string | null>(null);

  const handleAutoReply = async () => {
    setReplying(true);
    setStatusMsg('Memeriksa komentar baru di YouTube & TikTok...');
    try {
      const res = await api.runAutoReplyComments(false);
      setStatusMsg(`💬 YT: ${res.youtube.message} | TT: ${res.tiktok.message}`);
    } catch (err) {
      setStatusMsg(`Gagal balas komentar: ${(err as Error).message}`);
    } finally {
      setReplying(false);
    }
  };

  const handleRunAutopilot = async () => {
    setStarting(true);
    setStatusMsg('');
    try {
      await api.runAutopilotNow(autopilotNiche || undefined, true);
      setStatusMsg('🚀 Autopilot dimulai! Aplikasi sedang memilih ide, membuat naskah, suara TTS, merender HD MP4, dan menyiapkan paket upload.');
      setTimeout(onRefresh, 1500);
    } catch (err) {
      setStatusMsg(`Gagal: ${(err as Error).message}`);
    } finally {
      setStarting(false);
    }
  };

  const handlePublish = async (proj: VideoProject) => {
    setPublishingId(proj.id);
    try {
      const res = await api.publishProject(proj.id, ['youtube', 'tiktok', 'export']);
      const ok = res.logs.filter((l) => l.status === 'success').length;
      const exp = res.logs.filter((l) => l.status === 'exported').length;
      setStatusMsg(`Selesai proses upload "${proj.title}": ${ok} tayang langsung, ${exp} disimpan ke folder siap unggah.`);
      onRefresh();
    } catch (err) {
      setStatusMsg(`Gagal upload: ${(err as Error).message}`);
    } finally {
      setPublishingId(null);
    }
  };

  const handleDelete = async (id: string) => {
    await api.deleteProject(id);
    onRefresh();
  };

  const stats = data?.stats;
  const todayInfo = NICHE_LABELS[data?.todayNiche || 'pertanian'];

  return (
    <div className="space-y-6">
      {/* Hero Autopilot Banner */}
      <div className="relative overflow-hidden rounded-2xl border border-emerald-500/30 bg-gradient-to-br from-emerald-950/70 via-slate-900 to-cyan-950/60 p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 text-xs font-medium">
              <Sparkles className="w-3.5 h-3.5" />
              Gaya Hybrid 2D-on-3D Indonesia • Lolos Durasi Monetisasi &gt;60 Detik
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
              Produksi & Auto-Upload Harian
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed">
              Pilih ide otomatis, buat narasi storytelling Indonesia, render animasi kartun 1080×1920 30fps,
              lalu jadwalkan ke <strong>YouTube Shorts</strong> dan <strong>TikTok</strong> di jam prime time WIB.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <select
              value={autopilotNiche}
              onChange={(e) => setAutopilotNiche(e.target.value as NicheId | '')}
              className="px-3.5 py-2.5 rounded-xl bg-slate-900/90 border border-slate-700 text-sm text-slate-200"
            >
              <option value="">Otomatis ({todayInfo.emoji} {todayInfo.label})</option>
              {Object.entries(NICHE_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.emoji} {v.label}
                </option>
              ))}
            </select>
            <button
              onClick={handleRunAutopilot}
              disabled={starting || data?.autopilotBusy}
              className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/25 transition cursor-pointer"
            >
              {starting || data?.autopilotBusy ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Rocket className="w-4 h-4" />
              )}
              {data?.autopilotBusy ? 'Sedang Memproduksi...' : 'Buat & Render 1 Video'}
            </button>
            <button
              onClick={handleAutoReply}
              disabled={replying}
              className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-60 border border-slate-700 text-slate-100 font-semibold text-sm flex items-center justify-center gap-2 transition cursor-pointer"
            >
              {replying ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <MessageSquareText className="w-4 h-4 text-sky-400" />
              )}
              Balas Komentar
            </button>
          </div>
        </div>
        {statusMsg && (
          <div className="mt-4 px-4 py-2.5 rounded-xl bg-slate-950/70 border border-slate-700 text-xs text-emerald-200">
            {statusMsg}
          </div>
        )}
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-4">
          <div className="flex items-center justify-between text-slate-400 text-xs mb-2">
            <span>Total Video</span>
            <Film className="w-4 h-4 text-sky-400" />
          </div>
          <div className="text-2xl font-bold text-white">{stats?.totalProjects ?? 0}</div>
          <div className="text-xs text-slate-400 mt-1">{stats?.readyCount ?? 0} siap tayang HD</div>
        </div>
        <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-4">
          <div className="flex items-center justify-between text-slate-400 text-xs mb-2">
            <span>Lolos &gt;60 Detik</span>
            <DollarSign className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-bold text-emerald-400">{stats?.monetizableCount ?? 0}</div>
          <div className="text-xs text-slate-400 mt-1">Syarat TikTok Rewards</div>
        </div>
        <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-4">
          <div className="flex items-center justify-between text-slate-400 text-xs mb-2">
            <span>Terunggah / Paket</span>
            <Upload className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-2xl font-bold text-white">
            {stats?.publishedSuccess ?? 0} <span className="text-sm font-normal text-slate-400">/ {stats?.exportedCount ?? 0}</span>
          </div>
          <div className="text-xs text-slate-400 mt-1">API langsung / siap unggah</div>
        </div>
        <div
          onClick={() => onNavigate('schedule')}
          className="bg-slate-900/80 border border-slate-800 hover:border-emerald-500/40 rounded-2xl p-4 cursor-pointer transition"
        >
          <div className="flex items-center justify-between text-slate-400 text-xs mb-2">
            <span>Jadwal Prime Time</span>
            <Clock className="w-4 h-4 text-violet-400" />
          </div>
          <div className="text-sm font-bold text-white">
            {data?.schedule.enabled ? '🟢 Autopilot Aktif' : '⚪ Mode Manual'}
          </div>
          <div className="text-[11px] text-slate-400 mt-1.5 font-mono">
            YT {data?.schedule.youtubeTime} • TT {data?.schedule.tiktokTime}
          </div>
        </div>
      </div>

      {/* Platform Connection Strip */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {[
          {
            id: 'youtube',
            name: 'YouTube Shorts',
            connected: data?.connections.youtube,
            sub: data?.connections.youtubeChannelTitle || `Slot ${data?.schedule.youtubeTime} WIB`,
            color: 'red',
          },
          {
            id: 'tiktok',
            name: 'TikTok Video',
            connected: data?.connections.tiktok,
            sub: data?.connections.tiktokUsername || `Mode: ${data?.connections.tiktokPostMode || 'INBOX_DRAFT'}`,
            color: 'cyan',
          },
        ].map((p) => (
          <button
            key={p.id}
            onClick={() => onNavigate('settings')}
            className="flex items-center justify-between bg-slate-900/70 hover:bg-slate-900 border border-slate-800 rounded-xl px-4 py-3 text-left transition cursor-pointer"
          >
            <div>
              <div className="text-sm font-semibold text-white">{p.name}</div>
              <div className="text-xs text-slate-400">{p.sub}</div>
            </div>
            <span
              className={`px-2.5 py-1 rounded-full text-[11px] font-semibold ${
                p.connected
                  ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                  : 'bg-amber-500/10 text-amber-300 border border-amber-500/30'
              }`}
            >
              {p.connected ? 'Terhubung' : 'Folder Ekspor'}
            </span>
          </button>
        ))}
      </div>

      {/* Recent Projects */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-white">Video Terbaru</h2>
          <button
            onClick={() => onNavigate('studio')}
            className="text-xs text-emerald-400 hover:text-emerald-300 font-medium cursor-pointer"
          >
            + Buat di Studio Video
          </button>
        </div>

        {!data || data.recentProjects.length === 0 ? (
          <div className="bg-slate-900/60 border border-dashed border-slate-700 rounded-2xl p-10 text-center space-y-3">
            <Film className="w-10 h-10 text-slate-600 mx-auto" />
            <div className="text-sm text-slate-300 font-medium">Belum ada video yang dibuat</div>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Klik tombol <strong>Buat & Render 1 Video</strong> di atas untuk langsung menghasilkan video kartun 9:16 lengkap dengan narasi suara Indonesia dan subtitle otomatis!
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {data.recentProjects.map((proj) => {
              const niche = NICHE_LABELS[proj.niche];
              return (
                <div
                  key={proj.id}
                  className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden flex flex-col hover:border-slate-700 transition"
                >
                  <div className="relative aspect-[9/11] bg-slate-950 flex items-center justify-center overflow-hidden">
                    {proj.thumbnailPath ? (
                      <img
                        src={proj.thumbnailPath}
                        alt={proj.title}
                        className="w-full h-full object-cover object-top"
                      />
                    ) : (
                      <div className="text-4xl">{niche.emoji}</div>
                    )}
                    <div className="absolute top-2 left-2 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-950/80 text-white backdrop-blur">
                      {niche.emoji} {Math.round(proj.totalDurationSec)}d
                    </div>
                    <div
                      className={`absolute top-2 right-2 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                        proj.status === 'published'
                          ? 'bg-emerald-500 text-slate-950'
                          : proj.status === 'ready'
                          ? 'bg-sky-500 text-slate-950'
                          : proj.status === 'rendering'
                          ? 'bg-amber-500 text-slate-950'
                          : proj.status === 'failed'
                          ? 'bg-rose-500 text-white'
                          : 'bg-slate-700 text-slate-200'
                      }`}
                    >
                      {proj.status}
                    </div>
                    {proj.videoPath && (
                      <button
                        onClick={() => setPlayerProject(proj)}
                        className="absolute inset-0 bg-black/20 hover:bg-black/45 flex items-center justify-center group transition cursor-pointer"
                      >
                        <div className="w-12 h-12 rounded-full bg-emerald-500/90 group-hover:scale-110 flex items-center justify-center text-slate-950 shadow-xl transition">
                          <Play className="w-5 h-5 fill-current ml-0.5" />
                        </div>
                      </button>
                    )}
                  </div>
                  <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-semibold text-white line-clamp-2 leading-snug">
                        {proj.title}
                      </h3>
                      <div className="flex items-center gap-2 mt-1.5 text-[11px] text-slate-400">
                        <span className={proj.totalDurationSec >= 60 ? 'text-emerald-400' : 'text-amber-400'}>
                          Skor Monet: {proj.monetizationScore?.total ?? 0}/100
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => onOpenProject(proj.id)}
                        className="flex-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 transition cursor-pointer"
                      >
                        Edit Studio
                      </button>
                      {proj.videoPath && (
                        <button
                          onClick={() => handlePublish(proj)}
                          disabled={publishingId === proj.id}
                          title="Upload / Simpan Paket YT & TikTok"
                          className="px-2.5 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/30 text-emerald-300 text-xs transition cursor-pointer"
                        >
                          {publishingId === proj.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <FolderDown className="w-3.5 h-3.5" />
                          )}
                        </button>
                      )}
                      <button
                        onClick={() => handleDelete(proj.id)}
                        title="Hapus Project"
                        className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-500/20 text-slate-400 hover:text-rose-400 transition cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Recent Publish Logs */}
      {data && data.recentLogs.length > 0 && (
        <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-4 space-y-3">
          <h2 className="text-sm font-bold text-white flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
            Aktivitas Upload & Ekspor Terbaru
          </h2>
          <div className="divide-y divide-slate-800/70">
            {data.recentLogs.slice(0, 6).map((log) => (
              <div key={log.id} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="px-2 py-0.5 rounded bg-slate-800 font-mono uppercase text-[10px] text-slate-300 shrink-0">
                    {log.platform}
                  </span>
                  <span className="text-slate-200 truncate">{log.message}</span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {log.remoteUrl && (
                    <a
                      href={log.remoteUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-emerald-400 hover:underline flex items-center gap-1"
                    >
                      Lihat <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                      log.status === 'success'
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : log.status === 'exported'
                        ? 'bg-sky-500/20 text-sky-300'
                        : 'bg-rose-500/20 text-rose-300'
                    }`}
                  >
                    {log.status}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Video Player Modal */}
      {playerProject && playerProject.videoPath && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setPlayerProject(null)}
        >
          <div
            className="bg-slate-900 border border-slate-700 rounded-2xl p-4 max-w-sm w-full space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-sm font-bold text-white line-clamp-2">{playerProject.title}</h3>
              <button
                onClick={() => setPlayerProject(null)}
                className="p-1 rounded-lg hover:bg-slate-800 text-slate-400 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <video
              src={playerProject.videoPath}
              controls
              autoPlay
              className="w-full aspect-[9/16] rounded-xl bg-black"
            />
          </div>
        </div>
      )}
    </div>
  );
}
