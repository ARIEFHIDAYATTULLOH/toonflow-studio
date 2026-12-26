import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Film,
  FolderDown,
  Lightbulb,
  Loader2,
  Save,
  Sparkles,
  Upload,
} from 'lucide-react';
import {
  BACKGROUND_LABELS,
  NICHE_LABELS,
  type AffiliateItem,
  type BackgroundId,
  type CameraMotion,
  type Expression,
  type HatStyle,
  type NicheId,
  type OutfitStyle,
  type Pose,
  type PropId,
  type RenderProgress,
  type TimeOfDay,
  type TopicIdea,
  type VideoProject,
} from '@shared/types';
import { api } from '../api';
import { CanvasPreview } from './CanvasPreview';

interface Props {
  activeProjectId: string | null;
  watermarkHandle: string;
  onProjectSaved: () => void;
}

const PROPS_OPTIONS: Array<{ id: PropId; label: string }> = [
  { id: 'none', label: 'Tanpa Prop' },
  { id: 'ember_ikan', label: 'Ember Ikan' },
  { id: 'bibit_padi', label: 'Bibit Padi' },
  { id: 'koin_rp', label: 'Koin Rp' },
  { id: 'tanda_tanya', label: 'Tanda Tanya (?)' },
  { id: 'centang_hijau', label: 'Centang Hijau' },
  { id: 'silang_merah', label: 'Silang Merah' },
  { id: 'vitamin', label: 'Kapsul Vitamin' },
  { id: 'grafik_naik', label: 'Grafik Naik' },
  { id: 'lampu_ide', label: 'Lampu Ide' },
  { id: 'papan_info', label: 'Papan Info' },
];

