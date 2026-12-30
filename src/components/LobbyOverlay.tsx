import { Car, Map, Play, Settings, Users } from 'lucide-react';
import type { CarSpec, MapSpec, PlayerProfile, RaceRecords } from '../game/types';

interface LobbyOverlayProps {
  profile: PlayerProfile;
  selectedCar: CarSpec;
  selectedMap: MapSpec;
  records: RaceRecords;
  onPlay: () => void;
  onOpenCars: () => void;
  onOpenMaps: () => void;
  onOpenSettings: () => void;
  onOpenMultiplayer: () => void;
}

export function LobbyOverlay({
  profile,
  selectedCar,
  selectedMap,
  records,
  onPlay,
  onOpenCars,
  onOpenMaps,
  onOpenSettings,
  onOpenMultiplayer,
}: LobbyOverlayProps) {
  const bestTime = records.bestTimes[selectedMap.id];

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-4 sm:p-6">
      {/* Top row: Brand Lockup & Player Profile summary */}
      <div className="flex items-start justify-between gap-4">
        <div className="pointer-events-auto">
          <div className="flex items-center gap-3">
            <svg
              viewBox="0 0 40 40"
              className="h-9 w-9 shrink-0"
              aria-hidden="true"
            >
              <polygon
                points="6,28 16,10 24,10 14,28"
                fill="#f59e0b"
              />
              <polygon
                points="18,28 28,10 35,10 25,28"
                fill="#f8fafc"
              />
              <rect x="4" y="31" width="32" height="3" fill="#f59e0b" />
            </svg>
            <div>
              <h1 className="font-display text-2xl font-bold tracking-wide text-white sm:text-3xl leading-none">
                EXTREME HORIZON
              </h1>
              <p className="mt-1 text-xs font-medium tracking-widest text-amber-400/90 uppercase">
                Racing · Offline Ready
              </p>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenSettings}
          aria-label={`Open profile and settings for ${profile.name}`}
          className="pointer-events-auto flex items-center gap-3 rounded-lg border border-white/12 bg-[#0d1117]/88 px-3.5 py-2 text-left transition-colors hover:border-amber-400/60"
        >
          <span
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md font-display text-sm font-bold text-[#0b0d10]"
            style={{ backgroundColor: profile.avatarColor }}
          >
            {profile.name.trim().slice(0, 1).toUpperCase() || 'H'}
          </span>
          <span className="hidden sm:block">
            <span className="block text-sm font-semibold text-white leading-tight">
              {profile.name}
            </span>
            <span className="block text-xs text-slate-400 font-mono-num">
              {profile.totalDistanceKm.toFixed(1)} km · {profile.racesCompleted} runs
            </span>
          </span>
        </button>
      </div>

      {/* Bottom group: Selected load-out, action controls, and subtle hint pinned to bottom edge */}
      <div className="flex flex-col gap-2">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          {/* Selected load-out summary */}
          <div className="pointer-events-auto max-w-md rounded-lg border border-white/12 bg-[#0d1117]/90 px-4 py-3">
            <div className="flex items-baseline justify-between gap-4">
              <h2 className="font-display text-xl font-bold text-white">
                {selectedCar.brand} {selectedCar.model}
              </h2>
              <span className="font-mono-num text-xs font-semibold text-amber-400 whitespace-nowrap shrink-0">
                {selectedCar.maxSpeedKmh} km/h
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-300">
              {selectedMap.shortName} · {selectedMap.lengthLabel} · {selectedMap.surfaceLabel}
              {bestTime !== undefined ? ` · Best ${bestTime.toFixed(1)}s` : ''}
            </p>
          </div>

          {/* Action controls */}
          <div className="pointer-events-auto flex flex-wrap items-center gap-2 sm:justify-end">
            <button
              type="button"
              onClick={onOpenCars}
              className="flex min-h-[44px] items-center gap-2 rounded-lg border border-white/15 bg-[#0f141c]/92 px-4 py-2 text-sm font-semibold text-slate-100 transition-colors hover:border-amber-400/70 hover:text-white whitespace-nowrap shrink-0"
            >
              <Car className="h-4 w-4 text-amber-400" />
              Cars
            </button>

            <button
              type="button"
              onClick={onOpenMaps}
              className="flex min-h-[44px] items-center gap-2 rounded-lg border border-white/15 bg-[#0f141c]/92 px-4 py-2 text-sm font-semibold text-slate-100 transition-colors hover:border-amber-400/70 hover:text-white whitespace-nowrap shrink-0"
            >
              <Map className="h-4 w-4 text-amber-400" />
              Maps
            </button>

            <button
              type="button"
              onClick={onOpenMultiplayer}
              className="flex min-h-[44px] items-center gap-2 rounded-lg border border-white/15 bg-[#0f141c]/92 px-4 py-2 text-sm font-semibold text-slate-100 transition-colors hover:border-amber-400/70 hover:text-white whitespace-nowrap shrink-0"
            >
              <Users className="h-4 w-4 text-amber-400" />
              Local Room
            </button>

            <button
              type="button"
              onClick={onOpenSettings}
              aria-label="Settings"
              className="flex min-h-[44px] items-center gap-2 rounded-lg border border-white/15 bg-[#0f141c]/92 px-3.5 py-2 text-sm font-semibold text-slate-100 transition-colors hover:border-amber-400/70 hover:text-white whitespace-nowrap shrink-0"
            >
              <Settings className="h-4 w-4 text-slate-300" />
              <span className="hidden md:inline">Settings</span>
            </button>

            <button
              type="button"
              data-start="true"
              onClick={onPlay}
              className="flex min-h-[44px] items-center gap-2 rounded-lg bg-amber-500 px-6 py-2 font-display text-base font-bold tracking-wider text-[#0b0d10] uppercase transition-colors hover:bg-amber-400 whitespace-nowrap shrink-0"
            >
              <Play className="h-4 w-4 fill-current" />
              Play
            </button>
          </div>
        </div>

        {/* Subtle flat control hint */}
        <div className="pointer-events-none hidden sm:flex justify-center">
          <p className="text-xs text-slate-300/80">
            Drag viewport to rotate car · WASD or touch to drive · E / Q to shift gears · Space handbrake
          </p>
        </div>
      </div>
    </div>
  );
}
