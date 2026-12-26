import { useEffect, useState } from 'react';
import { Calendar, Clock, ExternalLink, Save, Terminal } from 'lucide-react';
import { NICHE_LABELS, type NicheId, type PlatformId, type PublishLog, type ScheduleConfig } from '@shared/types';
import { api } from '../api';

const DAYS = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

export function ScheduleView({ onSaved }: { onSaved: () => void }) {
  const [schedule, setSchedule] = useState<ScheduleConfig | null>(null);
  const [logs, setLogs] = useState<PublishLog[]>([]);
  const [msg, setMsg] = useState('');
  const [scriptInfo, setScriptInfo] = useState<{ batPath: string; ps1Path: string } | null>(null);

  useEffect(() => {
    api.getSchedule().then((r) => setSchedule(r.schedule));
    api.getPublishLogs().then((r) => setLogs(r.logs));
  }, []);

  if (!schedule) return <div className="text-sm text-slate-400">Memuat jadwal...</div>;

  const togglePlatform = (p: PlatformId) => {
    const exists = schedule.autoPublishPlatforms.includes(p);
    const next = exists
      ? schedule.autoPublishPlatforms.filter((x) => x !== p)
      : [...schedule.autoPublishPlatforms, p];
    setSchedule({ ...schedule, autoPublishPlatforms: next });
  };

  const handleSave = async () => {
    try {
      const res = await api.updateSchedule(schedule);
      setSchedule(res.schedule);
      setMsg('✅ Jadwal & Autopilot berhasil diperbarui!');
      onSaved();
    } catch (err) {
      setMsg(`Gagal: ${(err as Error).message}`);
    }
  };

  const handleGenerateAutostart = async () => {
    const res = await api.createWindowsAutostartScripts();
    setScriptInfo({ batPath: res.batPath, ps1Path: res.ps1Path });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-white">Jadwal & Auto-Upload Harian (WIB)</h1>
          <p className="text-xs text-slate-400">
            Sistem memproduksi video 30 menit lebih awal lalu mengunggah tepat di jam prime time penonton Indonesia.
          </p>
        </div>
        <button
          onClick={handleSave}
          className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
        >
          <Save className="w-3.5 h-3.5" /> Simpan Jadwal
        </button>
      </div>

      {msg && (
        <div className="px-4 py-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-xs text-emerald-300">
          {msg}
        </div>
      )}

      {/* Main Switch & Prime Time Slots */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-sm font-bold text-white">Status Autopilot Harian</div>
              <div className="text-xs text-slate-400">Zona waktu: {schedule.timezone}</div>
            </div>
            <button
              onClick={() => setSchedule({ ...schedule, enabled: !schedule.enabled })}
              className={`px-4 py-2 rounded-full text-xs font-bold transition cursor-pointer ${
                schedule.enabled
                  ? 'bg-emerald-500 text-slate-950'
                  : 'bg-slate-800 text-slate-300'
              }`}
            >
              {schedule.enabled ? '🟢 AKTIF' : '⚪ NONAKTIF'}
            </button>
          </div>

          <div className="grid grid-cols-3 gap-3 pt-2">
            <label className="space-y-1">
              <span className="text-xs text-red-400 font-semibold flex items-center gap-1">
                <Clock className="w-3 h-3" /> YouTube
              </span>
              <input
                type="time"
                value={schedule.youtubeTime}
                onChange={(e) => setSchedule({ ...schedule, youtubeTime: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white font-mono"
              />
              <span className="text-[10px] text-slate-500">Prime: 17:00 WIB</span>
            </label>
            <label className="space-y-1">
              <span className="text-xs text-cyan-400 font-semibold flex items-center gap-1">
                <Clock className="w-3 h-3" /> TikTok
              </span>
              <input
                type="time"
                value={schedule.tiktokTime}
                onChange={(e) => setSchedule({ ...schedule, tiktokTime: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white font-mono"
              />
              <span className="text-[10px] text-slate-500">Prime: 18:30 WIB</span>
            </label>
            <label className="space-y-1">
              <span className="text-xs text-blue-400 font-semibold flex items-center gap-1">
                <Clock className="w-3 h-3" /> Facebook
              </span>
              <input
                type="time"
                value={schedule.facebookTime}
                onChange={(e) => setSchedule({ ...schedule, facebookTime: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white font-mono"
              />
              <span className="text-[10px] text-slate-500">Prime: 19:30 WIB</span>
            </label>
          </div>

          <div className="pt-2 space-y-2">
            <div className="text-xs font-semibold text-slate-300">Target Platform Auto-Publish</div>
            <div className="flex flex-wrap gap-2">
              {(['youtube', 'tiktok', 'facebook', 'export'] as PlatformId[]).map((p) => {
                const active = schedule.autoPublishPlatforms.includes(p);
                return (
                  <button
                    key={p}
                    onClick={() => togglePlatform(p)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold uppercase border transition cursor-pointer ${
                      active
                        ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                        : 'bg-slate-950 border-slate-700 text-slate-500'
                    }`}
                  >
                    {p === 'export' ? 'Backup Folder' : p}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* 7-Day Niche Rotation */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold text-white">
            <Calendar className="w-4 h-4 text-emerald-400" />
            Rotasi Tema Mingguan (Multi-Niche)
          </div>
          <div className="space-y-2">
            {DAYS.map((day, idx) => (
              <div key={day} className="flex items-center justify-between gap-3">
                <span className="text-xs font-medium text-slate-300 w-20">{day}</span>
                <select
                  value={schedule.nicheRotation[idx] || 'pertanian'}
                  onChange={(e) => {
                    const next = [...schedule.nicheRotation];
                    next[idx] = e.target.value as NicheId;
                    setSchedule({ ...schedule, nicheRotation: next });
                  }}
                  className="flex-1 px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-slate-200"
                >
                  {Object.entries(NICHE_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v.emoji} {v.label}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Windows Auto-Start Helper */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-sm font-bold text-white flex items-center gap-2">
            <Terminal className="w-4 h-4 text-sky-400" />
            Jalankan Otomatis Saat Windows Menyala
          </div>
          <p className="text-xs text-slate-400">
            Buat file script startup Windows agar scheduler harian tetap berjalan otomatis setiap kali komputer dinyalakan.
          </p>
          {scriptInfo && (
            <div className="text-[11px] font-mono text-emerald-300 pt-1">
              ✅ Script dibuat: {scriptInfo.batPath}
            </div>
          )}
        </div>
        <button
          onClick={handleGenerateAutostart}
          className="px-4 py-2 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/30 text-sky-300 text-xs font-semibold shrink-0 cursor-pointer"
        >
          Buat Script Startup Windows
        </button>
      </div>

      {/* Publish Logs Table */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
        <h2 className="text-sm font-bold text-white">Riwayat Upload & Ekspor</h2>
        {logs.length === 0 ? (
          <div className="text-xs text-slate-500 py-6 text-center">Belum ada riwayat upload.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="py-2 pr-3">Platform</th>
                  <th className="py-2 pr-3">Video</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">Pesan</th>
                  <th className="py-2">Waktu</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {logs.map((l) => (
                  <tr key={l.id}>
                    <td className="py-2.5 pr-3 font-mono uppercase text-slate-300">{l.platform}</td>
                    <td className="py-2.5 pr-3 text-white max-w-[200px] truncate">{l.projectTitle}</td>
                    <td className="py-2.5 pr-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          l.status === 'success'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : l.status === 'exported'
                            ? 'bg-sky-500/20 text-sky-300'
                            : 'bg-rose-500/20 text-rose-300'
                        }`}
                      >
                        {l.status}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 text-slate-300">
                      {l.message}{' '}
                      {l.remoteUrl && (
                        <a href={l.remoteUrl} target="_blank" rel="noreferrer" className="text-emerald-400 inline-flex items-center gap-0.5 hover:underline">
                          Link <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </td>
                    <td className="py-2.5 text-slate-500 whitespace-nowrap">
                      {new Date(l.publishedAt).toLocaleString('id-ID')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
