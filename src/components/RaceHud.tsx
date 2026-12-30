import { Camera, Pause, Volume2, VolumeX } from 'lucide-react';
import { useMemo } from 'react';
import { MAX_SPEED_KMH } from '../game/cars';
import { buildTrackData, getMinimapPoints, worldToMinimap } from '../game/maps';
import type {
  ControlButtonLayout,
  GameSettings,
  HudSnapshot,
  InputState,
  MapId,
  RacePhase,
} from '../game/types';

interface RaceHudProps {
  hud: HudSnapshot;
  mapId: MapId;
  phase: RacePhase;
  settings: GameSettings;
  onSetInput: (key: keyof InputState, value: boolean) => void;
  onShiftUp: () => void;
  onShiftDown: () => void;
  onCycleCamera: () => void;
  onToggleMute: () => void;
  onPause: () => void;
}

function formatClock(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  const d = Math.floor((sec % 1) * 10);
  return `${m}:${s.toString().padStart(2, '0')}.${d}`;
}

export function RaceHud({
  hud,
  mapId,
  phase,
  settings,
  onSetInput,
  onShiftUp,
  onShiftDown,
  onCycleCamera,
  onToggleMute,
  onPause,
}: RaceHudProps) {
  const track = useMemo(() => buildTrackData(mapId), [mapId]);
  const minimapPath = useMemo(() => {
    const pts = getMinimapPoints(track, 68);
    return pts
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${(p.x * 100).toFixed(1)} ${(p.y * 100).toFixed(1)}`)
      .join(' ');
  }, [track]);

  const playerDot = useMemo(
    () => worldToMinimap(track, hud.carX, hud.carZ),
    [track, hud.carX, hud.carZ]
  );

  const gearLabel = hud.gear === -1 ? 'R' : hud.gear === 0 ? 'N' : String(hud.gear);
  const rpmRatio = Math.min(1, Math.max(0, hud.rpm / Math.max(1000, hud.redlineRpm)));
  const speedRatio = Math.min(1, Math.max(0, hud.speedKmh / MAX_SPEED_KMH));
  const arcTotal = 188;
  const arcOffset = arcTotal - arcTotal * speedRatio;
  const showMotionLines = settings.motionBlur && hud.speedKmh > 220;

  const bindHold = (key: keyof InputState) => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.stopPropagation();
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      onSetInput(key, true);
    },
    onPointerUp: (e: React.PointerEvent) => {
      e.stopPropagation();
      onSetInput(key, false);
    },
    onPointerCancel: () => onSetInput(key, false),
  });

  const controls = settings.controls;

  const renderControlButton = (
    id: ControlButtonLayout['id'],
    displayLabel: string,
    accentClass: string,
    handlers: React.ButtonHTMLAttributes<HTMLButtonElement>
  ) => {
    const c = controls[id];
    const sz = Math.round(54 * c.size);
    return (
      <button
        key={id}
        type="button"
        tabIndex={-1}
        aria-label={displayLabel}
        {...handlers}
        style={{
          left: `${c.x}%`,
          top: `${c.y}%`,
          width: `${sz}px`,
          height: `${sz}px`,
          opacity: c.opacity,
          transform: 'translate(-50%, -50%)',
        }}
        className={`pointer-events-auto absolute flex touch-none items-center justify-center rounded-full border-2 font-display text-xs font-bold uppercase transition-transform active:scale-95 ${accentClass}`}
      >
        {displayLabel}
      </button>
    );
  };

  return (
    <div className="pointer-events-none fixed inset-0 z-10 overflow-hidden">
      {/* Optional Motion Blur speed streak vignette (pure CSS opacity, zero backdrop-blur) */}
      {showMotionLines && (
        <div
          className="pointer-events-none fixed inset-0"
          style={{
            opacity: Math.min(0.45, ((hud.speedKmh - 220) / 286) * 0.45),
            background:
              'radial-gradient(ellipse at center, transparent 52%, rgba(248, 250, 252, 0.25) 100%)',
          }}
        />
      )}

      {/* TOP BAR: Compact perimeter telemetry */}
      <div className="flex items-start justify-between p-3 sm:p-4">
        {/* Top-left: Distance & Race Timer */}
        <div className="rounded-lg border border-white/12 bg-[#0b0e14]/84 px-3.5 py-2">
          <div className="flex items-baseline gap-3">
            <span className="font-mono-num text-lg font-bold text-white leading-none">
              {formatClock(hud.elapsedSec)}
            </span>
            <span className="font-mono-num text-xs text-amber-400">
              {(hud.progress * 100).toFixed(0)}%
            </span>
          </div>
          <div className="mt-1 h-1 w-32 overflow-hidden rounded-full bg-white/12">
            <div
              className="h-full bg-amber-400 transition-all duration-100"
              style={{ width: `${Math.min(100, hud.progress * 100)}%` }}
            />
          </div>
          <div className="mt-1 flex items-center gap-2 font-mono-num text-[11px] text-slate-300">
            <span>{(hud.distanceMeters / 1000).toFixed(2)} km</span>
            <span aria-hidden="true">·</span>
            <span>Dmg {hud.damageTotal}%</span>
          </div>
        </div>

        {/* Top-center: Active Drift Score or Wrong Way */}
        <div className="flex flex-col items-center gap-1">
          {hud.wrongWay && (
            <div className="rounded-md bg-red-600/92 px-3 py-1 font-display text-sm font-bold tracking-wider text-white uppercase">
              Wrong Way
            </div>
          )}
          {(hud.driftScore > 0 || hud.activeDriftPoints > 0) && (
            <div className="rounded-lg border border-amber-400/40 bg-[#0b0e14]/84 px-3.5 py-1.5 text-center">
              <div className="font-mono-num text-sm font-bold text-amber-400 leading-none">
                {hud.activeDriftPoints > 0
                  ? `+${hud.activeDriftPoints} ×${hud.driftCombo}`
                  : `Drift ${hud.driftScore}`}
              </div>
              {hud.activeDriftPoints > 0 && (
                <div className="mt-0.5 text-[10px] font-semibold tracking-wider text-slate-200 uppercase">
                  Drifting
                </div>
              )}
            </div>
          )}
        </div>

        {/* Top-right: Minimap + Utility icon buttons */}
        <div className="flex items-start gap-2.5">
          {settings.gameplay.showMinimap && (
            <div className="hidden sm:block rounded-lg border border-white/12 bg-[#0b0e14]/84 p-1.5">
              <svg viewBox="0 0 100 100" className="h-20 w-20">
                <path
                  d={minimapPath}
                  fill="none"
                  stroke="rgba(255,255,255,0.22)"
                  strokeWidth="6"
                  strokeLinecap="round"
                />
                <path
                  d={minimapPath}
                  fill="none"
                  stroke="#f59e0b"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                />
                <circle
                  cx={playerDot.x * 100}
                  cy={playerDot.y * 100}
                  r="4.2"
                  fill="#ffffff"
                  stroke="#0b0e14"
                  strokeWidth="1.5"
                />
              </svg>
            </div>
          )}

          <div className="pointer-events-auto flex flex-col gap-1.5">
            <button
              type="button"
              tabIndex={-1}
              aria-label={`Switch camera mode (${hud.cameraMode})`}
              onClick={(e) => {
                e.currentTarget.blur();
                onCycleCamera();
              }}
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/15 bg-[#0b0e14]/86 text-slate-100 hover:border-amber-400"
            >
              <Camera className="h-4 w-4" />
            </button>
            <button
              type="button"
              tabIndex={-1}
              aria-label={settings.audio.muted ? 'Unmute audio' : 'Mute audio'}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleMute();
              }}
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/15 bg-[#0b0e14]/86 text-slate-100 hover:border-amber-400"
            >
              {settings.audio.muted ? (
                <VolumeX className="h-4 w-4 text-red-400" />
              ) : (
                <Volume2 className="h-4 w-4" />
              )}
            </button>
            <button
              type="button"
              tabIndex={-1}
              aria-label="Pause race"
              onClick={(e) => {
                e.currentTarget.blur();
                onPause();
              }}
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/15 bg-[#0b0e14]/86 text-slate-100 hover:border-amber-400"
            >
              <Pause className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* LEFT-SIDE SPEEDOMETER CLUSTER (exact prompt requirement: left side, 506 km/h max, Gear, RPM, Nitro) */}
      <div className="fixed left-3 sm:left-5 top-[34%] sm:top-[30%] -translate-y-1/2 flex flex-col gap-2">
        <div className="relative flex items-center gap-3 rounded-xl border border-white/12 bg-[#0b0e14]/86 px-3.5 py-2.5">
          {/* Curved arc speedometer */}
          <div className="relative h-20 w-20 shrink-0">
            <svg viewBox="0 0 80 80" className="h-full w-full -rotate-[135deg]">
              <circle
                cx="40"
                cy="40"
                r="30"
                fill="none"
                stroke="rgba(255,255,255,0.12)"
                strokeWidth="7"
                strokeDasharray={`${arcTotal} 250`}
                strokeLinecap="round"
              />
              <circle
                cx="40"
                cy="40"
                r="30"
                fill="none"
                stroke={hud.speedKmh > 420 ? '#ef4444' : '#f59e0b'}
                strokeWidth="7"
                strokeDasharray={`${arcTotal} 250`}
                strokeDashoffset={arcOffset}
                strokeLinecap="round"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center pt-1">
              <span
                data-testid="hud-speed"
                className="font-mono-num text-2xl font-bold leading-none text-white"
              >
                {hud.speedKmh}
              </span>
              <span className="mt-0.5 text-[9px] font-semibold tracking-wider text-slate-400 uppercase">
                km/h
              </span>
            </div>
          </div>

          {/* Gear & RPM */}
          <div className="flex flex-col gap-1.5 min-w-[78px]">
            <div className="flex items-baseline justify-between">
              <span className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                Gear
              </span>
              <span
                data-testid="hud-gear"
                className={`font-display text-2xl font-bold leading-none ${
                  hud.gear === -1 ? 'text-sky-400' : 'text-amber-400'
                }`}
              >
                {gearLabel}
              </span>
            </div>

            {/* RPM bar */}
            <div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/12">
                <div
                  className="h-full transition-all duration-75"
                  style={{
                    width: `${rpmRatio * 100}%`,
                    backgroundColor: rpmRatio > 0.86 ? '#ef4444' : '#f59e0b',
                  }}
                />
              </div>
              <div className="mt-0.5 flex justify-between font-mono-num text-[9px] text-slate-400">
                <span>RPM</span>
                <span>{(hud.rpm / 1000).toFixed(1)}k</span>
              </div>
            </div>

            {/* Nitro bar */}
            <div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/12">
                <div
                  className="h-full bg-sky-400 transition-all duration-75"
                  style={{ width: `${hud.nitro}%` }}
                />
              </div>
              <div className="mt-0.5 flex justify-between font-mono-num text-[9px] text-slate-400">
                <span>NOS</span>
                <span>{hud.nitro}%</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Countdown center display */}
      {phase === 'countdown' && hud.countdown > 0 && (
        <div className="pointer-events-none fixed inset-0 flex items-center justify-center">
          <div className="font-display hud-text-stroke text-8xl font-bold text-amber-400">
            {hud.countdown}
          </div>
        </div>
      )}

      {/* Customizable Touchscreen Controls */}
      {renderControlButton(
        'left',
        '◀',
        'border-white/30 bg-[#0d1117]/82 text-white text-lg',
        bindHold('left')
      )}
      {renderControlButton(
        'right',
        '▶',
        'border-white/30 bg-[#0d1117]/82 text-white text-lg',
        bindHold('right')
      )}
      {renderControlButton(
        'gearDown',
        'G−',
        'border-white/25 bg-[#0d1117]/80 text-slate-100',
        {
          onPointerDown: (e) => {
            e.stopPropagation();
            onShiftDown();
          },
        }
      )}
      {renderControlButton(
        'gearUp',
        'G+',
        'border-amber-400/50 bg-[#0d1117]/80 text-amber-300',
        {
          onPointerDown: (e) => {
            e.stopPropagation();
            onShiftUp();
          },
        }
      )}
      {renderControlButton(
        'accel',
        'GAS',
        'border-amber-400/80 bg-amber-500/32 text-white',
        bindHold('accel')
      )}
      {renderControlButton(
        'brake',
        'BRK',
        'border-red-400/75 bg-red-500/28 text-white',
        bindHold('brake')
      )}
      {renderControlButton(
        'reverse',
        'REV',
        'border-white/25 bg-[#0d1117]/80 text-slate-200',
        bindHold('reverse')
      )}
      {renderControlButton(
        'handbrake',
        'DRF',
        'border-orange-400/70 bg-orange-500/24 text-orange-100',
        bindHold('handbrake')
      )}
      {renderControlButton(
        'nitro',
        'NOS',
        'border-sky-400/75 bg-sky-500/26 text-sky-100',
        bindHold('nitro')
      )}
    </div>
  );
}
