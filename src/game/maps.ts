import type { MapId, MapSpec, SurfaceType } from './types';

export interface TrackSample {
  x: number;
  y: number;
  z: number;
  tx: number; // unit tangent x
  tz: number; // unit tangent z
  nx: number; // unit right normal x
  nz: number; // unit right normal z
  s: number; // cumulative arc length in meters
  curvature: number;
  hasPuddle: boolean;
}

export interface TrackData {
  spec: MapSpec;
  samples: TrackSample[];
  totalLength: number;
  segmentStep: number;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
}

export const MAP_CATALOG: MapSpec[] = [
  {
    id: 'zigzag-drag',
    name: 'Zigzag Drag Racing Map',
    shortName: 'Zigzag Drag',
    lengthMeters: 6000,
    lengthLabel: '6.0 km',
    surface: 'asphalt',
    surfaceLabel: 'High-Grip Asphalt',
    environmentLabel: 'Alpine Valley Highway',
    description:
      'Six-kilometre high-speed zigzag tarmac carved through rolling green ridges with sweeping left-right turns, elevation shifts, and roadside pines.',
    accentColor: '#f59e0b',
    skyTop: '#245c96',
    skyHorizon: '#d9ccb8',
    fogColor: '#cbbba4',
    fogDensity: 0.00105,
    roadWidth: 18,
    sunColor: '#fff2d8',
    sunIntensity: 2.05,
    hemiSky: '#87b8e8',
    hemiGround: '#4a5a3a',
    hasTrees: true,
    hasRain: false,
    hasDust: false,
    hasPuddles: false,
    difficulty: 'Medium',
  },
  {
    id: 'desert-drift',
    name: 'Desert Drift Map',
    shortName: 'Desert Drift',
    lengthMeters: 3000,
    lengthLabel: '3.0 km',
    surface: 'desert-sand',
    surfaceLabel: 'Dusty Sandstone Road',
    environmentLabel: 'Arid Dune Basin',
    description:
      'Three-kilometre extreme winding canyon circuit flanked by towering golden sand dunes, zero trees beside the road, and relentless drift hairpins.',
    accentColor: '#ea580c',
    skyTop: '#356699',
    skyHorizon: '#f2be85',
    fogColor: '#e4b37d',
    fogDensity: 0.0019,
    roadWidth: 20,
    sunColor: '#ffe3b3',
    sunIntensity: 2.55,
    hemiSky: '#98c2eb',
    hemiGround: '#8f6239',
    hasTrees: false,
    hasRain: false,
    hasDust: true,
    hasPuddles: false,
    difficulty: 'Extreme',
  },
  {
    id: 'green-monsoon',
    name: 'Green Monsoon Map',
    shortName: 'Green Monsoon',
    lengthMeters: 5000,
    lengthLabel: '5.0 km',
    surface: 'mud',
    surfaceLabel: 'Wet Mud & Dirt Track',
    environmentLabel: 'Rainforest Monsoon',
    description:
      'Five-kilometre rain-soaked jungle trail bordered by dense swaying greenery, mud slicks, reflective puddles, and heavy monsoon atmosphere.',
    accentColor: '#10b981',
    skyTop: '#243a40',
    skyHorizon: '#6e8c83',
    fogColor: '#5f7d75',
    fogDensity: 0.00235,
    roadWidth: 19,
    sunColor: '#d4ebe4',
    sunIntensity: 1.55,
    hemiSky: '#7ea89f',
    hemiGround: '#2e3e28',
    hasTrees: true,
    hasRain: true,
    hasDust: false,
    hasPuddles: true,
    difficulty: 'Hard',
  },
];

export const MAP_SPEC_MAP: Record<MapId, MapSpec> = MAP_CATALOG.reduce(
  (acc, m) => {
    acc[m.id] = m;
    return acc;
  },
  {} as Record<MapId, MapSpec>
);

// Seeded PRNG for deterministic track layout
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const trackCache = new Map<MapId, TrackData>();

/**
 * Generates an exact-length spline track with smooth curvature and elevation.
 * The car starts at index 0 facing +Z (heading ≈ 0).
 */
