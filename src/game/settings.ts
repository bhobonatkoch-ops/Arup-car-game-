import type {
  ControlButtonLayout,
  GameSettings,
  GraphicsPresetConfig,
  GraphicsPresetId,
  HdrReflectionSettings,
  PlayerProfile,
  RaceRecords,
} from './types';

export const GRAPHICS_PRESETS: GraphicsPresetConfig[] = [
  {
    id: 'super-smooth',
    label: 'Super Smooth',
    description: 'Lowest cost for Realme C11 & entry-level phones',
    pixelRatioScale: 0.65,
    shadows: false,
    shadowMapSize: 256,
    drawDistance: 320,
    vegetationDensity: 0.25,
    grassDensity: 0.18,
    particleQuality: 0.25,
    reflectionIntensity: 0.28,
    exposure: 1.0,
    antialiasPreferred: false,
    postContrast: 1.0,
    postSaturation: 1.0,
    fogMultiplier: 1.4,
    rainDensity: 0.2,
    enableNormalMaps: false,
    enableRoughnessMaps: false,
    enableAo: false,
    enableHdriSky: false,
    enableVolumetricRays: false,
    enableColorGrading: false,
    enableSubsurface: false,
    enableWindGrass: false,
    enableDetailedTrees: false,
    enablePlanarReflections: false,
    enableAmbientDust: false,
    textureSize: 256,
  },
  {
    id: 'smooth',
    label: 'Smooth',
    description: 'Stable frame rates with clean grass & lighting',
    pixelRatioScale: 0.78,
    shadows: false,
    shadowMapSize: 512,
    drawDistance: 430,
    vegetationDensity: 0.42,
    grassDensity: 0.35,
    particleQuality: 0.45,
    reflectionIntensity: 0.45,
    exposure: 1.03,
    antialiasPreferred: false,
    postContrast: 1.02,
    postSaturation: 1.03,
    fogMultiplier: 1.24,
    rainDensity: 0.4,
    enableNormalMaps: false,
    enableRoughnessMaps: false,
    enableAo: false,
    enableHdriSky: false,
    enableVolumetricRays: false,
    enableColorGrading: false,
    enableSubsurface: false,
    enableWindGrass: false,
    enableDetailedTrees: false,
    enablePlanarReflections: false,
    enableAmbientDust: false,
    textureSize: 256,
  },
  {
    id: 'balanced',
    label: 'Balanced',
    description: 'Recommended mix of shadows, AO & smooth FPS',
    pixelRatioScale: 0.94,
    shadows: true,
    shadowMapSize: 1024,
    drawDistance: 580,
    vegetationDensity: 0.64,
    grassDensity: 0.58,
    particleQuality: 0.66,
    reflectionIntensity: 0.78,
    exposure: 1.06,
    antialiasPreferred: true,
    postContrast: 1.03,
    postSaturation: 1.04,
    fogMultiplier: 1.05,
    rainDensity: 0.65,
    enableNormalMaps: false,
    enableRoughnessMaps: true,
    enableAo: true,
    enableHdriSky: false,
    enableVolumetricRays: false,
    enableColorGrading: false,
    enableSubsurface: false,
    enableWindGrass: true,
    enableDetailedTrees: false,
    enablePlanarReflections: false,
    enableAmbientDust: false,
    textureSize: 512,
  },
  {
    id: 'high',
    label: 'High',
    description: 'Full cinematic PBR, HDRI sky, god rays & branching trees',
    pixelRatioScale: 1.04,
    shadows: true,
    shadowMapSize: 1024,
    drawDistance: 780,
    vegetationDensity: 0.85,
    grassDensity: 0.82,
    particleQuality: 0.88,
    reflectionIntensity: 1.05,
    exposure: 1.08,
    antialiasPreferred: true,
    postContrast: 1.07,
    postSaturation: 1.08,
    fogMultiplier: 0.82,
    rainDensity: 0.85,
    enableNormalMaps: true,
    enableRoughnessMaps: true,
    enableAo: true,
    enableHdriSky: true,
    enableVolumetricRays: true,
    enableColorGrading: true,
    enableSubsurface: true,
    enableWindGrass: true,
    enableDetailedTrees: true,
    enablePlanarReflections: true,
    enableAmbientDust: true,
    textureSize: 512,
  },
  {
    id: 'ultra',
    label: 'Ultra',
    description: 'Dense branching forests, sharp shadows & rich reflections',
    pixelRatioScale: 1.18,
    shadows: true,
    shadowMapSize: 2048,
    drawDistance: 960,
    vegetationDensity: 0.96,
    grassDensity: 0.95,
    particleQuality: 0.96,
    reflectionIntensity: 1.18,
    exposure: 1.1,
    antialiasPreferred: true,
    postContrast: 1.09,
    postSaturation: 1.1,
    fogMultiplier: 0.72,
    rainDensity: 0.95,
    enableNormalMaps: true,
    enableRoughnessMaps: true,
    enableAo: true,
    enableHdriSky: true,
    enableVolumetricRays: true,
    enableColorGrading: true,
    enableSubsurface: true,
    enableWindGrass: true,
    enableDetailedTrees: true,
    enablePlanarReflections: true,
    enableAmbientDust: true,
    textureSize: 512,
  },
  {
    id: 'hd',
    label: 'HD',
    description: 'High-resolution 1K textures with crisp cinematic lighting',
    pixelRatioScale: 1.32,
    shadows: true,
    shadowMapSize: 2048,
    drawDistance: 1080,
    vegetationDensity: 1.0,
    grassDensity: 1.0,
    particleQuality: 1.0,
    reflectionIntensity: 1.28,
    exposure: 1.12,
    antialiasPreferred: true,
    postContrast: 1.1,
    postSaturation: 1.12,
    fogMultiplier: 0.68,
    rainDensity: 1.0,
    enableNormalMaps: true,
    enableRoughnessMaps: true,
    enableAo: true,
    enableHdriSky: true,
    enableVolumetricRays: true,
    enableColorGrading: true,
    enableSubsurface: true,
    enableWindGrass: true,
    enableDetailedTrees: true,
    enablePlanarReflections: true,
    enableAmbientDust: true,
    textureSize: 1024,
  },
  {
    id: 'hdr',
    label: 'HDR',
    description: 'Cinema dynamic range, full planar reflections & vivid grading',
    pixelRatioScale: 1.48,
    shadows: true,
    shadowMapSize: 2048,
    drawDistance: 1220,
    vegetationDensity: 1.0,
    grassDensity: 1.0,
    particleQuality: 1.0,
    reflectionIntensity: 1.42,
    exposure: 1.18,
    antialiasPreferred: true,
    postContrast: 1.12,
    postSaturation: 1.14,
    fogMultiplier: 0.6,
    rainDensity: 1.0,
    enableNormalMaps: true,
    enableRoughnessMaps: true,
    enableAo: true,
    enableHdriSky: true,
    enableVolumetricRays: true,
    enableColorGrading: true,
    enableSubsurface: true,
    enableWindGrass: true,
    enableDetailedTrees: true,
    enablePlanarReflections: true,
    enableAmbientDust: true,
    textureSize: 1024,
  },
];

