import { useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, RotateCcw, Shield } from 'lucide-react';
import { renderFrame } from '@shared/renderer';
import type { SubtitleChunk, VideoProject } from '@shared/types';

interface Props {
  project: VideoProject;
  activeSceneIndex: number;
  onSceneSelect?: (idx: number) => void;
  watermarkHandle?: string;
}

function buildPreviewSubtitles(project: VideoProject): SubtitleChunk[] {
  const subs: SubtitleChunk[] = [];
  let cursor = 0;
  for (const s of project.scenes) {
    if (s.subtitles && s.subtitles.length > 0) {
      subs.push(...s.subtitles);
      cursor += s.durationSec;
      continue;
    }
    const words = s.narration.trim().split(/\s+/).filter(Boolean);
    const groups: string[][] = [];
    for (let i = 0; i < words.length; i += 2) {
      groups.push(words.slice(i, i + 2));
    }
    const chunkDur = groups.length > 0 ? s.durationSec / groups.length : s.durationSec;
    groups.forEach((g, idx) => {
      subs.push({
        text: g.join(' '),
        startSec: cursor + idx * chunkDur,
        endSec: cursor + (idx + 1) * chunkDur,
      });
    });
    cursor += s.durationSec;
  }
  return subs;
}

export function CanvasPreview({
  project,
  activeSceneIndex,
  onSceneSelect,
  watermarkHandle = '@ToonFlowID',
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [showSafeZones, setShowSafeZones] = useState(true);
  const [currentTime, setCurrentTime] = useState(0);

  const sceneStarts = useMemo(() => {
    const arr: number[] = [];
    let acc = 0;
    for (const s of project.scenes) {
      arr.push(acc);
      acc += s.durationSec || 5;
    }
    return arr;
  }, [project.scenes]);

  const totalDur = useMemo(
    () => project.scenes.reduce((acc, s) => acc + (s.durationSec || 5), 0),
    [project.scenes]
  );

  const allSubs = useMemo(() => buildPreviewSubtitles(project), [project]);

  // Jump timeline when user selects a different scene card while paused
  useEffect(() => {
    if (!playing && sceneStarts[activeSceneIndex] !== undefined) {
      setCurrentTime(sceneStarts[activeSceneIndex] + 0.55);
    }
  }, [activeSceneIndex, project.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Animation loop when playing
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      setCurrentTime((prev) => {
        const next = prev + dt;
        if (next >= totalDur) {
          setPlaying(false);
          return 0;
        }
        return next;
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, totalDur]);

  // Render current frame onto 360x640 preview canvas (exact 9:16 match to 1080x1920)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || project.scenes.length === 0) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let sIdx = 0;
    for (let i = 0; i < project.scenes.length; i++) {
      const end = sceneStarts[i] + (project.scenes[i].durationSec || 5);
      if (currentTime < end || i === project.scenes.length - 1) {
        sIdx = i;
        break;
      }
    }
    const scene = project.scenes[sIdx];
    const localTime = Math.max(0, currentTime - sceneStarts[sIdx]);
    const activeSub =
      allSubs.find((sub) => currentTime >= sub.startSec && currentTime <= sub.endSec) || null;
    const voiceEnergy = playing
      ? activeSub
        ? 0.55 + 0.4 * Math.abs(Math.sin(currentTime * 11.5))
        : 0.08
      : 0.65;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    renderFrame({
      ctx,
      width: canvas.width,
      height: canvas.height,
      scene,
      localTimeSec: localTime,
      totalSceneDur: scene.durationSec || 5,
      globalTimeSec: currentTime,
      totalScenes: project.scenes.length,
      totalDurationSec: totalDur,
      activeSubtitle: activeSub,
      hookBannerText: project.hookText,
      watermarkHandle,
      voiceEnergy,
      showSafeZones,
    });

    if (playing && onSceneSelect && sIdx !== activeSceneIndex) {
      onSceneSelect(sIdx);
    }
  }, [
    currentTime,
    project,
    sceneStarts,
    allSubs,
    showSafeZones,
    watermarkHandle,
    playing,
    activeSceneIndex,
    onSceneSelect,
  ]);

  return (
    <div className="flex flex-col items-center gap-3">
      <div className="relative rounded-2xl overflow-hidden border border-slate-700/80 shadow-2xl shadow-black/60 bg-slate-900">
        <canvas ref={canvasRef} width={360} height={640} className="block w-[290px] sm:w-[320px] aspect-[9/16]" />
        <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
          <button
            onClick={() => setShowSafeZones((v) => !v)}
            title="Tampilkan / Sembunyikan Safe Zone TikTok & Shorts"
            className={`px-2 py-1 rounded-lg text-[11px] font-medium flex items-center gap-1 backdrop-blur-md transition ${
              showSafeZones
                ? 'bg-rose-500/85 text-white'
                : 'bg-slate-900/75 text-slate-300 hover:bg-slate-800'
            }`}
          >
            <Shield className="w-3 h-3" /> Safe Zone
          </button>
        </div>
      </div>

      {/* Controls */}
      <div className="w-full max-w-[320px] bg-slate-900/90 border border-slate-800 rounded-xl p-2.5 space-y-2">
        <input
          type="range"
          min={0}
          max={Math.max(1, totalDur)}
          step={0.1}
          value={currentTime}
          onChange={(e) => {
            setPlaying(false);
            setCurrentTime(parseFloat(e.target.value));
          }}
          className="w-full accent-emerald-500 cursor-pointer"
        />
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setPlaying((p) => !p)}
              className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs flex items-center gap-1.5 transition"
            >
              {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              {playing ? 'Jeda' : 'Putar'}
            </button>
            <button
              onClick={() => {
                setPlaying(false);
                setCurrentTime(0);
              }}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 transition"
              title="Ulang dari awal"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
          <span className="text-xs font-mono text-slate-300">
            {currentTime.toFixed(1)}s / {totalDur.toFixed(1)}s
          </span>
        </div>
      </div>
    </div>
  );
}