export function buildTrackData(mapId: MapId): TrackData {
  const cached = trackCache.get(mapId);
  if (cached) return cached;

  const spec = MAP_SPEC_MAP[mapId];
  const segmentStep = 10; // 10m per spline sample -> 600 / 300 / 500 samples
  const count = Math.floor(spec.lengthMeters / segmentStep) + 1;
  const rng = mulberry32(
    mapId === 'zigzag-drag' ? 104729 : mapId === 'desert-drift' ? 224737 : 350377
  );

  const samples: TrackSample[] = [];
  let x = 0;
  let y = 0;
  let z = 0;
  let heading = 0; // 0 => heading toward +Z
  let s = 0;

  // Curvature oscillation parameters tailored per map
  let turnTarget = 0;
  let turnCurrent = 0;
  let nextTurnDist = mapId === 'zigzag-drag' ? 160 : mapId === 'desert-drift' ? 85 : 130;

  for (let i = 0; i < count; i++) {
    // Keep start runway clean and straight for launch
    if (s < 140) {
      turnTarget = 0;
    } else if (s >= nextTurnDist && s < spec.lengthMeters - 160) {
      if (mapId === 'zigzag-drag') {
        // Distinct alternating zigzag turns mixed with fast drag straights
        const side = i % 2 === 0 ? 1 : -1;
        const flip = Math.sign(turnTarget || side) * -1;
        const isStraight = rng() < 0.22;
        turnTarget = isStraight ? 0 : flip * (0.0022 + rng() * 0.0038);
        nextTurnDist = s + 180 + rng() * 240;
      } else if (mapId === 'desert-drift') {
        // Extreme winding drift hairpins
        const flip = turnTarget >= 0 ? -1 : 1;
        turnTarget = flip * (0.0055 + rng() * 0.0068);
        nextTurnDist = s + 95 + rng() * 115;
      } else {
        // Flowing monsoon rally bends
        const flip = turnTarget >= 0 ? -1 : 1;
        turnTarget = flip * (0.0028 + rng() * 0.0046);
        nextTurnDist = s + 120 + rng() * 170;
      }
    } else if (s >= spec.lengthMeters - 160) {
      turnTarget = 0;
    }

    // Smooth curvature transitions so roads stay drivable at high speed
    turnCurrent += (turnTarget - turnCurrent) * 0.14;

    // Prevent track heading from spiraling backward excessively; keep generally forward (+Z)
    const maxHeading =
      mapId === 'desert-drift' ? 1.08 : mapId === 'zigzag-drag' ? 0.72 : 0.85;
    if (heading > maxHeading && turnCurrent > 0) turnCurrent *= -0.5;
    if (heading < -maxHeading && turnCurrent < 0) turnCurrent *= -0.5;

    heading += turnCurrent * segmentStep;
    heading = Math.max(-maxHeading - 0.12, Math.min(maxHeading + 0.12, heading));

    // Smooth natural elevation profile
    if (mapId === 'zigzag-drag') {
      y = Math.sin(s * 0.0019) * 14 + Math.sin(s * 0.0051) * 5.2;
    } else if (mapId === 'desert-drift') {
      y = Math.sin(s * 0.0042) * 7.5 + Math.cos(s * 0.011) * 2.4;
    } else {
      y = Math.sin(s * 0.0028) * 9.0 + Math.sin(s * 0.0086) * 3.1;
    }
    // Fade elevation smoothly near start line for clean launch
    const startFade = Math.min(1, s / 180);
    y *= startFade * startFade;

    const tx = Math.sin(heading);
    const tz = Math.cos(heading);
    const nx = Math.cos(heading);
    const nz = -Math.sin(heading);

    const hasPuddle =
      spec.hasPuddles && s > 180 && s < spec.lengthMeters - 180 && rng() < 0.16;

    samples.push({
      x,
      y,
      z,
      tx,
      tz,
      nx,
      nz,
      s,
      curvature: turnCurrent,
      hasPuddle,
    });

    x += tx * segmentStep;
    z += tz * segmentStep;
    s += segmentStep;
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const pt of samples) {
    if (pt.x < minX) minX = pt.x;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.z < minZ) minZ = pt.z;
    if (pt.z > maxZ) maxZ = pt.z;
  }

  const data: TrackData = {
    spec,
    samples,
    totalLength: (samples.length - 1) * segmentStep,
    segmentStep,
    bounds: { minX, maxX, minZ, maxZ },
  };

  trackCache.set(mapId, data);
  return data;
}

export interface ClosestTrackResult {
  index: number;
  sample: TrackSample;
  lateralOffset: number; // signed distance from center (+right, -left)
  roadY: number;
  progress: number;
  distanceMeters: number;
  surface: SurfaceType;
}

/**
 * Finds the nearest point on the track spline using a local window around hintIndex
 * for O(1) runtime performance during racing.
 */
