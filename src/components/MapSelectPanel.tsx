import { ArrowLeft, Check, Play } from 'lucide-react';
import { useMemo } from 'react';
import { buildTrackData, getMinimapPoints, MAP_CATALOG } from '../game/maps';
import type { MapId, RaceRecords } from '../game/types';

interface MapSelectPanelProps {
  selectedMapId: MapId;
  records: RaceRecords;
  onSelectMap: (id: MapId) => void;
  onBack: () => void;
  onPlay: () => void;
}

function TrackPreviewSvg({ mapId, accent }: { mapId: MapId; accent: string }) {
  const pathD = useMemo(() => {
    const data = buildTrackData(mapId);
    const pts = getMinimapPoints(data, 64);
    return pts
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${(p.x * 160).toFixed(1)} ${(p.y * 92).toFixed(1)}`)
      .join(' ');
  }, [mapId]);

  return (
    <svg viewBox="0 0 160 92" className="h-24 w-full rounded-md bg-[#090c10] border border-white/8">
      <path d={pathD} fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="7" strokeLinecap="round" />
      <path d={pathD} fill="none" stroke={accent} strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

export function MapSelectPanel({
  selectedMapId,
  records,
  onSelectMap,
  onBack,
  onPlay,
}: MapSelectPanelProps) {
  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-between bg-[#0b0d10]/94 p-4 sm:p-6 overflow-y-auto ehr-scrollbar">
      <div className="flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBack}
          className="flex min-h-[42px] items-center gap-2 rounded-lg border border-white/15 bg-[#121721] px-4 text-sm font-semibold text-white hover:border-amber-400/70"
        >
          <ArrowLeft className="h-4 w-4" />
          Lobby
        </button>

        <h2 className="font-display text-xl sm:text-2xl font-bold text-white">
          Select Racing Map
        </h2>

        <button
          type="button"
          data-start="true"
          onClick={onPlay}
          className="flex min-h-[42px] items-center gap-2 rounded-lg bg-amber-500 px-5 font-display text-sm font-bold tracking-wider text-[#0b0d10] uppercase hover:bg-amber-400 whitespace-nowrap shrink-0"
        >
          <Play className="h-4 w-4 fill-current" />
          Start Race
        </button>
      </div>

      <div className="my-auto grid gap-3.5 py-4 sm:grid-cols-2 lg:grid-cols-3">
        {MAP_CATALOG.map((map) => {
          const active = map.id === selectedMapId;
          const bestTime = records.bestTimes[map.id];
          const bestDrift = records.bestDrifts[map.id];

          return (
            <button
              key={map.id}
              type="button"
              onClick={() => onSelectMap(map.id)}
              className={`flex flex-col rounded-xl border p-4 text-left transition-colors ${
                active
                  ? 'border-amber-400 bg-[#141a24]'
                  : 'border-white/12 bg-[#10141c] hover:border-white/30'
              }`}
            >
              <TrackPreviewSvg mapId={map.id} accent={map.accentColor} />

              <div className="mt-3 flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-display text-lg font-bold text-white leading-tight">
                    {map.name}
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-400">
                    {map.environmentLabel} · {map.surfaceLabel}
                  </p>
                </div>
                {active && (
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-amber-500 text-[#0b0d10]">
                    <Check className="h-4 w-4" />
                  </span>
                )}
              </div>

              <p className="mt-2.5 text-xs leading-relaxed text-slate-300">
                {map.description}
              </p>

              <div className="mt-auto pt-3 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-white/10 font-mono-num text-xs text-slate-200">
                <span style={{ color: map.accentColor }}>{map.lengthLabel}</span>
                <span aria-hidden="true">·</span>
                <span>{map.difficulty}</span>
                {bestTime !== undefined && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>Best {bestTime.toFixed(1)}s</span>
                  </>
                )}
                {bestDrift !== undefined && bestDrift > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>Drift {bestDrift}</span>
                  </>
                )}
              </div>
            </button>
          );
        })}
      </div>

      <p className="text-center text-xs text-slate-400">
        Only one map is loaded into memory at a time for smooth performance on entry-level devices.
      </p>
    </div>
  );
}
