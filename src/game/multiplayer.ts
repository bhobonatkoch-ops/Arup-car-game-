import type { CarId, LocalPeerState, MapId, MultiplayerRoomInfo } from './types';

export type LanConnectionStatus =
  | 'disconnected'
  | 'connecting'
  | 'connected'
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
  inRace: boolean;
}

type LocalChannelMsg =
  | { type: 'room_announce'; room: MultiplayerRoomInfo }
  | { type: 'room_join'; code: string; player: { id: string; name: string; carId: CarId } }
  | { type: 'room_leave'; code: string; playerId: string }
  | { type: 'member_update'; code: string; playerId: string; name: string; carId: CarId }
  | { type: 'race_start'; code: string; mapId: MapId }
  | { type: 'peer_state'; code: string; state: LocalPeerState };

export interface MultiplayerCallbacks {
  onRoomUpdate: (room: MultiplayerRoomInfo | null) => void;
  onRaceStart: (mapId: MapId) => void;
  onStatusChange?: (status: LanConnectionStatus) => void;
  onError?: (error: string | null) => void;
  onRoomList?: (rooms: RoomSummary[]) => void;
}

/**
 * Dual-transport LAN Room Multiplayer Client:
 * - Primary: Real WebSocket relay (/ws/lan) served by server.ts for true Wi-Fi / hotspot multi-device play.
 * - Fallback: BroadcastChannel for offline same-device tab play if WebSocket server isn't reachable.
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
  private callbacks: MultiplayerCallbacks;
  private disposed = false;

  constructor(callbacks: MultiplayerCallbacks) {
    this.peerId = `drv_${Math.random().toString(36).slice(2, 8)}`;
    this.callbacks = callbacks;

    if (typeof BroadcastChannel !== 'undefined') {
      this.channel = new BroadcastChannel('ehr_local_lan_v1');
      this.channel.onmessage = (ev: MessageEvent<LocalChannelMsg>) => this.handleBroadcast(ev.data);
    }

    this.connectWebSocket();
  }

  public getStatus(): LanConnectionStatus {
    return this.status;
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

  public async fetchLanInfo(): Promise<LanServerInfo | null> {
    try {
      const res = await fetch('/api/lan-info', { cache: 'no-store' });
      if (!res.ok) return null;
      return (await res.json()) as LanServerInfo;
    } catch {
      return null;
    }
  }

  public connectWebSocket(): void {
    if (this.disposed || typeof window === 'undefined' || typeof WebSocket === 'undefined') {
      this.setStatus('fallback-local');
      return;
    }
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    this.setStatus('connecting');
    this.setError(null);

    try {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${proto}//${window.location.host}/ws/lan`;
      const socket = new WebSocket(url);
      this.ws = socket;

      const connectTimeout = window.setTimeout(() => {
        if (socket.readyState !== WebSocket.OPEN && this.status === 'connecting') {
          socket.close();
          this.setStatus('fallback-local');
        }
      }, 3200);

      socket.onopen = () => {
        window.clearTimeout(connectTimeout);
        this.setStatus('connected');
        this.setError(null);
        socket.send(JSON.stringify({ type: 'list_rooms' }));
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
        if (this.status !== 'connected') {
          this.setStatus('fallback-local');
        } else {
          this.setError('Connection interrupted. Check your local Wi-Fi or hotspot.');
        }
      };

      socket.onclose = () => {
        window.clearTimeout(connectTimeout);
        if (!this.disposed && this.status === 'connected') {
          this.setStatus('fallback-local');
        }
      };
    } catch {
      this.setStatus('fallback-local');
    }
  }

  public refreshRooms(): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'list_rooms' }));
    }
  }

  private handleWsMessage(msg: Record<string, unknown>): void {
    const type = String(msg.type || '');
    if (type === 'room_list' && Array.isArray(msg.rooms)) {
      this.callbacks.onRoomList?.(msg.rooms as RoomSummary[]);
    } else if ((type === 'room_update' || type === 'room_state') && msg.room) {
      this.room = msg.room as MultiplayerRoomInfo;
      this.setError(null);
      this.callbacks.onRoomUpdate(this.room);
    } else if (type === 'room_error' || type === 'error') {
      const errText = String(msg.error || msg.message || 'Could not complete room request.');
      this.setError(errText);
    } else if (type === 'race_start' && msg.mapId) {
      if (this.room) {
        this.room = { ...this.room, inRace: true };
        this.callbacks.onRoomUpdate(this.room);
      }
      this.callbacks.onRaceStart(msg.mapId as MapId);
    } else if (type === 'peer_state' && msg.state) {
      const st = msg.state as LocalPeerState;
      if (st.id !== this.peerId) {
        this.peers.set(st.id, st);
      }
    }
  }

  private handleBroadcast(msg: LocalChannelMsg): void {
    if (this.status === 'connected') return; // Prefer real WS server when active
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'room_announce') {
      if (this.room && this.room.code === msg.room.code) {
        this.room = msg.room;
        this.callbacks.onRoomUpdate(this.room);
      }
    } else if (msg.type === 'room_join') {
      if (this.room && this.room.code === msg.code && this.room.players[0]?.id === this.peerId) {
        const exists = this.room.players.some((p) => p.id === msg.player.id);
        if (!exists) {
          this.room = {
            ...this.room,
            players: [...this.room.players, { ...msg.player, isHost: false, ready: true }],
          };
          this.channel?.postMessage({ type: 'room_announce', room: this.room } satisfies LocalChannelMsg);
          this.callbacks.onRoomUpdate(this.room);
        }
      }
    } else if (msg.type === 'member_update') {
      if (this.room && this.room.code === msg.code) {
        this.room = {
          ...this.room,
          players: this.room.players.map((p) =>
            p.id === msg.playerId ? { ...p, name: msg.name, carId: msg.carId } : p
          ),
        };
        this.callbacks.onRoomUpdate(this.room);
      }
    } else if (msg.type === 'room_leave') {
      if (this.room && this.room.code === msg.code) {
        this.room = {
          ...this.room,
          players: this.room.players.filter((p) => p.id !== msg.playerId),
        };
        this.peers.delete(msg.playerId);
        this.callbacks.onRoomUpdate(this.room);
      }
    } else if (msg.type === 'race_start') {
      if (this.room && this.room.code === msg.code) {
        this.room = { ...this.room, inRace: true };
        this.callbacks.onRoomUpdate(this.room);
        this.callbacks.onRaceStart(msg.mapId);
      }
    } else if (msg.type === 'peer_state') {
      if (this.room && this.room.code === msg.code && msg.state.id !== this.peerId) {
        this.peers.set(msg.state.id, msg.state);
      }
    }
  }

  public createRoom(hostName: string, carId: CarId, mapId: MapId): void {
    this.setError(null);
    const cleanName = hostName.trim() || 'Driver';

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(
        JSON.stringify({
          type: 'create_room',
          peerId: this.peerId,
          name: cleanName,
          carId,
          mapId,
        })
      );
      return;
    }

    // Fallback: BroadcastChannel local same-device room
    const code = Math.random().toString(36).slice(2, 6).toUpperCase();
    this.room = {
      code,
      hostName: cleanName,
      mapId,
      players: [{ id: this.peerId, name: cleanName, carId, isHost: true, ready: true }],
      inRace: false,
    };
    this.channel?.postMessage({ type: 'room_announce', room: this.room } satisfies LocalChannelMsg);
    this.callbacks.onRoomUpdate(this.room);
  }

  public joinRoom(code: string, playerName: string, carId: CarId, fallbackMap: MapId): void {
    const normalized = code.trim().toUpperCase();
    if (!normalized || normalized.length < 4) {
      this.setError('Enter a valid 4-character room code.');
      return;
    }
    this.setError(null);
    const cleanName = playerName.trim() || 'Driver';

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(
        JSON.stringify({
          type: 'join_room',
          code: normalized,
          peerId: this.peerId,
          name: cleanName,
          carId,
        })
      );
      return;
    }

    this.room = {
      code: normalized,
      hostName: 'Local Host',
      mapId: fallbackMap,
      players: [{ id: this.peerId, name: cleanName, carId, isHost: false, ready: true }],
      inRace: false,
    };
    this.channel?.postMessage({
      type: 'room_join',
      code: normalized,
      player: { id: this.peerId, name: cleanName, carId },
    } satisfies LocalChannelMsg);
    this.callbacks.onRoomUpdate(this.room);
  }

  public updateMember(name: string, carId: CarId): void {
    if (!this.room) return;
    const cleanName = name.trim() || 'Driver';
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'update_member', name: cleanName, carId }));
      return;
    }
    this.room = {
      ...this.room,
      players: this.room.players.map((p) =>
        p.id === this.peerId ? { ...p, name: cleanName, carId } : p
      ),
    };
    this.channel?.postMessage({
      type: 'member_update',
      code: this.room.code,
      playerId: this.peerId,
      name: cleanName,
      carId,
    } satisfies LocalChannelMsg);
    this.callbacks.onRoomUpdate(this.room);
  }

  public startRoomRace(): void {
    if (!this.room) return;
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'start_race' }));
      return;
    }
    this.room = { ...this.room, inRace: true };
    this.channel?.postMessage({
      type: 'race_start',
      code: this.room.code,
      mapId: this.room.mapId,
    } satisfies LocalChannelMsg);
    this.callbacks.onRoomUpdate(this.room);
    this.callbacks.onRaceStart(this.room.mapId);
  }

  public leaveRoom(): void {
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
    this.setError(null);
    this.callbacks.onRoomUpdate(null);
  }

  public broadcastState(state: Omit<LocalPeerState, 'id' | 'updatedAt'>): void {
    if (!this.room) return;
    const packet: LocalPeerState = { ...state, id: this.peerId, updatedAt: Date.now() };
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
      if (now - peer.updatedAt > 4000) this.peers.delete(id);
    }
    return Array.from(this.peers.values());
  }

  public dispose(): void {
    this.disposed = true;
    this.leaveRoom();
    this.ws?.close();
    this.ws = null;
    this.channel?.close();
    this.channel = null;
  }
}
