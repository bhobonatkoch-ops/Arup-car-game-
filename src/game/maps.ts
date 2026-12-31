import type { MapId, MapSpec, SurfaceType } from './types';

export interface TrackSample {
  x: number;
  y: number;
  z: number;
  tx: number;
  tz: number;
  nx: number;
  nz: number;
  s: number;
  curvature: number;
  hasPuddle: boolean;
  hasIntersection: boolean;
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
      'Six-kilometre high-speed zigzag tarmac through lush grassy valleys with alternating turns, off-road meadows, pine groves, and open elevation shifts.',
    accentColor: '#f59e0b',
    skyTop: '#235e9d',
    skyHorizon: '#d9cbb4',
    fogColor: '#c8baa2',
    fogDensity: 0.00095,
    roadWidth: 18,
    sunColor: '#fff1d4',
    sunIntensity: 2.2,
    hemiSky: '#88bbea',
    hemiGround: '#3d552c',
    hasTrees: true,
    hasGrass: true,
    hasRain: false,
    hasDust: false,
    hasPuddles: false,
    hasOcean: false,
    hasCity: false,
    hasRiver: false,
    difficulty: 'Medium',
    gradeContrast: 1.05,
    gradeSaturation: 1.06,
    gradeBrightness: 1.0,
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
      'Three-kilometre winding canyon drift course flanked by sweeping golden sand dunes, zero trees, open off-road sand plains, and billowing dust trails.',
    accentColor: '#ea580c',
    skyTop: '#2d669f',
    skyHorizon: '#ecc08a',
    fogColor: '#dca972',
    fogDensity: 0.00125,
    roadWidth: 20,
    sunColor: '#ffe1aa',
    sunIntensity: 2.45,
    hemiSky: '#98c4ee',
    hemiGround: '#946233',
    hasTrees: false,
    hasGrass: false,
    hasRain: false,
    hasDust: true,
    hasPuddles: false,
    hasOcean: false,
    hasCity: false,
    hasRiver: false,
    difficulty: 'Extreme',
    gradeContrast: 1.08,
    gradeSaturation: 1.1,
    gradeBrightness: 1.02,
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
      'Five-kilometre rain-soaked jungle trail bordered by dense 3D grass, ferns, towering canopy trees, reflective puddles, mud splashes, and off-road forest exploration.',
    accentColor: '#10b981',
    skyTop: '#243c41',
    skyHorizon: '#68897e',
    fogColor: '#58786e',
    fogDensity: 0.0017,
    roadWidth: 18,
    sunColor: '#d0ece2',
    sunIntensity: 1.65,
    hemiSky: '#78a69a',
    hemiGround: '#293e24',
    hasTrees: true,
    hasGrass: true,
    hasRain: true,
    hasDust: false,
    hasPuddles: true,
    hasOcean: false,
    hasCity: false,
    hasRiver: false,
    difficulty: 'Hard',
    gradeContrast: 1.06,
    gradeSaturation: 1.12,
    gradeBrightness: 0.98,
  },
  {
    id: 'coastal-city',
    name: 'Coastal Skyscraper City',
    shortName: 'Coastal City',
    lengthMeters: 4000,
    lengthLabel: '4.0 km',
    surface: 'asphalt',
    surfaceLabel: 'Coastal Boulevard',
    environmentLabel: 'Modern Seaside Metropolis',
    description:
      'Four-kilometre waterfront city featuring glass skyscrapers, intersections, concrete sidewalks, parking plazas, city parks, swaying palms, sandy beach, and shimmering blue ocean.',
    accentColor: '#0ea5e9',
    skyTop: '#164d8f',
    skyHorizon: '#94c5eb',
    fogColor: '#8ebde0',
    fogDensity: 0.00048,
    roadWidth: 20,
    sunColor: '#fff2d9',
    sunIntensity: 1.65,
    hemiSky: '#7ab2e8',
    hemiGround: '#39414a',
    hasTrees: true,
    hasGrass: true,
    hasRain: false,
    hasDust: false,
    hasPuddles: false,
    hasOcean: true,
    hasCity: true,
    hasRiver: false,
    difficulty: 'Medium',
    gradeContrast: 1.1,
    gradeSaturation: 1.18,
    gradeBrightness: 0.94,
  },
  {
    id: 'open-nature',
    name: 'Open Nature Exploration',
    shortName: 'Open Nature',
    lengthMeters: 5000,
    lengthLabel: '5.0 km',
    surface: 'mud',
    surfaceLabel: 'Natural Dirt Trail',
    environmentLabel: 'Countryside & River Valley',
    description:
      'Five-kilometre free-roam nature reserve with narrow winding dirt tracks, vast grassy meadows, forest groves, rocky hills, river crossings, puddles, and total off-road freedom.',
    accentColor: '#22c55e',
    skyTop: '#1d588a',
    skyHorizon: '#a4c7b0',
    fogColor: '#86ab90',
    fogDensity: 0.00058,
    roadWidth: 12.5,
    sunColor: '#ffefd0',
    sunIntensity: 1.65,
    hemiSky: '#7fb2d9',
    hemiGround: '#243d19',
    hasTrees: true,
    hasGrass: true,
    hasRain: false,
    hasDust: false,
    hasPuddles: true,
    hasOcean: false,
    hasCity: false,
    hasRiver: true,
    difficulty: 'Easy',
    gradeContrast: 1.12,
    gradeSaturation: 1.24,
    gradeBrightness: 0.9,
  },
];

