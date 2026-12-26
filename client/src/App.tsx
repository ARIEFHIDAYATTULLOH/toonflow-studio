import { useCallback, useEffect, useState } from 'react';
import {
  CalendarClock,
  Clapperboard,
  DollarSign,
  LayoutDashboard,
  Settings,
  Sparkles,
} from 'lucide-react';
import { api, type DashboardData } from './api';
import { DashboardView } from './components/DashboardView';
import { StudioView } from './components/StudioView';
import { ScheduleView } from './components/ScheduleView';
import { MonetizationView } from './components/MonetizationView';
import { SettingsView } from './components/SettingsView';

const NAV = [
  { id: 'dashboard', label: 'Dashboard & Autopilot', icon: LayoutDashboard },
  { id: 'studio', label: 'Studio Video & Preview', icon: Clapperboard },
  { id: 'schedule', label: 'Jadwal & Auto-Upload', icon: CalendarClock },
  { id: 'monetization', label: 'Monetisasi & Affiliate', icon: DollarSign },
  { id: 'settings', label: 'Koneksi & Pengaturan', icon: Settings },
];

export function App() {
  const [tab, setTab] = useState('dashboard');
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [watermark, setWatermark] = useState('@ToonFlowID');
  const [clock, setClock] = useState('');

  const refresh = useCallback(async () => {
    try {
      const [d, s] = await Promise.all([api.getDashboard(), api.getSettings()]);
      setDashboard(d);
      setWatermark(s.settings.channelHandle || '@ToonFlowID');
    } catch (err) {
      console.error('Refresh error:', err);
    }
  }, []);

  useEffect(() => {
    refresh();
    const poll = setInterval(refresh, 8000);
    return () => clearInterval(poll);
  }, [refresh]);

  useEffect(() => {
    const updateClock = () => {
      setClock(
        new Intl.DateTimeFormat('id-ID', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          timeZone: 'Asia/Jakarta',
        }).format(new Date()) + ' WIB'
      );
    };
    updateClock();
    const t = setInterval(updateClock, 1000);
    return () => clearInterval(t);
  }, []);

  const openProjectInStudio = (id: string) => {
    setActiveProjectId(id);
    setTab('studio');
  };

  return (
    <div className="min-h-screen flex bg-slate-950 text-slate-100">
      {/* Sidebar */}
      <aside className="w-64 shrink-0 border-r border-slate-800/80 bg-slate-950/95 hidden md:flex flex-col justify-between p-4 sticky top-0 h-screen">
        <div className="space-y-6">
          <div className="flex items-center gap-2.5 px-2">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-400 to-cyan-500 flex items-center justify-center text-slate-950 shadow-lg shadow-emerald-500/20">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <div className="font-extrabold text-white tracking-tight leading-none">ToonFlow Studio</div>
              <div className="text-[10px] text-emerald-400 font-medium mt-0.5">Auto Cartoon & Scheduler</div>
            </div>
          </div>

          <nav className="space-y-1">
            {NAV.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setTab(item.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
                    active
                      ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                      : 'text-slate-400 hover:text-white hover:bg-slate-900 border border-transparent'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-3 space-y-1.5">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-slate-400">Autopilot</span>
            <span className={dashboard?.schedule.enabled ? 'text-emerald-400 font-bold' : 'text-slate-400'}>
              {dashboard?.schedule.enabled ? '● Aktif' : '○ Manual'}
            </span>
          </div>
          <div className="text-xs font-mono text-white">{clock}</div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Mobile top nav */}
        <header className="md:hidden flex items-center justify-between px-4 py-3 border-b border-slate-800 bg-slate-950 sticky top-0 z-20">
          <span className="font-extrabold text-sm text-emerald-400">ToonFlow Studio</span>
          <div className="flex gap-1 overflow-x-auto">
            {NAV.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  onClick={() => setTab(item.id)}
                  className={`p-2 rounded-lg ${
                    tab === item.id ? 'bg-emerald-500/20 text-emerald-300' : 'text-slate-400'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </button>
              );
            })}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {tab === 'dashboard' && (
            <DashboardView
              data={dashboard}
              onRefresh={refresh}
              onOpenProject={openProjectInStudio}
              onNavigate={setTab}
            />
          )}
          {tab === 'studio' && (
            <StudioView
              activeProjectId={activeProjectId}
              watermarkHandle={watermark}
              onProjectSaved={refresh}
            />
          )}
          {tab === 'schedule' && <ScheduleView onSaved={refresh} />}
          {tab === 'monetization' && <MonetizationView />}
          {tab === 'settings' && <SettingsView onSaved={refresh} />}
        </main>
      </div>
    </div>
  );
}

export default App;
