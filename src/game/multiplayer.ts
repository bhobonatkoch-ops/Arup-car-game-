import {
  getMultiplayerGridOffset,
  isValidRoomCode,
  MAX_ROOM_PLAYERS,
  normalizeRoomCode,
  parseLanServerUrl,
  PEER_STALE_TIMEOUT_MS,
  ROOM_CODE_CHARS,
  ROOM_CODE_LENGTH,
  sanitizeCarId,
  sanitizeMapId,
  sanitizePeerState,
  sanitizePlayerName,
} from './multiplayerProtocol';
import type { CarId, LocalPeerState, MapId, MultiplayerRoomInfo } from './types';

export type LanConnectionStatus =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'fallback-local';

export interface LanServerInfo {
  port: number;
  addresses: string[];
  wsPath: string;
  activeRooms: number;
}

export interface RoomSummary {
  code: string;
  hostName: string;
  mapId: MapId;
  playerCount: number;
  maxPlayers?: number;
  inRace: boolean;
}

export interface RoomEventNotice {
  level: 'info' | 'warning';
  message: string;
  ts: number;
}

type LocalChannelMsg =
  | { type: 'room_announce'; room: MultiplayerRoomInfo }
  | { type: 'room_query' }
  | {
      type: 'room_join';
      code: string;
      player: { id: string; name: string; carId: CarId };
    }
  | { type: 'room_error'; code: string; targetId: string; error: string }
  | { type: 'room_leave'; code: string; playerId: string }
  | {
      type: 'member_update';
      code: string;
      playerId: string;
      name: string;
      carId: CarId;
      ready?: boolean;
      mapId?: MapId;
    }
  | { type: 'race_start'; code: string; mapId: MapId; raceSeq: number }
  | { type: 'return_to_lobby'; code: string }
  | { type: 'peer_state'; code: string; state: LocalPeerState };

export interface MultiplayerCallbacks {
  onRoomUpdate: (room: MultiplayerRoomInfo | null) => void;
  onRaceStart: (mapId: MapId) => void;
  onStatusChange?: (status: LanConnectionStatus) => void;
  onError?: (error: string | null) => void;
  onEvent?: (notice: RoomEventNotice | null) => void;
  onRoomList?: (rooms: RoomSummary[]) => void;
  onPingChange?: (pingMs: number | null) => void;
}

const SERVER_URL_KEY = 'ehr_lan_server_url_v1';
const PEER_ID_SESSION_KEY = 'ehr_mp_peer_id_v1';

function loadOrCreatePeerId(): string {
  try {
    const existing = window.sessionStorage.getItem(PEER_ID_SESSION_KEY);
    if (existing && /^[a-zA-Z0-9_-]{6,40}$/.test(existing)) return existing;
    const created = `drv_${Date.now().toString(36).slice(-4)}_${Math.random().toString(36).slice(2, 7)}`;
    window.sessionStorage.setItem(PEER_ID_SESSION_KEY, created);
    return created;
  } catch {
    return `drv_${Math.random().toString(36).slice(2, 10)}`;
  }
}

export function loadSavedLanServerUrl(): string {
  try {
    return window.localStorage.getItem(SERVER_URL_KEY) || '';
  } catch {
    return '';
  }
}

export function saveLanServerUrl(url: string): void {
  try {
    if (url.trim()) window.localStorage.setItem(SERVER_URL_KEY, url.trim());
    else window.localStorage.removeItem(SERVER_URL_KEY);
  } catch {
    // ignore storage quota errors
  }
}

/**
 * Dual-transport LAN Room Multiplayer Client:
 * - Primary: Real WebSocket relay (/ws/lan) served by server.ts for true Wi-Fi / hotspot multi-device play.
 *   Supports custom host server URLs so Android APK clients on the same Wi-Fi/hotspot can connect directly.
 * - Fallback: ACK-validated BroadcastChannel for same-device browser tab testing when no WebSocket server is reachable.
 * Never creates fake players or simulated racers.
 */
export class LocalMultiplayerClient {
  public readonly peerId: string;
  private ws: WebSocket | null = null;
  private channel: BroadcastChannel | null = null;
  private room: MultiplayerRoomInfo | null = null;
  private peers = new Map<string, LocalPeerState>();
  private status: LanConnectionStatus = 'disconnected';
  private lastError: string | null = null;
  private customServerUrl: string;
  private callbacks: MultiplayerCallbacks;
  private disposed = false;