export function queryTrackAt(
  track: TrackData,
  x: number,
  z: number,
  hintIndex: number
): ClosestTrackResult {
  const { samples, totalLength, spec } = track;
  const maxIdx = samples.length - 1;
  const searchRadius = 26;
  const start = Math.max(0, hintIndex - searchRadius);
  const end = Math.min(maxIdx, hintIndex + searchRadius);

  let bestIdx = Math.max(0, Math.min(maxIdx, hintIndex));
  let bestDistSq = Infinity;

  for (let i = start; i <= end; i++) {
    const pt = samples[i];
    const dx = x - pt.x;
    const dz = z - pt.z;
    const dSq = dx * dx + dz * dz;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestIdx = i;
    }
  }

  // Fallback full scan if far from hint (e.g. respawn or teleport)
  if (bestDistSq > 900) {
    for (let i = 0; i <= maxIdx; i++) {
      const pt = samples[i];
      const dx = x - pt.x;
      const dz = z - pt.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestIdx = i;
      }
    }
  }

  const base = samples[bestIdx];
  const dx = x - base.x;
  const dz = z - base.z;
  const along = dx * base.tx + dz * base.tz;
  const lateralOffset = dx * base.nx + dz * base.nz;

  // Interpolate road height with neighboring sample
  let roadY = base.y;
  let exactS = base.s + along;
  if (along > 0 && bestIdx < maxIdx) {
    const t = Math.min(1, along / track.segmentStep);
    roadY = base.y + (samples[bestIdx + 1].y - base.y) * t;
  } else if (along < 0 && bestIdx > 0) {
    const t = Math.min(1, -along / track.segmentStep);
    roadY = base.y + (samples[bestIdx - 1].y - base.y) * t;
  }

  exactS = Math.max(0, Math.min(totalLength, exactS));

  const halfRoad = spec.roadWidth * 0.5;
  let surface: SurfaceType = spec.surface;
  if (Math.abs(lateralOffset) > halfRoad + 1.2) {
    surface = 'offroad';
  } else if (base.hasPuddle && Math.abs(lateralOffset) < halfRoad * 0.72) {
    surface = 'puddle';
  }

  return {
    index: bestIdx,
    sample: base,
    lateralOffset,
    roadY,
    progress: totalLength > 0 ? exactS / totalLength : 0,
    distanceMeters: exactS,
    surface,
  };
}

/**
 * Sample terrain height anywhere near the road so props, dunes, hills and camera stay grounded.
 */
export function sampleTerrainHeight(
  track: TrackData,
  roadY: number,
  lateralAbs: number,
  x: number,
  z: number
): number {
  const halfRoad = track.spec.roadWidth * 0.5;
  if (lateralAbs <= halfRoad + 1.5) return roadY;

  const edge = lateralAbs - (halfRoad + 1.5);
  const blend = Math.min(1, edge / 22);
  const smoothBlend = blend * blend * (3 - 2 * blend);

  if (track.spec.id === 'desert-drift') {
    // Sweeping sand dunes rising cleanly on both sides
    const dune =
      (Math.sin(x * 0.032 + z * 0.019) * 0.5 + 0.5) * 14 +
      Math.cos(x * 0.014 - z * 0.026) * 5;
    return roadY + smoothBlend * dune;
  }

  if (track.spec.id === 'green-monsoon') {
    const hill =
      (Math.sin(x * 0.024) * Math.cos(z * 0.021) + 0.65) * 9.5 +
      Math.sin(x * 0.06 + z * 0.05) * 1.8;
    return roadY + smoothBlend * hill;
  }

  // Zigzag alpine valley slopes
  const ridge =
    Math.min(28, edge * 0.24) +
    Math.sin(x * 0.018 + z * 0.013) * 6.5 +
    Math.cos(z * 0.031) * 2.5;
  return roadY + smoothBlend * Math.max(0, ridge);
}

/**
 * Returns a normalized 2D polyline (0..1) for crisp HUD minimap rendering.
 */
export function getMinimapPoints(
  track: TrackData,
  maxPoints = 90
): Array<{ x: number; y: number }> {
  const step = Math.max(1, Math.floor(track.samples.length / maxPoints));
  const width = Math.max(1, track.bounds.maxX - track.bounds.minX);
  const height = Math.max(1, track.bounds.maxZ - track.bounds.minZ);
  const span = Math.max(width, height) * 1.15;
  const cx = (track.bounds.minX + track.bounds.maxX) * 0.5;
  const cz = (track.bounds.minZ + track.bounds.maxZ) * 0.5;

  const pts: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < track.samples.length; i += step) {
    const s = track.samples[i];
    pts.push({
      x: 0.5 + (s.x - cx) / span,
      y: 0.5 - (s.z - cz) / span,
    });
  }
  const last = track.samples[track.samples.length - 1];
  pts.push({
    x: 0.5 + (last.x - cx) / span,
    y: 0.5 - (last.z - cz) / span,
  });
  return pts;
}

export function worldToMinimap(
  track: TrackData,
  x: number,
  z: number
): { x: number; y: number } {
  const width = Math.max(1, track.bounds.maxX - track.bounds.minX);
  const height = Math.max(1, track.bounds.maxZ - track.bounds.minZ);
  const span = Math.max(width, height) * 1.15;
  const cx = (track.bounds.minX + track.bounds.maxX) * 0.5;
  const cz = (track.bounds.minZ + track.bounds.maxZ) * 0.5;
  return {
    x: 0.5 + (x - cx) / span,
    y: 0.5 - (z - cz) / span,
  };
}