export function StudioView({ activeProjectId, watermarkHandle, onProjectSaved }: Props) {
  const [niche, setNiche] = useState<NicheId>('pertanian');
  const [ideas, setIdeas] = useState<TopicIdea[]>([]);
  const [customTopic, setCustomTopic] = useState('');
  const [project, setProject] = useState<VideoProject | null>(null);
  const [sceneIdx, setSceneIdx] = useState(0);
  const [affiliates, setAffiliates] = useState<AffiliateItem[]>([]);
  const [loadingIdeas, setLoadingIdeas] = useState(false);
  const [saving, setSaving] = useState(false);
  const [rendering, setRendering] = useState(false);
  const [progress, setProgress] = useState<RenderProgress | null>(null);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    api.getAffiliates().then((r) => setAffiliates(r.affiliates)).catch(() => {});
  }, []);

  useEffect(() => {
    setLoadingIdeas(true);
    api
      .getIdeas(niche)
      .then((r) => setIdeas(r.ideas))
      .finally(() => setLoadingIdeas(false));
  }, [niche]);

  useEffect(() => {
    if (activeProjectId) {
      api.getProject(activeProjectId).then((r) => {
        setProject(r.project);
        setNiche(r.project.niche);
        setSceneIdx(0);
      });
    }
  }, [activeProjectId]);

  // Poll render progress while rendering
  useEffect(() => {
    if (!rendering || !project) return;
    const id = setInterval(async () => {
      try {
        const res = await api.getProgress(project.id);
        setProgress(res.progress);
        if (res.progress.phase === 'done' || res.progress.phase === 'error') {
          setRendering(false);
          const updated = await api.getProject(project.id);
          setProject(updated.project);
          onProjectSaved();
        }
      } catch {
        // ignore poll glitch
      }
    }, 1000);
    return () => clearInterval(id);
  }, [rendering, project, onProjectSaved]);

  const handleCreateFromIdea = async (topicKey?: string) => {
    setMsg('');
    try {
      const res = await api.createProject({
        niche,
        topicKey,
        customTopic: topicKey ? undefined : customTopic || undefined,
      });
      setProject(res.project);
      setSceneIdx(0);
      setCustomTopic('');
      onProjectSaved();
      setMsg(`Project "${res.project.title}" berhasil dibuat! Silakan cek preview & klik Render HD.`);
    } catch (err) {
      setMsg(`Gagal membuat project: ${(err as Error).message}`);
    }
  };

  const handleSave = async () => {
    if (!project) return;
    setSaving(true);
    try {
      const res = await api.updateProject(project.id, project);
      setProject(res.project);
      onProjectSaved();
      setMsg('Perubahan tersimpan.');
    } catch (err) {
      setMsg(`Gagal simpan: ${(err as Error).message}`);
    } finally {
      setSaving(false);
    }
  };

  const handleRender = async () => {
    if (!project) return;
    setMsg('');
    await api.updateProject(project.id, project);
    setRendering(true);
    setProgress({
      projectId: project.id,
      phase: 'tts',
      percent: 5,
      message: 'Memulai render suara & animasi...',
      updatedAt: new Date().toISOString(),
    });
    try {
      await api.renderProject(project.id);
    } catch (err) {
      setRendering(false);
      setMsg(`Gagal render: ${(err as Error).message}`);
    }
  };

  const handlePublish = async (mode: 'all' | 'export') => {
    if (!project) return;
    setMsg('Memproses upload / ekspor...');
    try {
      const platforms = mode === 'export' ? (['export'] as const) : (['youtube', 'tiktok', 'facebook', 'export'] as const);
      const res = await api.publishProject(project.id, [...platforms]);
      setProject(res.project);
      onProjectSaved();
      setMsg(res.logs.map((l) => `${l.platform.toUpperCase()}: ${l.message}`).join(' | '));
    } catch (err) {
      setMsg(`Gagal: ${(err as Error).message}`);
    }
  };

  const activeScene = project?.scenes[sceneIdx];

  const updateActiveScene = (patch: Partial<NonNullable<typeof activeScene>>) => {
    if (!project || !activeScene) return;
    const nextScenes = project.scenes.map((s, idx) =>
      idx === sceneIdx ? { ...s, ...patch } : s
    );
    setProject({ ...project, scenes: nextScenes });
  };

  const updateChar = (cIdx: number, patch: Partial<NonNullable<typeof activeScene>['characters'][number]>) => {
    if (!activeScene) return;
    const chars = activeScene.characters.map((c, i) => (i === cIdx ? { ...c, ...patch } : c));
    updateActiveScene({ characters: chars });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-white">Studio Video & Live Preview 9:16</h1>
          <p className="text-xs text-slate-400">
            Canvas preview sama persis dengan output render HD 1080×1920 30fps.
          </p>
        </div>
        {project && (
          <div className="flex items-center gap-2">
            <button
              onClick={handleSave}
              disabled={saving}
              className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" /> {saving ? 'Menyimpan...' : 'Simpan'}
            </button>
            <button
              onClick={handleRender}
              disabled={rendering}
              className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-slate-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-lg shadow-emerald-500/20"
            >
              {rendering ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Film className="w-3.5 h-3.5" />}
              {rendering ? 'Merender...' : 'Render HD MP4'}
            </button>
          </div>
        )}
      </div>

      {msg && (
        <div className="px-4 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-xs text-emerald-300">
          {msg}
        </div>
      )}

      {progress && (rendering || progress.phase === 'done' || progress.phase === 'error') && (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3 space-y-1.5">
          <div className="flex justify-between text-xs">
            <span className={progress.phase === 'error' ? 'text-rose-400' : 'text-emerald-300'}>
              {progress.message}
            </span>
            <span className="font-mono text-slate-300">{progress.percent}%</span>
          </div>
          <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
            <div
              className={`h-full transition-all duration-300 ${
                progress.phase === 'error' ? 'bg-rose-500' : 'bg-emerald-500'
              }`}
              style={{ width: `${progress.percent}%` }}
            />
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* LEFT: Ideas & Topic Generator */}
        <div className="xl:col-span-3 bg-slate-900/80 border border-slate-800 rounded-2xl p-4 space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold text-white">
            <Lightbulb className="w-4 h-4 text-amber-400" />
            Bank Ide Viral
          </div>
          <select
            value={niche}
            onChange={(e) => setNiche(e.target.value as NicheId)}
            className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-200"
          >
            {Object.entries(NICHE_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v.emoji} {v.label}
              </option>
            ))}
          </select>

          <div className="space-y-1.5">
            <input
              value={customTopic}
              onChange={(e) => setCustomTopic(e.target.value)}
              placeholder="Atau ketik topik kustom sendiri..."
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white placeholder:text-slate-500"
            />
            <button
              onClick={() => handleCreateFromIdea()}
              className="w-full py-2 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/30 text-sky-300 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {customTopic.trim() ? 'Buat dari Topik Kustom' : 'Pilih Ide Acak Baru'}
            </button>
          </div>

          <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
            {loadingIdeas ? (
              <div className="text-xs text-slate-500 py-4 text-center">Memuat ide...</div>
            ) : (
              ideas.map((idea) => (
                <button
                  key={idea.id}
                  onClick={() => handleCreateFromIdea(idea.id)}
                  className="w-full text-left p-2.5 rounded-xl bg-slate-950/80 hover:bg-slate-800 border border-slate-800 hover:border-emerald-500/40 transition cursor-pointer space-y-1"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-xs font-semibold text-white line-clamp-2 leading-snug">
                      {idea.title}
                    </span>
                    {idea.used && (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    )}
                  </div>
                  <div className="text-[10px] text-slate-400">Est. Views: {idea.estimatedViews}</div>
                </button>
              ))
            )}
          </div>
        </div>

        {/* CENTER: Live 9:16 Preview */}
        <div className="xl:col-span-4 flex flex-col items-center gap-4">
          {project ? (
            <>
              <CanvasPreview
                project={project}
                activeSceneIndex={sceneIdx}
                onSceneSelect={setSceneIdx}
                watermarkHandle={watermarkHandle}
              />
              {project.videoPath && (
                <div className="w-full max-w-[320px] bg-slate-900 border border-slate-800 rounded-xl p-3 space-y-2">
                  <div className="text-xs font-semibold text-emerald-400 flex items-center justify-between">
                    <span>✅ MP4 HD Siap ({Math.round(project.totalDurationSec)}d)</span>
                    <a
                      href={project.videoPath}
                      download={`${project.slug}.mp4`}
                      className="text-sky-400 hover:underline text-[11px]"
                    >
                      Download
                    </a>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      onClick={() => handlePublish('all')}
                      className="py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Upload className="w-3 h-3" /> Upload 3 Platform
                    </button>
                    <button
                      onClick={() => handlePublish('export')}
                      className="py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <FolderDown className="w-3 h-3" /> Paket Ekspor
                    </button>
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="w-full aspect-[9/14] max-w-[320px] rounded-2xl border border-dashed border-slate-700 bg-slate-900/50 flex flex-col items-center justify-center p-6 text-center gap-2">
              <Film className="w-10 h-10 text-slate-600" />
              <div className="text-sm font-medium text-slate-300">Pilih Ide di Sebelah Kiri</div>
              <p className="text-xs text-slate-500">
                Preview animasi 2D-on-3D langsung aktif di sini sebelum kamu render ke MP4.
              </p>
            </div>
          )}
        </div>

        {/* RIGHT: Storyboard & Scene Editor */}
        <div className="xl:col-span-5 bg-slate-900/80 border border-slate-800 rounded-2xl p-4 space-y-4">
          {!project ? (
            <div className="text-xs text-slate-500 py-10 text-center">
              Belum ada project yang dibuka.
            </div>
          ) : (
            <>
              <div className="space-y-2.5">
                <label className="text-[11px] font-semibold text-slate-400 uppercase">Judul & Hook</label>
                <input
                  value={project.title}
                  onChange={(e) => setProject({ ...project, title: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white"
                />
                <input
                  value={project.hookText}
                  onChange={(e) => setProject({ ...project, hookText: e.target.value })}
                  placeholder="Banner Hook 3 detik pertama..."
                  className="w-full px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-amber-300 font-semibold"
                />
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={project.affiliateId || ''}
                    onChange={(e) => setProject({ ...project, affiliateId: e.target.value || undefined })}
                    className="px-2.5 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-200"
                  >
                    <option value="">Tanpa Link Affiliate</option>
                    {affiliates.map((a) => (
                      <option key={a.id} value={a.id}>
                        🛒 {a.name}
                      </option>
                    ))}
                  </select>
                  <div className="px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-300 flex items-center justify-between">
                    <span>Est. Durasi:</span>
                    <span className={project.totalDurationSec >= 60 ? 'text-emerald-400 font-bold' : 'text-amber-400 font-bold'}>
                      {Math.round(project.totalDurationSec)}d
                    </span>
                  </div>
                </div>
              </div>

              {/* Scene Tabs */}
              <div className="space-y-2">
                <div className="text-[11px] font-semibold text-slate-400 uppercase">
                  Pilih Adegan ({project.scenes.length} scene)
                </div>
                <div className="flex gap-1.5 overflow-x-auto pb-1">
                  {project.scenes.map((s, idx) => (
                    <button
                      key={s.id}
                      onClick={() => setSceneIdx(idx)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 transition cursor-pointer ${
                        idx === sceneIdx
                          ? 'bg-emerald-500 text-slate-950'
                          : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                      }`}
                    >
                      #{idx + 1}
                    </button>
                  ))}
                </div>
              </div>

              {activeScene && (
                <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5 space-y-3">
                  <div>
                    <label className="text-[11px] text-slate-400">Narasi Adegan #{sceneIdx + 1}</label>
                    <textarea
                      rows={3}
                      value={activeScene.narration}
                      onChange={(e) => updateActiveScene({ narration: e.target.value })}
                      className="w-full mt-1 px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white leading-relaxed"
                    />
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    <div>
                      <label className="text-[10px] text-slate-400">Latar</label>
                      <select
                        value={activeScene.background}
                        onChange={(e) => updateActiveScene({ background: e.target.value as BackgroundId })}
                        className="w-full mt-0.5 px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-[11px] text-slate-200"
                      >
                        {Object.entries(BACKGROUND_LABELS).map(([k, v]) => (
                          <option key={k} value={k}>{v}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="text-[10px] text-slate-400">Waktu</label>
                      <select
                        value={activeScene.timeOfDay}
                        onChange={(e) => updateActiveScene({ timeOfDay: e.target.value as TimeOfDay })}
                        className="w-full mt-0.5 px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-[11px] text-slate-200"
                      >
                        <option value="pagi">Pagi</option>
                        <option value="siang">Siang</option>
                        <option value="sore">Sore</option>
                        <option value="malam">Malam</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-[10px] text-slate-400">Kamera</label>
                      <select
                        value={activeScene.cameraMotion}
                        onChange={(e) => updateActiveScene({ cameraMotion: e.target.value as CameraMotion })}
                        className="w-full mt-0.5 px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-[11px] text-slate-200"
                      >
                        <option value="zoom_in">Zoom In</option>
                        <option value="zoom_out">Zoom Out</option>
                        <option value="pan_left">Pan Kiri</option>
                        <option value="pan_right">Pan Kanan</option>
                        <option value="static">Diam</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-[10px] text-slate-400">Prop Animasi</label>
                      <select
                        value={activeScene.prop}
                        onChange={(e) => updateActiveScene({ prop: e.target.value as PropId })}
                        className="w-full mt-0.5 px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-[11px] text-slate-200"
                      >
                        {PROPS_OPTIONS.map((p) => (
                          <option key={p.id} value={p.id}>{p.label}</option>
                        ))}
                      </select>
                    </div>
                    <div className="col-span-2">
                      <label className="text-[10px] text-slate-400">Badge Sorotan (opsional)</label>
                      <input
                        value={activeScene.highlightText || ''}
                        onChange={(e) => updateActiveScene({ highlightText: e.target.value || undefined })}
                        placeholder="Mis: PANEN 2X LIPAT!"
                        className="w-full mt-0.5 px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-[11px] text-amber-300"
                      />
                    </div>
                  </div>

                  {/* Character editors */}
                  <div className="space-y-2 pt-2 border-t border-slate-800">
                    <div className="text-[10px] font-semibold text-slate-400 uppercase">Karakter di Adegan</div>
                    {activeScene.characters.map((ch, cIdx) => (
                      <div key={ch.id} className="grid grid-cols-4 gap-1.5 items-center bg-slate-900/70 p-2 rounded-lg">
                        <div className="text-[11px] font-semibold text-white truncate">{ch.name}</div>
                        <select
                          value={ch.hat}
                          onChange={(e) => updateChar(cIdx, { hat: e.target.value as HatStyle })}
                          className="px-1.5 py-1 rounded bg-slate-950 border border-slate-700 text-[10px]"
                        >
                          <option value="caping">Caping</option>
                          <option value="peci">Peci</option>
                          <option value="bandana">Bandana</option>
                          <option value="koki">Koki</option>
                          <option value="kacamata">Kacamata</option>
                          <option value="none">Polos</option>
                        </select>
                        <select
                          value={ch.expression}
                          onChange={(e) => updateChar(cIdx, { expression: e.target.value as Expression })}
                          className="px-1.5 py-1 rounded bg-slate-950 border border-slate-700 text-[10px]"
                        >
                          <option value="normal">Normal</option>
                          <option value="senang">Senang</option>
                          <option value="kaget">Kaget</option>
                          <option value="curiga">Curiga</option>
                          <option value="bingung">Bingung</option>
                          <option value="bangga">Bangga</option>
                          <option value="marah">Marah</option>
                        </select>
                        <select
                          value={ch.pose}
                          onChange={(e) => updateChar(cIdx, { pose: e.target.value as Pose })}
                          className="px-1.5 py-1 rounded bg-slate-950 border border-slate-700 text-[10px]"
                        >
                          <option value="berdiri">Berdiri</option>
                          <option value="menunjuk">Menunjuk</option>
                          <option value="menabur">Menabur</option>
                          <option value="melompat">Melompat</option>
                          <option value="pegang_hp">Pegang HP</option>
                          <option value="menggeleng">Menggeleng</option>
                          <option value="angkat_tangan">Angkat Tangan</option>
                        </select>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
