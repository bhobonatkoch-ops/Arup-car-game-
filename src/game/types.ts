export type CarId =
  | 'lamborghini'
  | 'bmw'
  | 'toyota'
  | 'bugatti'
  | 'koenigsegg'
  | 'dodge';

export type MapId = 'zigzag-drag' | 'desert-drift' | 'green-monsoon';

export type GraphicsPresetId =
  | 'super-smooth'
  | 'smooth'
  | 'balanced'
  | 'high'
  | 'ultra'
  | 'hd'
  | 'hdr';

export type FpsLimit = 30 | 60;

export type AppScreen =
  | 'lobby'
  | 'cars'
  | 'maps'
  | 'settings'
  | 'multiplayer'
  | 'loading'
  | 'racing';

export type RacePhase = 'countdown' | 'playing' | 'paused' | 'finished';

export type SurfaceType = 'asphalt' | 'desert-sand' | 'mud' | 'puddle' | 'offroad';

export type TransmissionMode = 'manual' | 'assisted';

export type DrivingMode = 'manual' | 'assisted';

export type CameraMode = 'chase' | 'far' | 'hood';

export interface EngineSoundProfile {
  baseFreq: number;
  maxFreq: number;
  cylinders: number;
  waveA: OscillatorType;
  waveB: OscillatorType;
  harmonicRatio: number;
  exhaustGrit: number;
  turboWhine: number;
  idleRumble: number;
  shiftPop: number;
}

export interface CarHandlingSpec {
  grip: number; // Lateral traction multiplier (0.85 - 1.25)
  driftFactor: number; // Ease of initiating drift (0.85 - 1.35)
  steerResponse: number; // Steering angular agility (0.9 - 1.3)
  suspensionStiffness: number; // Body pitch/roll damping
  massFactor: number; // Inertia feel during braking/collisions
  aeroStability: number; // High-speed stability > 300 km/h
}

export interface CarSpec {
  id: CarId;
  brand: string;
  model: string;
  tagline: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  caliperColor: string;
  interiorColor: string;
  wheelStyle: 'y-spoke' | 'mesh' | 'five-spoke' | 'aero-disc' | 'carbon-blade' | 'muscle-deep';
  engineLayout: string;
  maxSpeedKmh: number;
  zeroToHundredSec: number;
  redlineRpm: number;
  idleRpm: number;
  handling: CarHandlingSpec;
  sound: EngineSoundProfile;
  statBars: {
    topSpeed: number;
    acceleration: number;
    handling: number;
    drift: number;
    braking: number;
  };
  width: number;
  length: number;
  height: number;
  wheelBase: number;
  wheelRadius: number;
}

export interface MapSpec {
  id: MapId;
  name: string;
  shortName: string;
  lengthMeters: number;
  lengthLabel: string;
  surface: SurfaceType;
  surfaceLabel: string;
  environmentLabel: string;
  description: string;
  accentColor: string;
  skyTop: string;
  skyHorizon: string;
  fogColor: string;
  fogDensity: number;
  roadWidth: number;
  sunColor: string;
  sunIntensity: number;
  hemiSky: string;
  hemiGround: string;
  hasTrees: boolean;
  hasRain: boolean;
  hasDust: boolean;
  hasPuddles: boolean;
  difficulty: 'Medium' | 'Hard' | 'Extreme';
}

export interface GraphicsPresetConfig {
  id: GraphicsPresetId;
  label: string;
  description: string;
  pixelRatioScale: number;
  shadows: boolean;
  shadowMapSize: number;
  drawDistance: number;
  vegetationDensity: number; // 0.15 - 1.0
  particleQuality: number; // 0.25 - 1.0
  reflectionIntensity: number; // 0.2 - 1.35
  exposure: number;
  antialiasPreferred: boolean;
  postContrast: number;
  postSaturation: number;
  fogMultiplier: number;
  rainDensity: number;
}

export interface AudioSettings {
  master: number;
  engine: number;
  environment: number;
  effects: number;
  music: number;
  muted: boolean;
}

export interface CameraSettings {
  sensitivity: number; // 0.3 - 2.0
  followSpeed: number; // 0.4 - 2.0
  distance: number; // 5.5 - 11
  height: number; // 1.8 - 4.5
}

