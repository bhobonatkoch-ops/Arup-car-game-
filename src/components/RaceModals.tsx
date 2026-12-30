import { Home, Play, RotateCcw, Settings } from 'lucide-react';
import { MAP_SPEC_MAP } from '../game/maps';
import type { MapId } from '../game/types';

export function PauseModal({
  onResume,
  onRestart,
  onOpenSettings,
  onLobby,
}: {
  onResume: () => void;
  onRestart: () => void;
  onOpenSettings: () => void;
  onLobby: () => void;
}) {
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/68 p-4">
      <div className="w-full max-w-sm rounded-xl border border-white/15 bg-[#10141c] p-6 text-center">
        <h2 className="font-display text-2xl font-bold text-white uppercase tracking-wider">
          Race Paused
        </h2>
        <div className="mt-5 flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onResume}
            className="flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-amber-500 font-display text-sm font-bold tracking-wider text-[#0b0d10] uppercase hover:bg-amber-400"
          >
            <Play className="h-4 w-4 fill-current" />
            Resume
          </button>
          <button
            type="button"
            onClick={onRestart}
            className="flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-white/15 bg-[#161c26] text-sm font-semibold text-white hover:border-amber-400"
          >
            <RotateCcw className="h-4 w-4" />
            Restart Race
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            className="flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-white/15 bg-[#161c26] text-sm font-semibold text-white hover:border-amber-400"
          >
            <Settings className="h-4 w-4" />
            Settings
          </button>
          <button
            type="button"
            onClick={onLobby}
            className="flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-white/12 bg-transparent text-sm font-semibold text-slate-300 hover:text-white"
          >
            <Home className="h-4 w-4" />
            Return to Lobby
          </button>
        </div>
      </div>
    </div>
  );
}

export function FinishModal({
  mapId,
  timeSec,
  bestTimeSec,
  driftScore,
  damagePct,
  onRestart,
  onSelectMap,
  onLobby,
}: {
  mapId: MapId;
  timeSec: number;
  bestTimeSec?: number;
  driftScore: number;
  damagePct: number;
  onRestart: () => void;
  onSelectMap: () => void;
  onLobby: () => void;
}) {
  const map = MAP_SPEC_MAP[mapId];
  const isNewRecord = bestTimeSec === undefined || timeSec <= bestTimeSec;

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/72 p-4">
      <div className="w-full max-w-md rounded-xl border border-amber-400/50 bg-[#10141c] p-6 text-center">
        <div className="text-xs font-semibold tracking-widest text-amber-400 uppercase">
          {isNewRecord ? 'New Best Time' : 'Race Complete'}
        </div>
        <h2 className="mt-1 font-display text-3xl font-bold text-white">
          {map.name}
        </h2>

        <div className="mt-5 grid grid-cols-3 gap-2.5">
          <div className="rounded-lg border border-white/10 bg-[#0b0e14] p-3">
            <div className="text-[10px] text-slate-400 uppercase">Time</div>
            <div className="mt-1 font-mono-num text-lg font-bold text-white">
              {timeSec.toFixed(1)}s
            </div>
          </div>
          <div className="rounded-lg border border-white/10 bg-[#0b0e14] p-3">
            <div className="text-[10px] text-slate-400 uppercase">Drift</div>
            <div className="mt-1 font-mono-num text-lg font-bold text-amber-400">
              {driftScore}
            </div>
          </div>
          <div className="rounded-lg border border-white/10 bg-[#0b0e14] p-3">
            <div className="text-[10px] text-slate-400 uppercase">Damage</div>
            <div className="mt-1 font-mono-num text-lg font-bold text-slate-200">
              {damagePct}%
            </div>
          </div>
        </div>

        <div className="mt-5 flex flex-col gap-2">
          <button
            type="button"
            data-start="true"
            onClick={onRestart}
            className="flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-amber-500 font-display text-sm font-bold tracking-wider text-[#0b0d10] uppercase hover:bg-amber-400"
          >
            <RotateCcw className="h-4 w-4" />
            Race Again
          </button>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onSelectMap}
              className="min-h-[42px] rounded-lg border border-white/15 bg-[#161c26] text-xs font-semibold text-white hover:border-amber-400"
            >
              Change Map
            </button>
            <button
              type="button"
              onClick={onLobby}
              className="min-h-[42px] rounded-lg border border-white/15 bg-[#161c26] text-xs font-semibold text-white hover:border-amber-400"
            >
              Lobby
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
