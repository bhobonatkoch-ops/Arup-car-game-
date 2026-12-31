export type CarId =
  | 'lamborghini'
  | 'bmw'
  | 'toyota'
  | 'bugatti'
  | 'koenigsegg'
  | 'dodge';

export type MapId =
  | 'zigzag-drag'
  | 'desert-drift'
  | 'green-monsoon'
  | 'coastal-city'
  | 'open-nature';

export type GraphicsPresetId =
  | 'super-smooth'
  | 'smooth'
  | 'balanced'
  | 'high'
  | 'ultra'
  | 'hd'
  | 'hdr';

export type FpsLimit = 30 | 60;

export type ReflectionQuality = 'low' | 'medium' | 'high' | 'ultra';

export type AppScreen =
  | 'lobby'
  | 'cars'
  | 'maps'
  | 'settings'
  | 'multiplayer'
  | 'loading'
  | 'racing';

export type RacePhase = 'countdown' | 'playing' | 'paused' | 'finished';

export type SurfaceType =
  | 'asphalt'
  | 'desert-sand'
  | 'mud'
  | 'puddle'
  | 'grass'
  | 'concrete'
  | 'water'
  | 'sand'
  | 'offroad';

export type TransmissionMode = 'manual' | 'assisted';

export type DrivingMode = 'manual' | 'assisted';

export type CameraMode = 'chase' | 'far' | 'hood';

export interface WorldCollider {
  x: number;
  z: number;
  radius: number;
  kind: 'tree' | 'building' | 'rock' | 'pole';
}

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
  grip: number;
  driftFactor: number;
  steerResponse: number;
  suspensionStiffness: number;
  massFactor: number;
  aeroStability: number;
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
  glbUrl?: string;
  modelStatus?: 'uploaded-glb' | 'procedural' | 'pending-upload';
  modelNote?: string;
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
  hasGrass: boolean;
  hasRain: boolean;
  hasDust: boolean;
  hasPuddles: boolean;
  hasOcean: boolean;
  hasCity: boolean;
  hasRiver: boolean;
  difficulty: 'Easy' | 'Medium' | 'Hard' | 'Extreme';
  gradeContrast: number;
  gradeSaturation: number;
  gradeBrightness: number;
}

export interface GraphicsPresetConfig {
  id: GraphicsPresetId;
  label: string;
  description: string;
  pixelRatioScale: number;
  shadows: boolean;
  shadowMapSize: number;
  drawDistance: number;
  vegetationDensity: number;
  grassDensity: number;
  particleQuality: number;
  reflectionIntensity: number;
  exposure: number;
  antialiasPreferred: boolean;
  postContrast: number;
  postSaturation: number;
  fogMultiplier: number;
  rainDensity: number;
  enableNormalMaps: boolean;
  enableRoughnessMaps: boolean;
  enableAo: boolean;
  enableHdriSky: boolean;
  enableVolumetricRays: boolean;
  enableColorGrading: boolean;
  enableSubsurface: boolean;
  enableWindGrass: boolean;
  enableDetailedTrees: boolean;
  enablePlanarReflections: boolean;
  enableAmbientDust: boolean;
  textureSize: 256 | 512 | 1024;
}

export interface HdrReflectionSettings {
  hdrEnabled: boolean;
  screenSpaceReflections: boolean;
  envReflections: boolean;
  carBodyReflections: boolean;
  glassReflections: boolean;
  waterReflections: boolean;
  reflectionQuality: ReflectionQuality;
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
  sensitivity: number;
  followSpeed: number;
  distance: number;
  height: number;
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
  x: number;
  y: number;
  size: number;
  opacity: number;
}

export interface PlayerProfile {
  name: string;
  avatarColor: string;
  googleConnected: boolean;
  googleEmail: string | null;
  googlePicture: string | null;
  totalDistanceKm: number;
  bestDriftScore: number;
  racesCompleted: number;
}

export interface GameSettings {
  graphicsPreset: GraphicsPresetId;
  fpsLimit: FpsLimit;
  motionBlur: boolean;
  hdrReflections: HdrReflectionSettings;
  audio: AudioSettings;
  camera: CameraSettings;
  gameplay: GameplaySettings;
  controls: Record<ControlButtonLayout['id'], ControlButtonLayout>;
}

export interface DamageState {
  frontBumper: number;
  bonnet: number;
  frontPanels: number;
  windows: number;
  total: number;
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
  heading: number;
  angularVelocity: number;
  steerAngle: number;
  visualSteer: number;
  gear: number;
  rpm: number;
  shiftTimer: number;
  throttle: number;
  brake: number;
  handbrake: number;
  nitro: number;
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
  trackProgress: number;
  lateralOffset: number;
  trackIndex: number;
  surface: SurfaceType;
  isOffRoad: boolean;
  isBrakingLights: boolean;
  isReversingLights: boolean;
  damage: DamageState;
  collisionImpulse: number;
  collisionCooldown: number;
  startupTimer: number;
  exhaustFlare: number;
  engineOn: boolean;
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
  isOffRoad: boolean;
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
  engineOn: boolean;
  modelLoading?: boolean;
}

export interface LocalPeerState {
  id: string;
  name: string;
  carId: CarId;
  x: number;
  y: number;
  z: number;
  vx?: number;
  vz?: number;
  heading: number;
  pitch?: number;
  roll?: number;
  steerAngle?: number;
  speedKmh: number;
  brakeLights?: boolean;
  nitroActive?: boolean;
  updatedAt: number;
}

export interface MultiplayerRoomPlayer {
  id: string;
  name: string;
  carId: CarId;
  isHost: boolean;
  ready: boolean;
  connected?: boolean;
  gridSlot?: number;
}

export interface MultiplayerRoomInfo {
  code: string;
  hostId?: string;
  hostName: string;
  mapId: MapId;
  maxPlayers?: number;
  players: MultiplayerRoomPlayer[];
  inRace: boolean;
  raceSeq?: number;
}
