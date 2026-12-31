import { Crosshair, Minus, Plus, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { buildTrackData, type TrackData } from '../game/maps';
import type { MapId } from '../game/types';

interface FullMapModalProps {
  mapId: MapId;
  carX: number;
  carZ: number;
  carHeading: number;
  onClose: () => void;
}

interface LandmarkPoint {
  x: number;
  z: number;
  kind: 'tree' | 'building' | 'park' | 'puddle';
  r: number;
  w?: number;
  h?: number;
}

function buildWorldLandmarks(track: TrackData): LandmarkPoint[] {
  const pts: LandmarkPoint[] = [];
  const { samples, spec } = track;
  const halfRoad = spec.roadWidth * 0.5;

  for (let i = 0; i < samples.length; i += 2) {
    const s = samples[i];
    const hash = Math.abs(Math.sin(i * 12.9898 + spec.lengthMeters * 0.01));

    if (s.hasPuddle) {
      pts.push({ x: s.x, z: s.z, kind: 'puddle', r: halfRoad * 0.55 });
    }

    if (spec.hasCity) {
      // Buildings & parks strictly match coastal-city left side (-nx, -nz)
      if (i % 4 === 0) {
        const bx = s.x - s.nx * (halfRoad + 30 + (hash * 22));
        const bz = s.z - s.nz * (halfRoad + 30 + (hash * 22));
        pts.push({
          x: bx,
          z: bz,
          kind: i % 16 === 0 ? 'park' : 'building',
          r: 10,
          w: i % 16 === 0 ? 22 : 14 + (hash * 12),
          h: i % 16 === 0 ? 18 : 14 + ((hash * 7) % 10),
        });
      }
    }

    if (spec.hasTrees && i % 2 === 0) {
      // Coastal palms along right beach edge + forest groves on non-city maps
      const side = spec.hasCity ? 1 : i % 4 === 0 ? 1 : -1;
      const dist = spec.hasCity ? halfRoad + 14 : halfRoad + 22 + hash * 48;
      const tx = s.x + s.nx * side * dist;
      const tz = s.z + s.nz * side * dist;
      if (!(spec.id === 'open-nature' && side < 0 && dist > 42 && dist < 74)) {
        pts.push({ x: tx, z: tz, kind: 'tree', r: 4.5 + hash * 4.5 });
      }
    }
  }
  return pts;
}

export function FullMapModal({
  mapId,
  carX,
  carZ,
  carHeading,
  onClose,
}: FullMapModalProps) {
  const track = useMemo(() => buildTrackData(mapId), [mapId]);
  const landmarks = useMemo(() => buildWorldLandmarks(track), [track]);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [zoom, setZoom] = useState(1.0);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ active: boolean; x: number; y: number }>({ active: false, x: 0, y: 0 });
  const pinchDistRef = useRef<number | null>(null);

  const resetView = () => {
    setZoom(1.0);
    setPan({ x: 0, y: 0 });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape' || e.code === 'Tab') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(rect.width * dpr));
    canvas.height = Math.max(1, Math.round(rect.height * dpr));
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const W = rect.width;
    const H = rect.height;

    const { spec, samples, bounds } = track;
    const worldW = Math.max(200, bounds.maxX - bounds.minX);
    const worldH = Math.max(200, bounds.maxZ - bounds.minZ);
    const fitW = Math.max(120, W - 160);
    const fitH = Math.max(120, H - 140);
    const baseScale = Math.min(fitW / worldW, fitH / worldH) * zoom;
    const cx = (bounds.minX + bounds.maxX) * 0.5;
    const cz = (bounds.minZ + bounds.maxZ) * 0.5;

    // World -> Screen mapping (north = +Z up)
    const toScreen = (wx: number, wz: number) => ({
      x: W * 0.5 + pan.x + (wx - cx) * baseScale,
      y: H * 0.5 + pan.y - (wz - cz) * baseScale,
    });

    // Background biome tint
    ctx.fillStyle =
      spec.id === 'desert-drift'
        ? '#3f2c1a'
        : spec.id === 'coastal-city'
          ? '#1e2833'
          : spec.id === 'green-monsoon'
            ? '#13261d'
            : '#162818';
    ctx.fillRect(0, 0, W, H);

    // Subtle topographic grid lines
    ctx.strokeStyle = 'rgba(255,255,255,0.045)';
    ctx.lineWidth = 1;
    const gridPx = Math.max(28, 250 * baseScale);
    for (let gx = (W * 0.5 + pan.x) % gridPx; gx < W; gx += gridPx) {
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, H);
      ctx.stroke();
    }
    for (let gy = (H * 0.5 + pan.y) % gridPx; gy < H; gy += gridPx) {
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(W, gy);
      ctx.stroke();
    }

    // Coastal ocean & sandy beach strip (+normal side)
    if (spec.hasOcean) {
      ctx.beginPath();
      for (let i = 0; i < samples.length; i += 2) {
        const s = samples[i];
        const p = toScreen(s.x + s.nx * 56, s.z + s.nz * 56);
        if (i === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      }
      ctx.lineWidth = Math.max(24, 110 * baseScale);
      ctx.strokeStyle = '#0e4c7c';
      ctx.lineCap = 'round';
      ctx.stroke();

      ctx.beginPath();
      for (let i = 0; i < samples.length; i += 2) {
        const s = samples[i];
        const p = toScreen(s.x + s.nx * 24, s.z + s.nz * 24);
        if (i === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      }
      ctx.lineWidth = Math.max(6, 22 * baseScale);
      ctx.strokeStyle = '#c8aa74';
      ctx.stroke();
    }

    // River channel (Open Nature Exploration, left side -57m)
    if (spec.hasRiver) {
      ctx.beginPath();
      for (let i = 0; i < samples.length; i += 2) {
        const s = samples[i];
        const p = toScreen(s.x - s.nx * 57, s.z - s.nz * 57);
        if (i === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      }
      ctx.lineWidth = Math.max(4, 22 * baseScale);
      ctx.strokeStyle = '#1b6d8f';
      ctx.lineCap = 'round';
      ctx.stroke();
    }

    // Landmarks: forests, city parks, buildings, puddles
    for (const lm of landmarks) {
      const p = toScreen(lm.x, lm.z);
      if (p.x < -60 || p.x > W + 60 || p.y < -60 || p.y > H + 60) continue;
      if (lm.kind === 'tree') {
        ctx.fillStyle = spec.hasCity ? 'rgba(52, 211, 153, 0.55)' : 'rgba(34, 130, 58, 0.55)';
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(1.8, lm.r * baseScale), 0, Math.PI * 2);
        ctx.fill();
      } else if (lm.kind === 'park') {
        ctx.fillStyle = 'rgba(34, 150, 72, 0.55)';
        const pw = Math.max(5, (lm.w || 20) * baseScale);
        const ph = Math.max(5, (lm.h || 18) * baseScale);
        ctx.fillRect(p.x - pw * 0.5, p.y - ph * 0.5, pw, ph);
      } else if (lm.kind === 'building') {
        ctx.fillStyle = 'rgba(148, 163, 184, 0.72)';
        const bw = Math.max(4, (lm.w || 16) * baseScale);
        const bh = Math.max(4, (lm.h || 16) * baseScale);
        ctx.fillRect(p.x - bw * 0.5, p.y - bh * 0.5, bw, bh);
      } else if (lm.kind === 'puddle') {
        ctx.fillStyle = 'rgba(56, 189, 248, 0.45)';
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(2, lm.r * baseScale), 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Main road surface (shoulder + crisp centerline)
    ctx.beginPath();
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      const p = toScreen(s.x, s.z);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(6, spec.roadWidth * baseScale * 1.15);
    ctx.strokeStyle = 'rgba(10, 14, 20, 0.9)';
    ctx.stroke();

    ctx.lineWidth = Math.max(3, spec.roadWidth * baseScale * 0.8);
    ctx.strokeStyle =
      spec.id === 'desert-drift'
        ? '#c79759'
        : spec.id === 'open-nature' || spec.id === 'green-monsoon'
          ? '#8b6a46'
          : '#64748b';
    ctx.stroke();

    ctx.lineWidth = Math.max(1.2, 1.5);
    ctx.strokeStyle = '#f59e0b';
    ctx.setLineDash([6, 6]);
    ctx.stroke();
    ctx.setLineDash([]);

    // Start & Finish landmarks with crisp readable pill badges
    const startPt = toScreen(samples[0].x, samples[0].z);
    const endPt = toScreen(samples[samples.length - 1].x, samples[samples.length - 1].z);

    const drawBadge = (px: number, py: number, label: string, dotColor: string) => {
      ctx.fillStyle = dotColor;
      ctx.beginPath();
      ctx.arc(px, py, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0b0e14';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.font = 'bold 11px sans-serif';
      const tw = ctx.measureText(label).width;
      const bx = px + 11;
      const by = py - 9;
      ctx.fillStyle = 'rgba(11, 14, 20, 0.9)';
      ctx.fillRect(bx, by, tw + 12, 18);
      ctx.strokeStyle = dotColor;
      ctx.lineWidth = 1;
      ctx.strokeRect(bx, by, tw + 12, 18);
      ctx.fillStyle = '#f8fafc';
      ctx.fillText(label, bx + 6, py + 4);
    };

    drawBadge(endPt.x, endPt.y, 'FINISH', '#ef4444');
    drawBadge(startPt.x, startPt.y, 'START', '#22c55e');

    // Live player arrow (position + heading direction)
    const me = toScreen(carX, carZ);
    ctx.save();
    ctx.translate(me.x, me.y);
    // In game +Z is north (heading=0 -> upward on map), +X is east (heading=+PI/2 -> right on map)
    ctx.rotate(carHeading);
    ctx.fillStyle = '#f59e0b';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(0, -13);
    ctx.lineTo(9.5, 10);
    ctx.lineTo(0, 5);
    ctx.lineTo(-9.5, 10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }, [track, landmarks, zoom, pan, carX, carZ, carHeading]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.stopPropagation();
    dragRef.current = { active: true, x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.x;
    const dy = e.clientY - dragRef.current.y;
    dragRef.current.x = e.clientX;
    dragRef.current.y = e.clientY;
    setPan((prev) => ({ x: prev.x + dx, y: prev.y + dy }));
  };

  const handlePointerUp = () => {
    dragRef.current.active = false;
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLCanvasElement>) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      if (pinchDistRef.current !== null) {
        const delta = dist / pinchDistRef.current;
        setZoom((z) => Math.max(0.65, Math.min(8.5, z * delta)));
      }
      pinchDistRef.current = dist;
    }
  };

  const handleTouchEnd = () => {
    pinchDistRef.current = null;
  };

  return (
    <div
      data-testid="full-map-modal"
      className="pointer-events-auto fixed inset-0 z-40 flex flex-col bg-[#080c12]/96"
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
        <div>
          <h2 className="font-display text-lg font-bold text-white leading-tight">
            {track.spec.name}
          </h2>
          <p className="text-xs text-slate-300">
            {track.spec.lengthLabel} · Drag to pan · Scroll or pinch to zoom
          </p>
        </div>
        <button
          type="button"
          aria-label="Close full map"
          onClick={onClose}
          className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/15 bg-[#0f141d] text-white hover:border-amber-400"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Interactive 2D World Map Canvas */}
      <div className="relative flex-1 overflow-hidden">
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onWheel={(e) => {
            const factor = e.deltaY < 0 ? 1.16 : 0.86;
            setZoom((z) => Math.max(0.65, Math.min(8.5, z * factor)));
          }}
          className="h-full w-full cursor-grab touch-none active:cursor-grabbing"
        />

        {/* Map legend */}
        <div className="pointer-events-none absolute left-3 bottom-3 flex flex-wrap gap-3 rounded-lg border border-white/12 bg-[#0b0e14]/88 px-3 py-2 text-[11px] text-slate-200">
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-400" /> Player
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-slate-500" /> Road
          </span>
          {track.spec.hasTrees && (
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" /> Trees
            </span>
          )}
          {(track.spec.hasOcean || track.spec.hasRiver) && (
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-sky-600" /> Water
            </span>
          )}
          {track.spec.hasCity && (
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-slate-400" /> Buildings
            </span>
          )}
        </div>

        {/* Zoom / Reset controls */}
        <div className="absolute right-3 bottom-3 flex flex-col gap-2">
          <button
            type="button"
            aria-label="Zoom in"
            onClick={() => setZoom((z) => Math.min(8.5, z * 1.3))}
            className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/15 bg-[#0b0e14]/90 text-white hover:border-amber-400"
          >
            <Plus className="h-4 w-4" />
          </button>
          <button
            type="button"
            aria-label="Zoom out"
            onClick={() => setZoom((z) => Math.max(0.65, z / 1.3))}
            className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/15 bg-[#0b0e14]/90 text-white hover:border-amber-400"
          >
            <Minus className="h-4 w-4" />
          </button>
          <button
            type="button"
            aria-label="Reset map view"
            onClick={resetView}
            className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/15 bg-[#0b0e14]/90 text-amber-400 hover:border-amber-400"
          >
            <Crosshair className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