  private myName = 'Driver';
  private myCarId: CarId = 'lamborghini';
  private myReady = false;
  private reconnectTimer: number | null = null;
  private reconnectAttempts = 0;
  private pingTimer: number | null = null;
  private pendingJoinTimer: number | null = null;
  private pendingJoinCode: string | null = null;
  private lastHandledRaceSeq = 0;
  private localRoomDirectory = new Map<string, RoomSummary>();
  private manualDisconnect = false;
  private beforeUnloadHandler: (() => void) | null = null;

  constructor(callbacks: MultiplayerCallbacks) {
    this.peerId = typeof window !== 'undefined' ? loadOrCreatePeerId() : `drv_${Math.random().toString(36).slice(2, 8)}`;
    this.customServerUrl = typeof window !== 'undefined' ? loadSavedLanServerUrl() : '';
    this.callbacks = callbacks;

    if (typeof BroadcastChannel !== 'undefined') {
      this.channel = new BroadcastChannel('ehr_local_lan_v1');
      this.channel.onmessage = (ev: MessageEvent<LocalChannelMsg>) => this.handleBroadcast(ev.data);
    }

    if (typeof window !== 'undefined') {
      this.beforeUnloadHandler = () => {
        if (this.room && this.channel && this.status === 'fallback-local') {
          this.channel.postMessage({
            type: 'room_leave',
            code: this.room.code,
            playerId: this.peerId,
          } satisfies LocalChannelMsg);
        }
      };
      window.addEventListener('beforeunload', this.beforeUnloadHandler);
    }

    this.connectWebSocket();
  }

  public getStatus(): LanConnectionStatus {
    return this.status;
  }

  public getCustomServerUrl(): string {
    return this.customServerUrl;
  }

  public getRoom(): MultiplayerRoomInfo | null {
    return this.room;
  }

  public isHost(): boolean {
    if (!this.room) return false;
    return this.room.hostId
      ? this.room.hostId === this.peerId
      : Boolean(this.room.players.find((p) => p.id === this.peerId)?.isHost);
  }

  public getMyGridOffset(): { lateral: number; back: number } {
    if (!this.room) return { lateral: 0, back: 0 };
    const idx = this.room.players.findIndex((p) => p.id === this.peerId);
    return getMultiplayerGridOffset(idx < 0 ? 0 : idx, this.room.players.length);
  }

  public getLastError(): string | null {
    return this.lastError;
  }

  private setStatus(next: LanConnectionStatus): void {
    this.status = next;
    this.callbacks.onStatusChange?.(next);
  }

  private setError(msg: string | null): void {
    this.lastError = msg;
    this.callbacks.onError?.(msg);
  }

  private emitEvent(level: 'info' | 'warning', message: string): void {
    this.callbacks.onEvent?.({ level, message, ts: Date.now() });
  }

  private resolveEndpoints(): { httpBase: string; wsUrl: string } | null {
    if (this.customServerUrl) {
      const parsed = parseLanServerUrl(this.customServerUrl);
      if (parsed.ok) {
        return { httpBase: parsed.httpBase, wsUrl: parsed.wsUrl };
      }
      return null;
    }
    if (typeof window === 'undefined') return null;
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return {
      httpBase: window.location.origin,
      wsUrl: `${proto}//${window.location.host}/ws/lan`,
    };
  }

  public setServerUrl(raw: string): { ok: boolean; error?: string } {
    const trimmed = raw.trim();
    if (!trimmed) {
      this.customServerUrl = '';
      saveLanServerUrl('');
      this.setError(null);
      this.reconnectNow();
      return { ok: true };
    }
    const parsed = parseLanServerUrl(trimmed);
    if (!parsed.ok) {
      this.setError(parsed.error);
      return { ok: false, error: parsed.error };
    }
    this.customServerUrl = parsed.httpBase;
    saveLanServerUrl(parsed.httpBase);
    this.setError(null);
    this.reconnectNow();
    return { ok: true };
  }

  public async fetchLanInfo(): Promise<LanServerInfo | null> {
    const endpoints = this.resolveEndpoints();
    if (!endpoints) return null;
    try {
      const res = await fetch(`${endpoints.httpBase}/api/lan-info`, { cache: 'no-store' });
      if (!res.ok) return null;
      return (await res.json()) as LanServerInfo;
    } catch {
      return null;
    }
  }