export const MAP_SPEC_MAP: Record<MapId, MapSpec> = MAP_CATALOG.reduce(
  (acc, m) => {
    acc[m.id] = m;
    return acc;
  },
  {} as Record<MapId, MapSpec>
);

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

export function buildTrackData(mapId: MapId): TrackData {
  const cached = trackCache.get(mapId);
  if (cached) return cached;

  const spec = MAP_SPEC_MAP[mapId];
  const segmentStep = 10;
  const count = Math.floor(spec.lengthMeters / segmentStep) + 1;
  const seedMap: Record<MapId, number> = {
    'zigzag-drag': 104729,
    'desert-drift': 224737,
    'green-monsoon': 350377,
    'coastal-city': 481237,
    'open-nature': 619421,
  };
  const rng = mulberry32(seedMap[mapId]);

  const samples: TrackSample[] = [];
  let x = 0;
  let y = 0;
  let z = 0;
  let heading = 0;
  let s = 0;

  let turnTarget = 0;
  let turnCurrent = 0;
  let nextTurnDist =
    mapId === 'zigzag-drag'
      ? 160
      : mapId === 'desert-drift'
        ? 85
        : mapId === 'coastal-city'
          ? 240
          : 120;

  for (let i = 0; i < count; i++) {
    if (s < 120) {
      turnTarget = 0;
    } else if (s >= nextTurnDist && s < spec.lengthMeters - 160) {
      if (mapId === 'zigzag-drag') {
        const flip = Math.sign(turnTarget || 1) * -1;
        turnTarget = rng() < 0.2 ? 0 : flip * (0.0022 + rng() * 0.0038);
        nextTurnDist = s + 180 + rng() * 240;
      } else if (mapId === 'desert-drift') {
        const flip = turnTarget >= 0 ? -1 : 1;
        turnTarget = flip * (0.0052 + rng() * 0.0066);
        nextTurnDist = s + 95 + rng() * 115;
      } else if (mapId === 'coastal-city') {
        // Long sweeping waterfront curves with straight downtown avenues
        const flip = turnTarget >= 0 ? -1 : 1;
        turnTarget = rng() < 0.35 ? 0 : flip * (0.0014 + rng() * 0.0022);
        nextTurnDist = s + 220 + rng() * 260;
      } else if (mapId === 'open-nature') {
        // Organic winding countryside trail
        const flip = turnTarget >= 0 ? -1 : 1;
        turnTarget = flip * (0.0024 + rng() * 0.0044);
        nextTurnDist = s + 110 + rng() * 160;
      } else {
        const flip = turnTarget >= 0 ? -1 : 1;
        turnTarget = flip * (0.0028 + rng() * 0.0046);
        nextTurnDist = s + 120 + rng() * 170;
      }
    } else if (s >= spec.lengthMeters - 160) {
      turnTarget = 0;
    }

    turnCurrent += (turnTarget - turnCurrent) * 0.14;
    const maxHeading =
      mapId === 'desert-drift'
        ? 1.04
        : mapId === 'coastal-city'
          ? 0.42
          : mapId === 'zigzag-drag'
            ? 0.72
            : 0.88;
    if (heading > maxHeading && turnCurrent > 0) turnCurrent *= -0.5;
    if (heading < -maxHeading && turnCurrent < 0) turnCurrent *= -0.5;

    heading += turnCurrent * segmentStep;
    heading = Math.max(-maxHeading - 0.1, Math.min(maxHeading + 0.1, heading));

    if (mapId === 'zigzag-drag') {
      y = Math.sin(s * 0.0019) * 14 + Math.sin(s * 0.0051) * 5.2;
    } else if (mapId === 'desert-drift') {
      y = Math.sin(s * 0.0042) * 7.5 + Math.cos(s * 0.011) * 2.4;
    } else if (mapId === 'coastal-city') {
      // Gentle coastal elevation along the promenade
      y = 2.0 + Math.sin(s * 0.0021) * 1.4;
    } else if (mapId === 'open-nature') {
      y = Math.sin(s * 0.0024) * 8.5 + Math.cos(s * 0.0072) * 3.2;
    } else {
      y = Math.sin(s * 0.0028) * 9.0 + Math.sin(s * 0.0086) * 3.1;
    }

    const startFade = Math.min(1, s / 160);
    if (mapId === 'coastal-city') {
      y = 2.0 + (y - 2.0) * startFade;
    } else {
      y *= startFade * startFade;
    }

    const tx = Math.sin(heading);
    const tz = Math.cos(heading);
    const nx = Math.cos(heading);
    const nz = -Math.sin(heading);

    const hasPuddle =
      spec.hasPuddles && s > 160 && s < spec.lengthMeters - 160 && rng() < 0.15;
    const hasIntersection =
      spec.hasCity && i > 18 && i < count - 20 && i % 26 === 0;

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
      hasIntersection,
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
  lateralOffset: number;
  roadY: number;
  progress: number;
  distanceMeters: number;
  surface: SurfaceType;
  isOffRoad: boolean;
}

export function queryTrackAt(
  track: TrackData,
  x: number,
  z: number,
  hintIndex: number
): ClosestTrackResult {
  const { samples, totalLength, spec } = track;
  const maxIdx = samples.length - 1;
  const searchRadius = 32;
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

  if (bestDistSq > 1600) {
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
  const absLat = Math.abs(lateralOffset);
  let surface: SurfaceType = spec.surface;
  let isOffRoad = false;

  if (spec.id === 'coastal-city') {
    if (lateralOffset > halfRoad + 14) {
      surface = lateralOffset > halfRoad + 56 ? 'water' : 'sand';
      isOffRoad = true;
    } else if (absLat > halfRoad + 1.0) {
      surface = absLat < halfRoad + 10 ? 'concrete' : 'grass';
      isOffRoad = true;
    }
  } else if (spec.id === 'desert-drift') {
    if (absLat > halfRoad + 1.2) {
      surface = 'desert-sand';
      isOffRoad = true;
    }
  } else if (spec.id === 'open-nature') {
    if (lateralOffset < -46 && lateralOffset > -68) {
      surface = 'water';
      isOffRoad = true;
    } else if (absLat > halfRoad + 1.0) {
      surface = 'grass';
      isOffRoad = true;
    } else if (base.hasPuddle && absLat < halfRoad * 0.72) {
      surface = 'puddle';
    }
  } else if (absLat > halfRoad + 1.2) {
    surface = 'grass';
    isOffRoad = true;
  } else if (base.hasPuddle && absLat < halfRoad * 0.72) {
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
    isOffRoad,
  };
}

/**
 * Sample terrain height across the entire drivable off-road region (road + grass + dunes + beach + river).
 */
export function sampleTerrainHeight(
  track: TrackData,
  roadY: number,
  lateralSigned: number,
  x: number,
  z: number
): number {
  const halfRoad = track.spec.roadWidth * 0.5;
  const lateralAbs = Math.abs(lateralSigned);
  if (lateralAbs <= halfRoad + 1.5) return roadY;

  const edge = lateralAbs - (halfRoad + 1.5);
  const blend = Math.min(1, edge / 26);
  const smoothBlend = blend * blend * (3 - 2 * blend);

  if (track.spec.id === 'coastal-city') {
    // +side slopes gently down to sandy beach and ocean! -side is flat city avenue / park!
    if (lateralSigned > 0) {
      if (lateralSigned < halfRoad + 11) return roadY; // promenade sidewalk
      const beachT = Math.min(1, (lateralSigned - (halfRoad + 11)) / 42);
      return roadY * (1 - beachT * 1.15);
    }
    return roadY + smoothBlend * 0.08;
  }

  if (track.spec.id === 'desert-drift') {
    // Drivable rolling sand dunes on both sides
    const dune =
      (Math.sin(x * 0.025 + z * 0.017) * 0.5 + 0.5) * 11 +
      Math.cos(x * 0.012 - z * 0.021) * 4;
    const outerRise = Math.max(0, edge - 88) * 0.36;
    return roadY + smoothBlend * dune + outerRise;
  }

  if (track.spec.id === 'open-nature') {
    // Shallow drivable river channel on the left side (-46 to -68)
    if (lateralSigned < -38 && lateralSigned > -76) {
      const distFromRiver = Math.abs(lateralSigned + 57);
      const carve = Math.max(0, 1 - distFromRiver / 16);
      return roadY - carve * 1.35;
    }
    const meadow =
      Math.sin(x * 0.016) * Math.cos(z * 0.014) * 5.2 +
      Math.sin(x * 0.042 + z * 0.036) * 1.4;
    const outerRise = Math.max(0, edge - 92) * 0.28;
    return roadY + smoothBlend * meadow + outerRise;
  }

  if (track.spec.id === 'green-monsoon') {
    const hill =
      (Math.sin(x * 0.021) * Math.cos(z * 0.019) + 0.45) * 7.2 +
      Math.sin(x * 0.05 + z * 0.04) * 1.5;
    const outerRise = Math.max(0, edge - 88) * 0.3;
    return roadY + smoothBlend * hill + outerRise;
  }

  // Zigzag Drag gentle drivable valley meadows rising only at distant mountain ridges
  const valley =
    Math.sin(x * 0.014 + z * 0.011) * 5.0 +
    Math.cos(z * 0.026) * 2.0 +
    Math.max(0, edge - 82) * 0.35;
  return roadY + smoothBlend * valley;
}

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
