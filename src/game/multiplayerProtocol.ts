import type { CarId, LocalPeerState, MapId } from './types';

export const MAX_ROOM_PLAYERS = 8;
export const ROOM_CODE_LENGTH = 4;
export const ROOM_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const PEER_STALE_TIMEOUT_MS = 5000;
export const SERVER_HEARTBEAT_INTERVAL_MS = 10000;

export const ALLOWED_CAR_IDS: ReadonlySet<string> = new Set<CarId>([
  'lamborghini',
  'bmw',
  'toyota',
  'bugatti',
  'koenigsegg',
  'dodge',
]);

export const ALLOWED_MAP_IDS: ReadonlySet<string> = new Set<MapId>([
  'zigzag-drag',
  'desert-drift',
  'green-monsoon',
  'coastal-city',
  'open-nature',
]);

export function normalizeRoomCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
}

export function isValidRoomCode(code: string): boolean {
  return /^[A-Z0-9]{4,6}$/.test(code);
}

export function sanitizePlayerName(raw: unknown): string {
  if (typeof raw !== 'string') return 'Driver';
  const cleaned = raw.replace(/[\r\n\t<>]/g, ' ').replace(/\s+/g, ' ').trim();
  return cleaned.slice(0, 24) || 'Driver';
}

export function sanitizeCarId(raw: unknown): CarId {
  return typeof raw === 'string' && ALLOWED_CAR_IDS.has(raw) ? (raw as CarId) : 'lamborghini';
}

export function sanitizeMapId(raw: unknown): MapId {
  return typeof raw === 'string' && ALLOWED_MAP_IDS.has(raw) ? (raw as MapId) : 'zigzag-drag';
}

export function sanitizePlayerId(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
  return cleaned.length >= 4 ? cleaned : '';
}

function clampFinite(val: unknown, min: number, max: number, fallback = 0): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function sanitizePeerState(
  raw: unknown,
  authoritativeId: string,
  fallbackName: string,
  fallbackCarId: CarId,
  nowMs = Date.now()
): LocalPeerState | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  return {
    id: authoritativeId,
    name: sanitizePlayerName(obj.name ?? fallbackName),
    carId: sanitizeCarId(obj.carId ?? fallbackCarId),
    x: clampFinite(obj.x, -50000, 50000, 0),
    y: clampFinite(obj.y, -500, 5000, 0),
    z: clampFinite(obj.z, -50000, 50000, 0),
    vx: clampFinite(obj.vx, -300, 300, 0),
    vz: clampFinite(obj.vz, -300, 300, 0),
    heading: clampFinite(obj.heading, -Math.PI * 100, Math.PI * 100, 0),
    pitch: clampFinite(obj.pitch, -1.2, 1.2, 0),
    roll: clampFinite(obj.roll, -1.2, 1.2, 0),
    steerAngle: clampFinite(obj.steerAngle, -1.2, 1.2, 0),
    speedKmh: clampFinite(obj.speedKmh, 0, 600, 0),
    brakeLights: Boolean(obj.brakeLights),
    nitroActive: Boolean(obj.nitroActive),
    updatedAt: nowMs,
  };
}

/**
 * Shortest-arc angular interpolation so headings wrapping across +/-PI never spin 360°.
 */
export function lerpAngle(current: number, target: number, alpha: number): number {
  let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * alpha;
}

/**
 * Frame-rate independent smooth interpolation with brief dead-reckoning extrapolation.
 */
export function interpolatePeerTransform(
  current: { x: number; y: number; z: number; heading: number; pitch: number; roll: number },
  target: LocalPeerState,
  dtSec: number,
  nowMs: number
): { x: number; y: number; z: number; heading: number; pitch: number; roll: number } {
  const ageSec = Math.max(0, Math.min(0.28, (nowMs - target.updatedAt) / 1000));
  const predX = target.x + (target.vx ?? 0) * ageSec;
  const predZ = target.z + (target.vz ?? 0) * ageSec;

  const alpha = 1 - Math.exp(-12 * Math.max(0.001, Math.min(0.1, dtSec)));
  return {
    x: current.x + (predX - current.x) * alpha,
    y: current.y + (target.y - current.y) * alpha,
    z: current.z + (predZ - current.z) * alpha,
    heading: lerpAngle(current.heading, target.heading, alpha),
    pitch: current.pitch + ((target.pitch ?? 0) - current.pitch) * alpha,
    roll: current.roll + ((target.roll ?? 0) - current.roll) * alpha,
  };
}

/**
 * Clean 2-column staggered grid offsets so players never spawn overlapping inside each other.
 */
export function getMultiplayerGridOffset(slotIndex: number, totalPlayers: number): {
  lateral: number;
  back: number;
} {
  if (totalPlayers <= 1 || slotIndex <= 0) {
    return slotIndex <= 0 && totalPlayers > 1 ? { lateral: -2.4, back: 0 } : { lateral: 0, back: 0 };
  }
  const col = slotIndex % 2;
  const row = Math.floor(slotIndex / 2);
  return {
    lateral: col === 0 ? -2.4 : 2.4,
    back: row * 7.2,
  };
}

/**
 * Validates and converts a user-entered LAN/hotspot host address (e.g. "192.168.43.1:3000"
 * or "http://192.168.1.25:3000") into normalized HTTP base and WebSocket URLs.
 */
export function parseLanServerUrl(raw: string): {
  ok: true;
  httpBase: string;
  wsUrl: string;
  displayHost: string;
} | {
  ok: false;
  error: string;
} {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, error: 'Enter a host IP or URL (e.g. 192.168.43.1:3000).' };
  }

  let candidate = trimmed;
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(candidate)) {
    candidate = `http://${candidate}`;
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return { ok: false, error: 'Invalid server address format.' };
  }

  if (
    parsed.protocol !== 'http:' &&
    parsed.protocol !== 'https:' &&
    parsed.protocol !== 'ws:' &&
    parsed.protocol !== 'wss:'
  ) {
    return { ok: false, error: 'Only http, https, ws, or wss addresses are supported.' };
  }

  if (!parsed.hostname) {
    return { ok: false, error: 'Server address is missing a host or IP.' };
  }

  const isSecure = parsed.protocol === 'https:' || parsed.protocol === 'wss:';
  const port = parsed.port || (isSecure ? '' : '3000');
  const hostWithPort = port ? `${parsed.hostname}:${port}` : parsed.hostname;
  const httpBase = `${isSecure ? 'https' : 'http'}://${hostWithPort}`;
  const wsUrl = `${isSecure ? 'wss' : 'ws'}://${hostWithPort}/ws/lan`;

  return {
    ok: true,
    httpBase,
    wsUrl,
    displayHost: hostWithPort,
  };
}