  private clearTimers(): void {
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.pendingJoinTimer !== null) {
      window.clearTimeout(this.pendingJoinTimer);
      this.pendingJoinTimer = null;
    }
  }

  private scheduleReconnect(): void {
    if (this.disposed || this.manualDisconnect || this.reconnectTimer !== null) return;
    // Keep reconnection quiet unless user already had an active room or server URL
    const delay = Math.min(6000, 1000 * Math.pow(1.6, Math.min(this.reconnectAttempts, 4)));
    this.reconnectAttempts += 1;
    if (this.room) {
      this.setStatus('reconnecting');
    }
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      this.connectWebSocket(true);
    }, delay);
  }

  public reconnectNow(): void {
    this.manualDisconnect = false;
    this.reconnectAttempts = 0;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.onclose = null;
        this.ws.onerror = null;
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this.connectWebSocket(false);
  }

  public connectWebSocket(isAutoRetry = false): void {
    if (this.disposed || typeof window === 'undefined' || typeof WebSocket === 'undefined') {
      this.setStatus('fallback-local');
      return;
    }
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    const endpoints = this.resolveEndpoints();
    if (!endpoints) {
      this.setStatus('fallback-local');
      return;
    }

    this.manualDisconnect = false;
    this.setStatus(isAutoRetry && this.room ? 'reconnecting' : 'connecting');
    if (!isAutoRetry) this.setError(null);

    try {
      const socket = new WebSocket(endpoints.wsUrl);
      this.ws = socket;

      const connectTimeout = window.setTimeout(() => {
        if (socket.readyState !== WebSocket.OPEN && this.ws === socket) {
          try {
            socket.close();
          } catch {
            // ignore
          }
          if (!this.room) {
            this.setStatus('fallback-local');
            this.channel?.postMessage({ type: 'room_query' } satisfies LocalChannelMsg);
          } else {
            this.scheduleReconnect();
          }
        }
      }, 3500);

      socket.onopen = () => {
        window.clearTimeout(connectTimeout);
        this.reconnectAttempts = 0;
        this.setStatus('connected');
        this.setError(null);
        socket.send(JSON.stringify({ type: 'list_rooms' }));

        // Automatically re-attach to the active room after a transient Wi-Fi/hotspot drop
        if (this.room) {
          socket.send(
            JSON.stringify({
              type: 'reconnect_room',
              code: this.room.code,
              peerId: this.peerId,
              name: this.myName,
              carId: this.myCarId,
            })
          );
        }

        if (this.pingTimer !== null) window.clearInterval(this.pingTimer);
        this.pingTimer = window.setInterval(() => {
          if (socket.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify({ type: 'ping', ts: Date.now() }));
          }
        }, 4000);
      };

      socket.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
          this.handleWsMessage(msg);
        } catch {
          // Ignore malformed packet
        }
      };

      socket.onerror = () => {
        window.clearTimeout(connectTimeout);
        if (this.status !== 'connected' && !this.room) {
          this.setStatus('fallback-local');
        }
      };

      socket.onclose = () => {
        window.clearTimeout(connectTimeout);
        if (this.pingTimer !== null) {
          window.clearInterval(this.pingTimer);
          this.pingTimer = null;
        }
        this.callbacks.onPingChange?.(null);
        if (this.ws === socket) this.ws = null;
        if (this.disposed || this.manualDisconnect) return;

        if (this.room) {
          this.emitEvent('warning', 'Connection lost. Reconnecting to room...');
          this.scheduleReconnect();
        } else {
          this.setStatus('fallback-local');
          this.channel?.postMessage({ type: 'room_query' } satisfies LocalChannelMsg);
        }
      };
    } catch {
      this.setStatus('fallback-local');
    }
  }

  public refreshRooms(): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'list_rooms' }));
      return;
    }
    this.localRoomDirectory.clear();
    this.callbacks.onRoomList?.([]);
    this.channel?.postMessage({ type: 'room_query' } satisfies LocalChannelMsg);
  }

  private handleWsMessage(msg: Record<string, unknown>): void {
    const type = String(msg.type || '');
    if (type === 'pong') {
      const sentTs = typeof msg.ts === 'number' ? msg.ts : 0;
      if (sentTs > 0) {
        this.callbacks.onPingChange?.(Math.max(1, Date.now() - sentTs));
      }
      return;
    }
    if (type === 'room_list' && Array.isArray(msg.rooms)) {
      this.callbacks.onRoomList?.(msg.rooms as RoomSummary[]);
    } else if (type === 'room_event' && typeof msg.message === 'string') {
      const level = msg.level === 'warning' ? 'warning' : 'info';
      this.emitEvent(level, msg.message);
    } else if ((type === 'room_update' || type === 'room_state') && msg.room) {
      const nextRoom = msg.room as MultiplayerRoomInfo;
      this.room = nextRoom;
      const self = nextRoom.players.find((p) => p.id === this.peerId);
      if (self) this.myReady = self.ready;
      this.pendingJoinCode = null;
      if (this.pendingJoinTimer !== null) {
        window.clearTimeout(this.pendingJoinTimer);
        this.pendingJoinTimer = null;
      }
      this.setError(null);
      this.callbacks.onRoomUpdate(this.room);
    } else if (type === 'room_left') {
      this.room = null;
      this.peers.clear();
      this.myReady = false;
      this.callbacks.onRoomUpdate(null);
    } else if (type === 'room_error' || type === 'error') {
      const errCode = String(msg.code || '');
      const errText = String(msg.error || msg.message || 'Could not complete room request.');
      if (errCode === 'SESSION_EXPIRED') {
        this.room = null;
        this.peers.clear();
        this.callbacks.onRoomUpdate(null);
      }
      this.setError(errText);
    } else if (type === 'race_start' && msg.mapId) {
      const seq = typeof msg.raceSeq === 'number' ? msg.raceSeq : this.lastHandledRaceSeq + 1;
      if (msg.room) {
        this.room = msg.room as MultiplayerRoomInfo;
        this.callbacks.onRoomUpdate(this.room);
      } else if (this.room) {
        this.room = { ...this.room, inRace: true, raceSeq: seq };
        this.callbacks.onRoomUpdate(this.room);
      }
      if (seq !== this.lastHandledRaceSeq) {
        this.lastHandledRaceSeq = seq;
        this.peers.clear();
        this.callbacks.onRaceStart(sanitizeMapId(msg.mapId));
      }
    } else if (type === 'peer_state' && msg.state) {
      const raw = msg.state as LocalPeerState;
      if (raw.id && raw.id !== this.peerId) {
        const clean = sanitizePeerState(raw, raw.id, raw.name, sanitizeCarId(raw.carId));
        if (clean) this.peers.set(clean.id, clean);
      }
    }
  }

  private handleBroadcast(msg: LocalChannelMsg): void {
    if (this.status === 'connected') return;
    if (!msg || typeof msg !== 'object') return;

    if (msg.type === 'room_query') {
      if (this.room && this.isHost()) {
        this.channel?.postMessage({ type: 'room_announce', room: this.room } satisfies LocalChannelMsg);
      }
      return;
    }

    if (msg.type === 'room_announce') {
      // Update discoverable room directory for same-device tabs
      const summary: RoomSummary = {
        code: msg.room.code,
        hostName: msg.room.hostName,
        mapId: msg.room.mapId,
        playerCount: msg.room.players.length,
        maxPlayers: MAX_ROOM_PLAYERS,
        inRace: msg.room.inRace,
      };
      this.localRoomDirectory.set(msg.room.code, summary);
      if (!this.room) {
        this.callbacks.onRoomList?.(Array.from(this.localRoomDirectory.values()));
      }

      // Join ACK confirmation for a pending room join
      if (this.pendingJoinCode && msg.room.code === this.pendingJoinCode) {
        const hasSelf = msg.room.players.some((p) => p.id === this.peerId);
        if (hasSelf) {
          this.pendingJoinCode = null;
          if (this.pendingJoinTimer !== null) {
            window.clearTimeout(this.pendingJoinTimer);
            this.pendingJoinTimer = null;
          }
          this.room = msg.room;
          this.setError(null);
          this.callbacks.onRoomUpdate(this.room);
        }
      } else if (this.room && this.room.code === msg.room.code) {
        this.room = msg.room;
        const self = msg.room.players.find((p) => p.id === this.peerId);
        if (self) this.myReady = self.ready;
        this.callbacks.onRoomUpdate(this.room);
      }
      return;
    }

    if (msg.type === 'room_error') {
      if (msg.targetId === this.peerId && this.pendingJoinCode === msg.code) {
        this.pendingJoinCode = null;
        if (this.pendingJoinTimer !== null) {
          window.clearTimeout(this.pendingJoinTimer);
          this.pendingJoinTimer = null;
        }
        this.setError(msg.error);
      }
      return;
    }

    if (msg.type === 'room_join') {
      if (this.room && this.room.code === msg.code && this.isHost()) {
        if (this.room.players.length >= MAX_ROOM_PLAYERS) {
          this.channel?.postMessage({
            type: 'room_error',
            code: msg.code,
            targetId: msg.player.id,
            error: `Room "${msg.code}" is full (${MAX_ROOM_PLAYERS}/${MAX_ROOM_PLAYERS} players).`,
          } satisfies LocalChannelMsg);
          return;
        }
        if (this.room.inRace) {
          this.channel?.postMessage({
            type: 'room_error',
            code: msg.code,
            targetId: msg.player.id,
            error: `Room "${msg.code}" is currently racing.`,
          } satisfies LocalChannelMsg);
          return;
        }
        const exists = this.room.players.some((p) => p.id === msg.player.id);
        const players = exists
          ? this.room.players.map((p) =>
              p.id === msg.player.id ? { ...p, ...msg.player, connected: true } : p
            )
          : [
              ...this.room.players,
              {
                ...msg.player,
                isHost: false,
                ready: false,
                connected: true,
                gridSlot: this.room.players.length,
              },
            ];
        this.room = { ...this.room, players };
        this.channel?.postMessage({ type: 'room_announce', room: this.room } satisfies LocalChannelMsg);
        this.emitEvent('info', `${msg.player.name} joined the room.`);
        this.callbacks.onRoomUpdate(this.room);
      }
      return;
    }

    if (msg.type === 'member_update') {
      if (this.room && this.room.code === msg.code && this.isHost()) {
        this.room = {
          ...this.room,
          mapId: msg.mapId && msg.playerId === this.room.hostId ? msg.mapId : this.room.mapId,
          players: this.room.players.map((p) =>
            p.id === msg.playerId
              ? {
                  ...p,
                  name: msg.name,
                  carId: msg.carId,
                  ready: p.isHost ? true : msg.ready ?? p.ready,
                }
              : p
          ),
        };
        this.channel?.postMessage({ type: 'room_announce', room: this.room } satisfies LocalChannelMsg);
        this.callbacks.onRoomUpdate(this.room);
      }
      return;
    }

    if (msg.type === 'room_leave') {
      this.localRoomDirectory.delete(msg.code);
      if (this.room && this.room.code === msg.code) {
        const leaving = this.room.players.find((p) => p.id === msg.playerId);
        const remaining = this.room.players.filter((p) => p.id !== msg.playerId);
        if (remaining.length === 0) return;

        let nextHostId = this.room.hostId || this.room.players[0]?.id;
        if (leaving?.isHost || nextHostId === msg.playerId) {
          nextHostId = remaining[0].id;
        }
        const updatedPlayers = remaining.map((p, idx) => ({
          ...p,
          isHost: p.id === nextHostId,
          ready: p.id === nextHostId ? true : p.ready,
          gridSlot: idx,
        }));
        this.room = {
          ...this.room,
          hostId: nextHostId,
          hostName: updatedPlayers.find((p) => p.isHost)?.name || 'Host',
          players: updatedPlayers,
        };
        this.peers.delete(msg.playerId);
        if (this.isHost()) {
          this.channel?.postMessage({ type: 'room_announce', room: this.room } satisfies LocalChannelMsg);
        }
        this.emitEvent(
          'info',
          leaving?.isHost
            ? `${leaving.name} (Host) left. ${this.room.hostName} is now the host.`
            : `${leaving?.name || 'A player'} left the room.`
        );
        this.callbacks.onRoomUpdate(this.room);
      }
      return;
    }

    if (msg.type === 'race_start') {
      if (this.room && this.room.code === msg.code) {
        if (msg.raceSeq !== this.lastHandledRaceSeq) {
          this.lastHandledRaceSeq = msg.raceSeq;
          this.room = { ...this.room, inRace: true, raceSeq: msg.raceSeq };
          this.peers.clear();
          this.callbacks.onRoomUpdate(this.room);
          this.callbacks.onRaceStart(sanitizeMapId(msg.mapId));
        }
      }
      return;
    }

    if (msg.type === 'return_to_lobby') {
      if (this.room && this.room.code === msg.code) {
        this.room = {
          ...this.room,
          inRace: false,
          players: this.room.players.map((p) => ({ ...p, ready: p.isHost })),
        };
        this.callbacks.onRoomUpdate(this.room);
      }
      return;
    }

    if (msg.type === 'peer_state') {
      if (this.room && this.room.code === msg.code && msg.state.id !== this.peerId) {
        const clean = sanitizePeerState(
          msg.state,
          msg.state.id,
          msg.state.name,
          sanitizeCarId(msg.state.carId)
        );
        if (clean) this.peers.set(clean.id, clean);
      }
    }
  }

  public createRoom(hostName: string, carId: CarId, mapId: MapId): void {
    this.setError(null);
    this.myName = sanitizePlayerName(hostName);
    this.myCarId = sanitizeCarId(carId);
    this.myReady = true;

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(
        JSON.stringify({
          type: 'create_room',
          peerId: this.peerId,
          name: this.myName,
          carId: this.myCarId,
          mapId: sanitizeMapId(mapId),
        })
      );
      return;
    }

    // Same-device fallback: genuine BroadcastChannel room (no fake players)
    let code = '';
    for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
      code += ROOM_CODE_CHARS[Math.floor(Math.random() * ROOM_CODE_CHARS.length)];
    }
    this.room = {
      code,
      hostId: this.peerId,
      hostName: this.myName,
      mapId: sanitizeMapId(mapId),
      maxPlayers: MAX_ROOM_PLAYERS,
      players: [
        {
          id: this.peerId,
          name: this.myName,
          carId: this.myCarId,
          isHost: true,
          ready: true,
          connected: true,
          gridSlot: 0,
        },
      ],
      inRace: false,
      raceSeq: 0,
    };
    this.channel?.postMessage({ type: 'room_announce', room: this.room } satisfies LocalChannelMsg);
    this.emitEvent('info', `Local tab room ${code} created. Open another tab or connect to a LAN server.`);
    this.callbacks.onRoomUpdate(this.room);
  }

  public joinRoom(code: string, playerName: string, carId: CarId): void {
    const normalized = normalizeRoomCode(code);
    if (!isValidRoomCode(normalized)) {
      this.setError('Enter a valid 4-character Room ID (letters and numbers).');
      return;
    }
    this.setError(null);
    this.myName = sanitizePlayerName(playerName);
    this.myCarId = sanitizeCarId(carId);
    this.myReady = false;

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(
        JSON.stringify({
          type: 'join_room',
          code: normalized,
          peerId: this.peerId,
          name: this.myName,
          carId: this.myCarId,
        })
      );
      return;
    }

    // Same-device BroadcastChannel fallback MUST validate via host ACK — never fake a join!
    if (!this.channel) {
      this.setError('Not connected to a LAN server. Enter the host IP address to join across devices.');
      return;
    }
    this.pendingJoinCode = normalized;
    if (this.pendingJoinTimer !== null) window.clearTimeout(this.pendingJoinTimer);
    this.channel.postMessage({
      type: 'room_join',
      code: normalized,
      player: { id: this.peerId, name: this.myName, carId: this.myCarId },
    } satisfies LocalChannelMsg);

    this.pendingJoinTimer = window.setTimeout(() => {
      if (this.pendingJoinCode === normalized) {
        this.pendingJoinCode = null;
        this.setError(
          `Room "${normalized}" was not found. Make sure you are connected to the same Wi-Fi/hotspot LAN server address.`
        );
      }
      this.pendingJoinTimer = null;
    }, 950);
  }

  public updateMember(name: string, carId: CarId): void {
    this.myName = sanitizePlayerName(name);
    this.myCarId = sanitizeCarId(carId);
    if (!this.room) return;

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(
        JSON.stringify({
          type: 'update_member',
          name: this.myName,
          carId: this.myCarId,
        })
      );
      return;
    }
    if (this.isHost()) {
      this.room = {
        ...this.room,
        hostName: this.myName,
        players: this.room.players.map((p) =>
          p.id === this.peerId ? { ...p, name: this.myName, carId: this.myCarId } : p
        ),
      };
      this.channel?.postMessage({ type: 'room_announce', room: this.room } satisfies LocalChannelMsg);
      this.callbacks.onRoomUpdate(this.room);
    } else {
      this.channel?.postMessage({
        type: 'member_update',
        code: this.room.code,
        playerId: this.peerId,
        name: this.myName,
        carId: this.myCarId,
      } satisfies LocalChannelMsg);
    }
  }

  public toggleReady(): void {
    if (!this.room || this.isHost()) return;
    const nextReady = !this.myReady;
    this.myReady = nextReady;

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'update_member', ready: nextReady }));
      return;
    }
    this.room = {
      ...this.room,
      players: this.room.players.map((p) =>
        p.id === this.peerId ? { ...p, ready: nextReady } : p
      ),
    };
    this.channel?.postMessage({
      type: 'member_update',
      code: this.room.code,
      playerId: this.peerId,
      name: this.myName,
      carId: this.myCarId,
      ready: nextReady,
    } satisfies LocalChannelMsg);
    this.callbacks.onRoomUpdate(this.room);
  }

  public updateMap(mapId: MapId): void {
    if (!this.room || !this.isHost()) return;
    const cleanMap = sanitizeMapId(mapId);
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'update_member', mapId: cleanMap }));
      return;
    }
    this.room = { ...this.room, mapId: cleanMap };
    this.channel?.postMessage({ type: 'room_announce', room: this.room } satisfies LocalChannelMsg);
    this.callbacks.onRoomUpdate(this.room);
  }

  public startRoomRace(): void {
    if (!this.room) return;
    if (!this.isHost()) {
      this.setError('Only the room host can start the race.');
      return;
    }
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'start_race' }));
      return;
    }
    const unready = this.room.players.filter((p) => !p.isHost && !p.ready);
    if (unready.length > 0) {
      this.setError(`Waiting for ${unready.map((u) => u.name).join(', ')} to mark Ready.`);
      return;
    }
    const nextSeq = (this.room.raceSeq ?? 0) + 1;
    this.lastHandledRaceSeq = nextSeq;
    this.room = { ...this.room, inRace: true, raceSeq: nextSeq };
    this.peers.clear();
    this.channel?.postMessage({
      type: 'race_start',
      code: this.room.code,
      mapId: this.room.mapId,
      raceSeq: nextSeq,
    } satisfies LocalChannelMsg);
    this.callbacks.onRoomUpdate(this.room);
    this.callbacks.onRaceStart(this.room.mapId);
  }

  public returnToRoomLobby(): void {
    if (!this.room || !this.isHost()) return;
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'return_to_lobby' }));
      return;
    }
    this.room = {
      ...this.room,
      inRace: false,
      players: this.room.players.map((p) => ({ ...p, ready: p.isHost })),
    };
    this.channel?.postMessage({
      type: 'return_to_lobby',
      code: this.room.code,
    } satisfies LocalChannelMsg);
    this.callbacks.onRoomUpdate(this.room);
  }

  public leaveRoom(): void {
    if (this.pendingJoinTimer !== null) {
      window.clearTimeout(this.pendingJoinTimer);
      this.pendingJoinTimer = null;
    }
    this.pendingJoinCode = null;
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'leave_room' }));
    } else if (this.room) {
      this.channel?.postMessage({
        type: 'room_leave',
        code: this.room.code,
        playerId: this.peerId,
      } satisfies LocalChannelMsg);
    }
    this.room = null;
    this.peers.clear();
    this.myReady = false;
    this.setError(null);
    this.callbacks.onEvent?.(null);
    this.callbacks.onRoomUpdate(null);
  }

  public broadcastState(state: Omit<LocalPeerState, 'id' | 'updatedAt'>): void {
    if (!this.room) return;
    const packet: LocalPeerState = {
      ...state,
      id: this.peerId,
      name: this.myName,
      carId: this.myCarId,
      updatedAt: Date.now(),
    };
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'peer_state', state: packet }));
    } else {
      this.channel?.postMessage({
        type: 'peer_state',
        code: this.room.code,
        state: packet,
      } satisfies LocalChannelMsg);
    }
  }

  public getPeers(): LocalPeerState[] {
    const now = Date.now();
    for (const [id, peer] of this.peers.entries()) {
      if (now - peer.updatedAt > PEER_STALE_TIMEOUT_MS) {
        this.peers.delete(id);
      }
    }
    return Array.from(this.peers.values());
  }

  public dispose(): void {
    this.disposed = true;
    this.manualDisconnect = true;
    this.clearTimers();
    if (this.beforeUnloadHandler && typeof window !== 'undefined') {
      window.removeEventListener('beforeunload', this.beforeUnloadHandler);
    }
    this.leaveRoom();
    try {
      this.ws?.close();
    } catch {
      // ignore
    }
    this.ws = null;
    this.channel?.close();
    this.channel = null;
  }
}