export const GRAPHICS_PRESET_MAP: Record<GraphicsPresetId, GraphicsPresetConfig> =
  GRAPHICS_PRESETS.reduce(
    (acc, preset) => {
      acc[preset.id] = preset;
      return acc;
    },
    {} as Record<GraphicsPresetId, GraphicsPresetConfig>
  );

export function isLowEndDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const cores = navigator.hardwareConcurrency || 4;
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory || 4;
  const isMobile = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
  return mem <= 3 || (isMobile && cores <= 4);
}

export function detectHardwareCapabilities(): {
  lowEnd: boolean;
  supportsHdr: boolean;
  supportsSsr: boolean;
  summary: string;
} {
  const lowEnd = isLowEndDevice();
  const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4;
  const mem =
    typeof navigator !== 'undefined'
      ? (navigator as Navigator & { deviceMemory?: number }).deviceMemory || 4
      : 4;
  return {
    lowEnd,
    supportsHdr: !lowEnd,
    supportsSsr: !lowEnd && cores >= 4,
    summary: lowEnd
      ? `Low-memory mobile profile (${cores} cores, ~${mem} GB) — HDR & SSR default off`
      : `Standard/High profile (${cores} cores, ~${mem} GB) — Hardware-aware reflections ready`,
  };
}

export function createDefaultHdrReflections(): HdrReflectionSettings {
  const lowEnd = isLowEndDevice();
  return {
    hdrEnabled: false, // Never enabled by default on low-end (or silently costly)
    screenSpaceReflections: !lowEnd,
    envReflections: true,
    carBodyReflections: true,
    glassReflections: true,
    waterReflections: !lowEnd,
    reflectionQuality: lowEnd ? 'low' : 'medium',
  };
}

export function createDefaultControls(): Record<
  ControlButtonLayout['id'],
  ControlButtonLayout
> {
  return {
    left: { id: 'left', label: 'Left', x: 8, y: 81, size: 1.05, opacity: 0.78 },
    right: { id: 'right', label: 'Right', x: 19, y: 81, size: 1.05, opacity: 0.78 },
    gearDown: { id: 'gearDown', label: 'G-', x: 8, y: 63, size: 0.85, opacity: 0.76 },
    gearUp: { id: 'gearUp', label: 'G+', x: 18, y: 63, size: 0.85, opacity: 0.76 },
    accel: { id: 'accel', label: 'Gas', x: 91, y: 78, size: 1.2, opacity: 0.84 },
    brake: { id: 'brake', label: 'Brake', x: 78, y: 82, size: 1.0, opacity: 0.8 },
    reverse: { id: 'reverse', label: 'Rev', x: 68, y: 84, size: 0.82, opacity: 0.72 },
    handbrake: { id: 'handbrake', label: 'Drift', x: 81, y: 63, size: 0.9, opacity: 0.78 },
    nitro: { id: 'nitro', label: 'Nitro', x: 92, y: 58, size: 0.88, opacity: 0.82 },
  };
}