export interface GameplaySettings {
  drivingMode: DrivingMode;
  transmission: TransmissionMode;
  vibration: boolean;
  autoCenterCamera: boolean;
  showMinimap: boolean;
}

export interface ControlButtonLayout {
  id:
    | 'left'
    | 'right'
    | 'accel'
    | 'brake'
    | 'reverse'
    | 'handbrake'
    | 'gearUp'
    | 'gearDown'
    | 'nitro';
  label: string;
  x: number; // percentage of viewport width (0 - 100)
  y: number; // percentage of viewport height (0 - 100)
  size: number; // scale multiplier (0.7 - 1.5)
  opacity: number; // 0.25 - 1.0
}

export interface PlayerProfile {
  name: string;
  avatarColor: string;
  googleConnected: boolean;
  googleEmail: string | null;
  totalDistanceKm: number;
  bestDriftScore: number;
  racesCompleted: number;
}

export interface GameSettings {
  graphicsPreset: GraphicsPresetId;
  fpsLimit: FpsLimit;
  motionBlur: boolean;
  audio: AudioSettings;
  camera: CameraSettings;
  gameplay: GameplaySettings;
  controls: Record<ControlButtonLayout['id'], ControlButtonLayout>;
}

export interface DamageState {
  frontBumper: number; // 0..1
  bonnet: number; // 0..1
  frontPanels: number; // 0..1
  windows: number; // 0..1 (>0.5 cracked, >0.85 shattered)
  total: number; // 0..1
  glassBrokenPlayed: boolean;
}

export interface VehiclePhysicsState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  speedMs: number;
  speedKmh: number;
  displaySpeedKmh: number;
  heading: number; // radians, 0 = +Z
  angularVelocity: number;
  steerAngle: number; // front wheel angle radians
  visualSteer: number; // normalized -1..1
  gear: number; // -1 = R, 0 = N, 1..6 = Gears 1-6
  rpm: number;
  shiftTimer: number;
  throttle: number;
  brake: number;
  handbrake: number;
  nitro: number; // 0..100
  nitroActive: boolean;
  isDrifting: boolean;
  driftAngle: number;
  driftScore: number;
  driftCombo: number;
  driftBankTimer: number;
  activeDriftPoints: number;
  wheelSpin: number;
  suspensionBounce: number;
  suspensionVelocity: number;
  bodyPitch: number;
  bodyRoll: number;
  distanceTraveled: number;
  trackProgress: number; // 0..1
  lateralOffset: number; // distance from road centerline
  trackIndex: number;
  surface: SurfaceType;
  isBrakingLights: boolean;
  isReversingLights: boolean;
  damage: DamageState;
  collisionImpulse: number;
  collisionCooldown: number;
  startupTimer: number; // ignition sequence timer (s)
  exhaustFlare: number; // 0..1
}

export interface InputState {
  left: boolean;
  right: boolean;
  accel: boolean;
  brake: boolean;
  reverse: boolean;
  handbrake: boolean;
  nitro: boolean;
  shiftUpQueued: boolean;
  shiftDownQueued: boolean;
}

export interface RaceRecords {
  bestTimes: Partial<Record<MapId, number>>;
  bestDrifts: Partial<Record<MapId, number>>;
}

export interface HudSnapshot {
  speedKmh: number;
  rpm: number;
  redlineRpm: number;
  gear: number;
  nitro: number;
  nitroActive: boolean;
  progress: number;
  distanceMeters: number;
  totalLengthMeters: number;
  elapsedSec: number;
  driftScore: number;
  activeDriftPoints: number;
  driftCombo: number;
  isDrifting: boolean;
  damageTotal: number;
  damageWindows: number;
  surface: SurfaceType;
  countdown: number;
  cameraMode: CameraMode;
  wrongWay: boolean;
  fpsEstimate: number;
  carX: number;
  carZ: number;
  carHeading: number;
}

export interface LocalPeerState {
  id: string;
  name: string;
  carId: CarId;
  x: number;
  y: number;
  z: number;
  heading: number;
  speedKmh: number;
  updatedAt: number;
}

export interface MultiplayerRoomInfo {
  code: string;
  hostName: string;
  mapId: MapId;
  players: Array<{
    id: string;
    name: string;
    carId: CarId;
    isHost: boolean;
    ready: boolean;
  }>;
  inRace: boolean;
}
