import type {
  ControlButtonLayout,
  GameSettings,
  GraphicsPresetConfig,
  GraphicsPresetId,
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
    drawDistance: 280,
    vegetationDensity: 0.22,
    particleQuality: 0.25,
    reflectionIntensity: 0.25,
    exposure: 1.0,
    antialiasPreferred: false,
    postContrast: 1.0,
    postSaturation: 1.0,
    fogMultiplier: 1.55,
    rainDensity: 0.2,
  },
  {
    id: 'smooth',
    label: 'Smooth',
    description: 'Stable frame rates with clean low-detail visuals',
    pixelRatioScale: 0.78,
    shadows: false,
    shadowMapSize: 512,
    drawDistance: 380,
    vegetationDensity: 0.38,
    particleQuality: 0.42,
    reflectionIntensity: 0.4,
    exposure: 1.04,
    antialiasPreferred: false,
    postContrast: 1.02,
    postSaturation: 1.03,
    fogMultiplier: 1.32,
    rainDensity: 0.38,
  },
  {
    id: 'balanced',
    label: 'Balanced',
    description: 'Recommended mix of visual detail and smoothness',
    pixelRatioScale: 0.92,
    shadows: true,
    shadowMapSize: 512,
    drawDistance: 520,
    vegetationDensity: 0.58,
    particleQuality: 0.62,
    reflectionIntensity: 0.65,
    exposure: 1.08,
    antialiasPreferred: true,
    postContrast: 1.04,
    postSaturation: 1.06,
    fogMultiplier: 1.12,
    rainDensity: 0.6,
  },
  {
    id: 'high',
    label: 'High',
    description: 'Crisp shadows, richer foliage and sharper reflections',
    pixelRatioScale: 1.0,
    shadows: true,
    shadowMapSize: 1024,
    drawDistance: 680,
    vegetationDensity: 0.75,
    particleQuality: 0.8,
    reflectionIntensity: 0.88,
    exposure: 1.1,
    antialiasPreferred: true,
    postContrast: 1.06,
    postSaturation: 1.08,
    fogMultiplier: 0.95,
    rainDensity: 0.8,
  },
  {
    id: 'ultra',
    label: 'Ultra',
    description: 'Maximum foliage, extended sightlines and rich particles',
    pixelRatioScale: 1.15,
    shadows: true,
    shadowMapSize: 1024,
    drawDistance: 840,
    vegetationDensity: 0.92,
    particleQuality: 0.92,
    reflectionIntensity: 1.05,
    exposure: 1.13,
    antialiasPreferred: true,
    postContrast: 1.08,
    postSaturation: 1.12,
    fogMultiplier: 0.82,
    rainDensity: 0.92,
  },
  {
    id: 'hd',
    label: 'HD',
    description: 'High-resolution clarity with deep lighting contrast',
    pixelRatioScale: 1.35,
    shadows: true,
    shadowMapSize: 2048,
    drawDistance: 980,
    vegetationDensity: 1.0,
    particleQuality: 1.0,
    reflectionIntensity: 1.18,
    exposure: 1.15,
    antialiasPreferred: true,
    postContrast: 1.1,
    postSaturation: 1.14,
    fogMultiplier: 0.75,
    rainDensity: 1.0,
  },
  {
    id: 'hdr',
    label: 'HDR',
    description: 'Cinema-grade dynamic range, vivid reflections & tone curve',
    pixelRatioScale: 1.5,
    shadows: true,
    shadowMapSize: 2048,
    drawDistance: 1120,
    vegetationDensity: 1.0,
    particleQuality: 1.0,
    reflectionIntensity: 1.35,
    exposure: 1.22,
    antialiasPreferred: true,
    postContrast: 1.16,
    postSaturation: 1.2,
    fogMultiplier: 0.68,
    rainDensity: 1.0,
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
  return {
    graphicsPreset: 'balanced',
    fpsLimit: 60,
    motionBlur: false,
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
  settings: 'ehr_settings_v1',
  profile: 'ehr_profile_v1',
  records: 'ehr_records_v1',
  selectedCar: 'ehr_selected_car_v1',
  selectedMap: 'ehr_selected_map_v1',
};

export function loadSettings(): GameSettings {
  const defaults = createDefaultSettings();
  try {
    const raw = localStorage.getItem(KEYS.settings);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    return {
      ...defaults,
      ...parsed,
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
    // Ignore storage quota failures
  }
}

export function loadProfile(): PlayerProfile {
  const defaults = createDefaultProfile();
  try {
    const raw = localStorage.getItem(KEYS.profile);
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
    // Ignore storage quota failures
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
    // Ignore storage quota failures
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
