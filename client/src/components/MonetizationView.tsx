import { useEffect, useState } from 'react';
import { Calculator, DollarSign, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { NICHE_LABELS, type AffiliateItem, type NicheId, type VideoProject } from '@shared/types';
import { api } from '../api';

export function MonetizationView() {
  const [affiliates, setAffiliates] = useState<AffiliateItem[]>([]);
  const [projects, setProjects] = useState<VideoProject[]>([]);
  const [viewsPerDay, setViewsPerDay] = useState(50000);
  const [avgCommRp, setAvgCommRp] = useState(8500);
  const [form, setForm] = useState({
    name: '',
    niche: 'pertanian' as NicheId,
    url: '',
    ctaTemplate: 'Rekomendasi produk cek link di sini:',
    estimatedCommissionRp: 8500,
    active: true,
  });

  const load = () => {
    api.getAffiliates().then((r) => setAffiliates(r.affiliates));
    api.getProjects().then((r) => setProjects(r.projects));
  };

  useEffect(load, []);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name || !form.url) return;
    await api.createAffiliate(form);
    setForm({ ...form, name: '', url: '' });
    load();
  };

  const monthlyViews = viewsPerDay * 30;
  // Conservative Indonesian short-form blended estimates
  const estYtShortsRp = (monthlyViews / 1000) * 650; // ~Rp 650 RPM avg ID Shorts
  const estTikTokRp = (monthlyViews / 1000) * 3200; // >60s Creator Rewards qualified blend
  const estFbReelsRp = (monthlyViews / 1000) * 900;
  const estAffiliateOrders = Math.round(monthlyViews * 0.0004); // 0.04% conversion
  const estAffiliateRp = estAffiliateOrders * avgCommRp;
  const totalEstRp = estYtShortsRp + estTikTokRp + estFbReelsRp + estAffiliateRp;

  const fmt = (n: number) => 'Rp ' + Math.round(n).toLocaleString('id-ID');

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-white">Monetisasi & Link Affiliate</h1>
        <p className="text-xs text-slate-400">
          Pastikan setiap video lolos syarat Creator Rewards (&gt;60 detik, audio original) sekaligus menyisipkan link produk affiliate otomatis.
        </p>
      </div>

      {/* Revenue Estimator */}
      <div className="bg-gradient-to-br from-amber-950/40 via-slate-900 to-emerald-950/40 border border-amber-500/25 rounded-2xl p-5 space-y-4">
        <div className="flex items-center gap-2 text-sm font-bold text-amber-300">
          <Calculator className="w-4 h-4" />
          Simulasi Potensi Penghasilan Bulanan (3 Platform + Affiliate)
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-3">
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-300">Rata-rata Total Views / Hari (gabungan 3 platform)</span>
                <span className="font-mono text-white font-bold">{viewsPerDay.toLocaleString('id-ID')}</span>
              </div>
              <input
                type="range"
                min={5000}
                max={500000}
                step={5000}
                value={viewsPerDay}
                onChange={(e) => setViewsPerDay(Number(e.target.value))}
                className="w-full accent-amber-400"
              />
            </div>
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-300">Rata-rata Komisi Affiliate / Order</span>
                <span className="font-mono text-white font-bold">{fmt(avgCommRp)}</span>
              </div>
              <input
                type="range"
                min={2000}
                max={50000}
                step={500}
                value={avgCommRp}
                onChange={(e) => setAvgCommRp(Number(e.target.value))}
                className="w-full accent-emerald-400"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <div className="bg-slate-950/70 rounded-xl p-3 border border-slate-800">
              <div className="text-slate-400">TikTok Rewards (&gt;60d)</div>
              <div className="text-sm font-bold text-cyan-300 mt-1">{fmt(estTikTokRp)}</div>
            </div>
            <div className="bg-slate-950/70 rounded-xl p-3 border border-slate-800">
              <div className="text-slate-400">YouTube Shorts + FB</div>
              <div className="text-sm font-bold text-red-300 mt-1">{fmt(estYtShortsRp + estFbReelsRp)}</div>
            </div>
            <div className="bg-slate-950/70 rounded-xl p-3 border border-slate-800">
              <div className="text-slate-400">Affiliate (~{estAffiliateOrders} order)</div>
              <div className="text-sm font-bold text-amber-300 mt-1">{fmt(estAffiliateRp)}</div>
            </div>
            <div className="bg-emerald-500/15 rounded-xl p-3 border border-emerald-500/35">
              <div className="text-emerald-200 font-semibold">Total Estimasi / Bln</div>
              <div className="text-base font-extrabold text-emerald-400 mt-0.5">{fmt(totalEstRp)}</div>
            </div>
          </div>
        </div>
        <p className="text-[11px] text-slate-400">
          * Angka di atas adalah ilustrasi edukatif berdasarkan asumsi RPM pasar Indonesia. Penghasilan aktual bergantung pada retensi penonton, kelayakan program monetisasi tiap platform, dan rasio klik link affiliate.
        </p>
      </div>

      {/* Affiliate Link Manager */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <form
          onSubmit={handleAdd}
          className="lg:col-span-5 bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3 h-fit"
        >
          <div className="text-sm font-bold text-white flex items-center gap-2">
            <Plus className="w-4 h-4 text-emerald-400" />
            Tambah Produk Affiliate
          </div>
          <input
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="Nama produk (mis: Bibit Nila & Probiotik)"
            className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
          />
          <select
            value={form.niche}
            onChange={(e) => setForm({ ...form, niche: e.target.value as NicheId })}
            className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-200"
          >
            {Object.entries(NICHE_LABELS).map(([k, v]) => (
              <option key={k} value={k}>{v.emoji} {v.label}</option>
            ))}
          </select>
          <input
            value={form.url}
            onChange={(e) => setForm({ ...form, url: e.target.value })}
            placeholder="https://s.shopee.co.id/..."
            className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
          />
          <input
            value={form.ctaTemplate}
            onChange={(e) => setForm({ ...form, ctaTemplate: e.target.value })}
            placeholder="Kalimat ajakan klik link..."
            className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
          />
          <input
            type="number"
            value={form.estimatedCommissionRp}
            onChange={(e) => setForm({ ...form, estimatedCommissionRp: Number(e.target.value) })}
            placeholder="Estimasi komisi (Rp)"
            className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
          />
          <button
            type="submit"
            className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold cursor-pointer"
          >
            Simpan Link Affiliate
          </button>
        </form>

        <div className="lg:col-span-7 bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
          <div className="text-sm font-bold text-white flex items-center gap-2">
            <DollarSign className="w-4 h-4 text-amber-400" />
            Daftar Produk Affiliate Aktif
          </div>
          <div className="space-y-2.5">
            {affiliates.map((a) => (
              <div
                key={a.id}
                className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 flex items-start justify-between gap-3"
              >
                <div className="min-w-0 space-y-1">
                  <div className="text-xs font-bold text-white flex items-center gap-2">
                    <span>{NICHE_LABELS[a.niche]?.emoji}</span>
                    <span className="truncate">{a.name}</span>
                  </div>
                  <div className="text-[11px] text-sky-400 truncate">{a.url}</div>
                  <div className="text-[10px] text-slate-400">
                    {a.ctaTemplate} • Komisi ~{fmt(a.estimatedCommissionRp)}
                  </div>
                </div>
                <button
                  onClick={async () => {
                    await api.deleteAffiliate(a.id);
                    load();
                  }}
                  className="p-1.5 rounded-lg hover:bg-rose-500/20 text-slate-500 hover:text-rose-400 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Monetization Scorecard */}
      {projects.length > 0 && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
          <div className="text-sm font-bold text-white flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            Skor Kesiapan Monetisasi Video
          </div>
          <div className="divide-y divide-slate-800/70">
            {projects.slice(0, 8).map((p) => (
              <div key={p.id} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div className="text-white font-medium truncate max-w-md">{p.title}</div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className={p.totalDurationSec >= 60 ? 'text-emerald-400' : 'text-amber-400'}>
                    {Math.round(p.totalDurationSec)}d
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 font-bold">
                    {p.monetizationScore?.total ?? 0}/100
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
