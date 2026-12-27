import { useEffect, useState } from 'react';
import { Copy, Database, ExternalLink, KeyRound, Save, Sparkles } from 'lucide-react';
import { api, type DatabaseBackupInfo, type SettingsResponse } from '../api';

export function SettingsView({ onSaved }: { onSaved: () => void }) {
  const [s, setS] = useState<SettingsResponse | null>(null);
  const [msg, setMsg] = useState('');
  const [saving, setSaving] = useState(false);
  const [backups, setBackups] = useState<DatabaseBackupInfo[]>([]);
  const [backupBusy, setBackupBusy] = useState(false);

  useEffect(() => {
    api.getSettings().then((r) => setS(r.settings));
    api.getBackups().then((r) => setBackups(r.backups)).catch(() => setBackups([]));
  }, []);

  if (!s) return <div className="text-sm text-slate-400">Memuat pengaturan...</div>;

  const handleCreateBackup = async () => {
    setBackupBusy(true);
    setMsg('');
    try {
      const result = await api.createBackup();
      setBackups((current) => [result.backup, ...current.filter((item) => item.fileName !== result.backup.fileName)]);
      setMsg(`✅ Backup database berhasil dibuat: ${result.backup.fileName}`);
    } catch (err) {
      setMsg(`Backup gagal: ${(err as Error).message}`);
    } finally {
      setBackupBusy(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    setMsg('');
    try {
      const res = await api.updateSettings(s);
      setS(res.settings);
      setMsg('✅ Pengaturan berhasil disimpan.');
      onSaved();
    } catch (err) {
      setMsg(`Gagal: ${(err as Error).message}`);
    } finally {
      setSaving(false);
    }
  };

  const handleConnectYt = async () => {
    await api.updateSettings(s);
    try {
      const { url } = await api.getYoutubeAuthUrl();
      window.open(url, '_blank', 'width=600,height=700');
    } catch (err) {
      setMsg(`YouTube: ${(err as Error).message}`);
    }
  };

  const handleConnectTikTok = async () => {
    await api.updateSettings(s);
    try {
      const { url } = await api.getTikTokAuthUrl();
      window.open(url, '_blank', 'width=600,height=700');
    } catch (err) {
      setMsg(`TikTok: ${(err as Error).message}`);
    }
  };

  const handleCopyGithubSecrets = async () => {
    const lines = [
      `CHANNEL_HANDLE=${s.channelHandle}`,
      `TEXT_PROVIDER=${s.textProvider}`,
      `BG_PROVIDER=${s.bgProvider}`,
      `TTS_PROVIDER=${s.ttsProvider}`,
      `TTS_VOICE=${s.ttsVoice}`,
      `TTS_RATE=${s.ttsRate}`,
      s.youtubeClientId ? `YOUTUBE_CLIENT_ID=${s.youtubeClientId}` : '',
      s.tiktokClientKey ? `TIKTOK_CLIENT_KEY=${s.tiktokClientKey}` : '',
      `TIKTOK_POST_MODE=${s.tiktokPostMode}`,
    ].filter(Boolean);
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setMsg('✅ Template non-rahasia disalin. Secret/token tidak diekspor dari aplikasi demi keamanan. Masukkan secret secara manual di GitHub Actions Secrets.');
    } catch {
      setMsg('Gagal menyalin otomatis. Pastikan izin clipboard browser aktif.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-white">Koneksi Akun & Pengaturan AI Hybrid</h1>
          <p className="text-xs text-slate-400">
            Bisa berjalan 100% gratis lokal (Edge TTS + 2.5D Lokal) atau upgrade otomatis jika API Key diisi.
          </p>
        </div>
        <button
          onClick={handleSave}
          disabled={saving}
          className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
        >
          <Save className="w-3.5 h-3.5" /> {saving ? 'Menyimpan...' : 'Simpan Semua'}
        </button>
      </div>

      {msg && (
        <div className="px-4 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-xs text-emerald-300">
          {msg}
        </div>
      )}

      {/* Channel & AI Engine */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
          <div className="text-sm font-bold text-white flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-emerald-400" />
            Mesin AI & Suara (Hybrid)
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <label className="space-y-1">
              <span className="text-slate-400">Watermark Channel</span>
              <input
                value={s.channelHandle}
                onChange={(e) => setS({ ...s, channelHandle: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-400">Mesin Ide & Naskah</span>
              <select
                value={s.textProvider}
                onChange={(e) => setS({ ...s, textProvider: e.target.value as any })}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
              >
                <option value="local">Lokal Gratis (25 Topik Siap Pakai)</option>
                <option value="gemini">Gemini 3.5 Flash-Lite API (Auto-Fallback)</option>
                <option value="openai">OpenAI GPT-4o-mini API</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-slate-400">Latar Belakang Visual</span>
              <select
                value={s.bgProvider}
                onChange={(e) => setS({ ...s, bgProvider: e.target.value as any })}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
              >
                <option value="procedural">2.5D Lokal (Cepat & Gratis)</option>
                <option value="pollinations">AI 3D Pollinations (Gratis)</option>
                <option value="gemini">Gemini Imagen 3 API</option>
                <option value="openai">OpenAI Images API</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-slate-400">Mesin Suara (TTS)</span>
              <select
                value={s.ttsProvider}
                onChange={(e) => setS({ ...s, ttsProvider: e.target.value as any })}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
              >
                <option value="edge">Edge Neural TTS (Gratis!)</option>
                <option value="windows">Windows Offline SAPI</option>
                <option value="openai">OpenAI TTS</option>
                <option value="elevenlabs">ElevenLabs TTS</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-slate-400">Karakter Suara Edge</span>
              <select
                value={s.ttsVoice}
                onChange={(e) => setS({ ...s, ttsVoice: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
              >
                <option value="id-ID-ArdiNeural">Ardi (Pria - Storytelling)</option>
                <option value="id-ID-GadisNeural">Gadis (Wanita - Ramah)</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-slate-400">Kecepatan Suara</span>
              <input
                value={s.ttsRate}
                onChange={(e) => setS({ ...s, ttsRate: e.target.value })}
                placeholder="+12%"
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono"
              />
            </label>
          </div>
          <div className="pt-2 space-y-2 text-xs">
            <input
              type="password"
              value={s.geminiApiKey}
              onChange={(e) => setS({ ...s, geminiApiKey: e.target.value })}
              placeholder={s.hasGeminiApiKey ? "Gemini API Key tersimpan (kosongkan untuk mempertahankan)" : "Gemini API Key (opsional)"}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
            />
            <input
              type="password"
              value={s.openaiApiKey}
              onChange={(e) => setS({ ...s, openaiApiKey: e.target.value })}
              placeholder={s.hasOpenaiApiKey ? "OpenAI API Key tersimpan (kosongkan untuk mempertahankan)" : "OpenAI API Key (opsional)"}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
            />
            <input
              type="password"
              value={s.elevenlabsApiKey}
              onChange={(e) => setS({ ...s, elevenlabsApiKey: e.target.value })}
              placeholder={s.hasElevenlabsApiKey ? "ElevenLabs API Key tersimpan (kosongkan untuk mempertahankan)" : "ElevenLabs API Key (opsional)"}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
            />
          </div>
          <div className="flex items-center gap-4 pt-1 text-xs text-slate-300">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={s.enableBgm}
                onChange={(e) => setS({ ...s, enableBgm: e.target.checked })}
                className="accent-emerald-500"
              />
              Musik Latar Bebas Hak Cipta
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={s.enableSfx}
                onChange={(e) => setS({ ...s, enableSfx: e.target.checked })}
                className="accent-emerald-500"
              />
              Efek Suara (SFX)
            </label>
          </div>
        </div>

        {/* Platform API Setup Cards */}
        <div className="space-y-4">
          {/* YouTube */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-2.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-bold text-red-400 flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5" /> YouTube Data API v3 (OAuth2)
              </span>
              <span className={s.youtubeConnected ? 'text-emerald-400 font-semibold' : 'text-amber-300'}>
                {s.youtubeConnected ? `✅ ${s.youtubeChannelTitle}` : 'Belum terhubung'}
              </span>
            </div>
            <input
              value={s.youtubeClientId}
              onChange={(e) => setS({ ...s, youtubeClientId: e.target.value })}
              placeholder="Google OAuth Client ID"
              className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
            />
            <input
              type="password"
              value={s.youtubeClientSecret}
              onChange={(e) => setS({ ...s, youtubeClientSecret: e.target.value })}
              placeholder={s.hasYoutubeClientSecret ? "Client Secret tersimpan (kosongkan untuk mempertahankan)" : "Google OAuth Client Secret"}
              className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
            />
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] text-slate-500 truncate">Redirect: {s.youtubeRedirectUri}</span>
              <button
                onClick={handleConnectYt}
                className="px-3 py-1.5 rounded-lg bg-red-500/20 hover:bg-red-500/30 border border-red-500/30 text-red-300 font-semibold shrink-0 flex items-center gap-1 cursor-pointer"
              >
                Hubungkan <ExternalLink className="w-3 h-3" />
              </button>
            </div>
          </div>

          {/* TikTok */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-2.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-bold text-cyan-400 flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5" /> TikTok Content Posting API v2
              </span>
              <span className={s.tiktokConnected ? 'text-emerald-400 font-semibold' : 'text-amber-300'}>
                {s.tiktokConnected ? `✅ ${s.tiktokUsername}` : 'Belum terhubung'}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                value={s.tiktokClientKey}
                onChange={(e) => setS({ ...s, tiktokClientKey: e.target.value })}
                placeholder="TikTok Client Key"
                className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
              />
              <input
                type="password"
                value={s.tiktokClientSecret}
                onChange={(e) => setS({ ...s, tiktokClientSecret: e.target.value })}
                placeholder={s.hasTiktokClientSecret ? "Client Secret tersimpan (kosongkan untuk mempertahankan)" : "TikTok Client Secret"}
                className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
              />
            </div>
            <div className="flex items-center justify-between gap-2">
              <select
                value={s.tiktokPostMode}
                onChange={(e) => setS({ ...s, tiktokPostMode: e.target.value as any })}
                className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-[11px] text-slate-200"
              >
                <option value="INBOX_DRAFT">Mode: Inbox Draft (HP Notifikasi)</option>
                <option value="DIRECT_POST_PRIVATE">Mode: Direct Post Privat (Tab Gembok Profil)</option>
                <option value="DIRECT_POST">Mode: Direct Post Publik (sudah audit)</option>
              </select>
              <button
                onClick={handleConnectTikTok}
                className="px-3 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/30 text-cyan-300 font-semibold shrink-0 flex items-center gap-1 cursor-pointer"
              >
                Hubungkan <ExternalLink className="w-3 h-3" />
              </button>
            </div>
          </div>

          {/* GitHub Actions Helper */}
          <div className="bg-slate-900 border border-emerald-500/30 rounded-2xl p-4 space-y-2 text-xs">
            <div className="font-bold text-emerald-300">
              Siapkan untuk GitHub Actions (Tanpa PC Menyala)
            </div>
            <p className="text-slate-400 leading-relaxed">
              Setelah OAuth YouTube & TikTok terhubung di sini, salin daftar token & kredensial Anda untuk dimasukkan ke <strong>GitHub Secrets</strong>. Lihat panduan lengkap di <code>GITHUB_AUTOPILOT_GUIDE.md</code>.
            </p>
            <button
              onClick={handleCopyGithubSecrets}
              className="w-full py-2 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/30 text-emerald-300 font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" /> Salin Daftar GitHub Secrets
            </button>
          </div>
        </div>
      </div>

      {/* Database backup management */}
      <section className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-white flex items-center gap-2">
              <Database className="w-4 h-4 text-emerald-400" /> Backup Database
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Saat ToonFlow aktif, backup otomatis berjalan setiap hari pukul 02.15 WIB, terlepas dari status autopilot. File backup yang berusia lebih dari 30 hari dibersihkan otomatis.
            </p>
          </div>
          <button
            onClick={handleCreateBackup}
            disabled={backupBusy}
            className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 text-xs font-bold cursor-pointer"
          >
            {backupBusy ? 'Membuat backup...' : 'Backup Sekarang'}
          </button>
        </div>
        <div className="rounded-xl border border-slate-800 overflow-hidden">
          <div className="px-3 py-2 bg-slate-950 text-[11px] font-semibold text-slate-400">Backup tersimpan di data/backups/</div>
          {backups.length === 0 ? (
            <p className="px-3 py-4 text-xs text-slate-500">Belum ada backup. Backup pertama akan dibuat otomatis pukul 02.15 WIB atau tekan tombol di atas.</p>
          ) : (
            <div className="divide-y divide-slate-800">
              {backups.slice(0, 5).map((backup) => (
                <div key={backup.fileName} className="px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <p className="text-slate-200 truncate">{backup.fileName}</p>
                    <p className="text-[10px] text-slate-500">{new Date(backup.createdAt).toLocaleString('id-ID')}</p>
                  </div>
                  <span className="text-slate-400 shrink-0">{(backup.sizeBytes / 1024 / 1024).toFixed(2)} MB</span>
                </div>
              ))}
            </div>
          )}
        </div>
        <p className="text-[11px] text-amber-300/80">
          Backup berisi pengaturan dan kredensial platform. Jangan unggah ke repositori publik. Untuk restore, hentikan ToonFlow lalu ikuti docs/BACKUP-RESTORE.md.
        </p>
      </section>
    </div>
  );
}
