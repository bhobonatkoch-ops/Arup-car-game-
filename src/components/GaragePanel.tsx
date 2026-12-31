import { ArrowLeft, Check, Play } from 'lucide-react';
import { CAR_CATALOG } from '../game/cars';
import type { CarId, CarSpec } from '../game/types';

interface GaragePanelProps {
  selectedCarId: CarId;
  onSelectCar: (id: CarId) => void;
  onBack: () => void;
  onPlay: () => void;
}

function StatRow({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex items-center gap-3">
      <span className="w-24 text-xs text-slate-300">{label}</span>
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
        <div
          className="h-full rounded-full bg-amber-400 transition-all duration-200"
          style={{ width: `${Math.min(100, Math.max(0, value))}%` }}
        />
      </div>
      <span className="w-8 text-right font-mono-num text-xs text-slate-200">{value}</span>
    </div>
  );
}

export function GaragePanel({
  selectedCarId,
  onSelectCar,
  onBack,
  onPlay,
}: GaragePanelProps) {
  const car: CarSpec =
    CAR_CATALOG.find((c) => c.id === selectedCarId) || CAR_CATALOG[0];

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-4 sm:p-6">
      {/* Top bar */}
      <div className="flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBack}
          className="pointer-events-auto flex min-h-[42px] items-center gap-2 rounded-lg border border-white/15 bg-[#0d1117]/90 px-4 text-sm font-semibold text-white hover:border-amber-400/70"
        >
          <ArrowLeft className="h-4 w-4" />
          Lobby
        </button>

        <div className="pointer-events-auto rounded-lg border border-white/12 bg-[#0d1117]/90 px-4 py-2 text-right">
          <div className="font-display text-lg font-bold text-white leading-tight">
            {car.brand} {car.model}
          </div>
          <div className="text-xs text-amber-400/90">
            {car.engineLayout} · Drag to inspect 360°
          </div>
        </div>
      </div>

      {/* Bottom dock: 6 supercar selectors + specs */}
      <div className="pointer-events-auto flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        {/* Compact specs card */}
        <div className="w-full max-w-sm rounded-lg border border-white/12 bg-[#0d1117]/90 p-3.5">
          <div className="mb-2 flex items-baseline justify-between gap-2">
            <p className="text-xs text-slate-300">{car.tagline}</p>
            <span className="font-mono-num text-xs font-semibold text-amber-400 whitespace-nowrap">
              0–100: {car.zeroToHundredSec}s
            </span>
          </div>
          <div className="space-y-1.5">
            <StatRow label="Top Speed" value={car.statBars.topSpeed} />
            <StatRow label="Acceleration" value={car.statBars.acceleration} />
            <StatRow label="Handling" value={car.statBars.handling} />
            <StatRow label="Drift" value={car.statBars.drift} />
            <StatRow label="Braking" value={car.statBars.braking} />
          </div>
        </div>

        {/* 6 vehicle cards in a clean horizontal strip */}
        <div className="flex flex-col gap-2 sm:items-end">
          <div className="ehr-scrollbar flex max-w-full gap-2 overflow-x-auto pb-1">
            {CAR_CATALOG.map((item) => {
              const active = item.id === selectedCarId;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectCar(item.id)}
                  className={`flex min-w-[126px] flex-col items-start rounded-lg border px-3 py-2.5 text-left transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'border-amber-400 bg-amber-500/18 text-white'
                      : 'border-white/12 bg-[#0d1117]/90 text-slate-300 hover:border-white/30'
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span
                      className="h-3 w-3 rounded-sm border border-white/25"
                      style={{ backgroundColor: item.primaryColor }}
                    />
                    {active && <Check className="h-3.5 w-3.5 text-amber-400" />}
                  </div>
                  <span className="mt-1.5 font-display text-sm font-bold leading-tight">
                    {item.brand}
                  </span>
                  <span className="text-[11px] text-slate-400">{item.model}</span>
                  <span
                    className={`mt-1 text-[9px] font-semibold uppercase tracking-wider ${
                      item.modelStatus === 'uploaded-glb'
                        ? 'text-emerald-400'
                        : item.modelStatus === 'pending-upload'
                          ? 'text-amber-400/90'
                          : 'text-slate-400'
                    }`}
                  >
                    {item.modelStatus === 'uploaded-glb'
                      ? 'Uploaded GLB'
                      : item.modelStatus === 'pending-upload'
                        ? 'Pending upload'
                        : 'Procedural PBR'}
                  </span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            data-start="true"
            onClick={onPlay}
            className="flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-amber-500 px-6 font-display text-sm font-bold tracking-wider text-[#0b0d10] uppercase hover:bg-amber-400"
          >
            <Play className="h-4 w-4 fill-current" />
            Race with {car.brand}
          </button>
        </div>
      </div>
    </div>
  );
}