export function createDefaultSettings(): GameSettings {
  const lowEnd = isLowEndDevice();
  return {
    graphicsPreset: lowEnd ? 'super-smooth' : 'balanced',
    fpsLimit: lowEnd ? 30 : 60,
    motionBlur: false,
    hdrReflections: createDefaultHdrReflections(),
    audio: {
      master: 0.85,
      engine: 0.9,
      environment: 0.6,
      effects: 0.85,
      music: 0.35,
      muted: false,
    },
    camera: {
      sensitivity: 1.0,
      followSpeed: 1.0,
      distance: 7.4,
      height: 2.55,
    },
    gameplay: {
      drivingMode: 'assisted',
      transmission: 'manual',
      vibration: true,
      autoCenterCamera: true,
      showMinimap: true,
    },
    controls: createDefaultControls(),
  };
}

export function createDefaultProfile(): PlayerProfile {
  return {
    name: 'Horizon Driver',
    avatarColor: '#f59e0b',
    googleConnected: false,
    googleEmail: null,
    googlePicture: null,
    totalDistanceKm: 0,
    bestDriftScore: 0,
    racesCompleted: 0,
  };
}

export function recommendGraphicsPreset(): GraphicsPresetId {
  if (typeof navigator === 'undefined') return 'balanced';
  const cores = navigator.hardwareConcurrency || 4;
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory || 4;
  const isMobile = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);

  if (mem <= 2 || (isMobile && cores <= 4)) return 'super-smooth';
  if (mem <= 3 || isMobile) return 'smooth';
  if (cores >= 8 && mem >= 8) return 'high';
  return 'balanced';
}

const KEYS = {
  settings: 'ehr_settings_v2',
  profile: 'ehr_profile_v2',
  records: 'ehr_records_v1',
  selectedCar: 'ehr_selected_car_v1',
  selectedMap: 'ehr_selected_map_v1',
};

export function loadSettings(): GameSettings {
  const defaults = createDefaultSettings();
  try {
    const raw = localStorage.getItem(KEYS.settings) || localStorage.getItem('ehr_settings_v1');
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    return {
      ...defaults,
      ...parsed,
      hdrReflections: {
        ...defaults.hdrReflections,
        ...(parsed.hdrReflections || {}),
      },
      audio: { ...defaults.audio, ...(parsed.audio || {}) },
      camera: { ...defaults.camera, ...(parsed.camera || {}) },
      gameplay: { ...defaults.gameplay, ...(parsed.gameplay || {}) },
      controls: { ...defaults.controls, ...(parsed.controls || {}) },
    };
  } catch {
    return defaults;
  }
}

export function saveSettings(settings: GameSettings): void {
  try {
    localStorage.setItem(KEYS.settings, JSON.stringify(settings));
  } catch {
    // Ignore storage errors
  }
}

export function loadProfile(): PlayerProfile {
  const defaults = createDefaultProfile();
  try {
    const raw = localStorage.getItem(KEYS.profile) || localStorage.getItem('ehr_profile_v1');
    if (!raw) return defaults;
    return { ...defaults, ...(JSON.parse(raw) as Partial<PlayerProfile>) };
  } catch {
    return defaults;
  }
}

export function saveProfile(profile: PlayerProfile): void {
  try {
    localStorage.setItem(KEYS.profile, JSON.stringify(profile));
  } catch {
    // Ignore storage errors
  }
}

export function loadRecords(): RaceRecords {
  try {
    const raw = localStorage.getItem(KEYS.records);
    if (!raw) return { bestTimes: {}, bestDrifts: {} };
    return {
      bestTimes: {},
      bestDrifts: {},
      ...(JSON.parse(raw) as Partial<RaceRecords>),
    };
  } catch {
    return { bestTimes: {}, bestDrifts: {} };
  }
}

export function saveRecords(records: RaceRecords): void {
  try {
    localStorage.setItem(KEYS.records, JSON.stringify(records));
  } catch {
    // Ignore storage errors
  }
}

export function loadSelection(): { carId: string; mapId: string } {
  try {
    return {
      carId: localStorage.getItem(KEYS.selectedCar) || 'lamborghini',
      mapId: localStorage.getItem(KEYS.selectedMap) || 'zigzag-drag',
    };
  } catch {
    return { carId: 'lamborghini', mapId: 'zigzag-drag' };
  }
}

export function saveSelection(carId: string, mapId: string): void {
  try {
    localStorage.setItem(KEYS.selectedCar, carId);
    localStorage.setItem(KEYS.selectedMap, mapId);
  } catch {
    // Ignore storage errors
  }
}
