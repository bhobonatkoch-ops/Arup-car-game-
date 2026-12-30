import type { CarId, LocalPeerState, MapId, MultiplayerRoomInfo } from './types';

type RoomMessage =
  | { type: 'room_announce'; room: MultiplayerRoomInfo }
  | { type: 'room_join'; code: string; player: { id: string; name: string; carId: CarId } }
  | { type: 'room_leave'; code: string; playerId: string }
  | { type: 'race_start'; code: string; mapId: MapId }
  | { type: 'peer_state'; code: string; state: LocalPeerState };

/**
 * Offline-first local room synchronization built on BroadcastChannel.
 * Lets players create or join rooms locally across tabs/windows without requiring internet.
 * Also defines the clean message contract used by a local Wi-Fi / hotspot WebRTC bridge on Android.
 */
export class LocalMultiplayerClient {
  public readonly peerId: string;
  private channel: BroadcastChannel | null = null;
  private room: MultiplayerRoomInfo | null = null;
  private peers = new Map<string, LocalPeerState>();
  private onRoomUpdate: (room: MultiplayerRoomInfo | null) => void;
  private onRaceStart: (mapId: MapId) => void;

  constructor(
    onRoomUpdate: (room: MultiplayerRoomInfo | null) => void,
    onRaceStart: (mapId: MapId) => void
  ) {
    this.peerId = `drv_${Math.random().toString(36).slice(2, 8)}`;
    this.onRoomUpdate = onRoomUpdate;
    this.onRaceStart = onRaceStart;

    if (typeof BroadcastChannel !== 'undefined') {
      this.channel = new BroadcastChannel('ehr_local_lan_v1');
      this.channel.onmessage = (ev: MessageEvent<RoomMessage>) => this.handleMessage(ev.data);
    }
  }

  private handleMessage(msg: RoomMessage): void {
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'room_announce') {
      if (this.room && this.room.code === msg.room.code) {
        this.room = msg.room;
        this.onRoomUpdate(this.room);
      }
    } else if (msg.type === 'room_join') {
      if (this.room && this.room.code === msg.code && this.room.players[0]?.id === this.peerId) {
        const exists = this.room.players.some((p) => p.id === msg.player.id);
        if (!exists) {
          this.room = {
            ...this.room,
            players: [
              ...this.room.players,
              { ...msg.player, isHost: false, ready: true },
            ],
          };
          this.channel?.postMessage({ type: 'room_announce', room: this.room } satisfies RoomMessage);
          this.onRoomUpdate(this.room);
        }
      }
    } else if (msg.type === 'room_leave') {
      if (this.room && this.room.code === msg.code) {
        this.room = {
          ...this.room,
          players: this.room.players.filter((p) => p.id !== msg.playerId),
        };
        this.peers.delete(msg.playerId);
        this.onRoomUpdate(this.room);
      }
    } else if (msg.type === 'race_start') {
      if (this.room && this.room.code === msg.code) {
        this.room = { ...this.room, inRace: true };
        this.onRoomUpdate(this.room);
        this.onRaceStart(msg.mapId);
      }
    } else if (msg.type === 'peer_state') {
      if (this.room && this.room.code === msg.code && msg.state.id !== this.peerId) {
        this.peers.set(msg.state.id, msg.state);
      }
    }
  }

  public createRoom(hostName: string, carId: CarId, mapId: MapId): MultiplayerRoomInfo {
    const code = Math.random().toString(36).slice(2, 6).toUpperCase();
    this.room = {
      code,
      hostName,
      mapId,
      players: [{ id: this.peerId, name: hostName, carId, isHost: true, ready: true }],
      inRace: false,
    };
    this.channel?.postMessage({ type: 'room_announce', room: this.room } satisfies RoomMessage);
    this.onRoomUpdate(this.room);
    return this.room;
  }

  public joinRoom(code: string, playerName: string, carId: CarId, fallbackMap: MapId): void {
    const normalized = code.trim().toUpperCase();
    if (!normalized) return;
    this.room = {
      code: normalized,
      hostName: 'Local Host',
      mapId: fallbackMap,
      players: [{ id: this.peerId, name: playerName, carId, isHost: false, ready: true }],
      inRace: false,
    };
    this.channel?.postMessage({
      type: 'room_join',
      code: normalized,
      player: { id: this.peerId, name: playerName, carId },
    } satisfies RoomMessage);
    this.onRoomUpdate(this.room);
  }

  public startRoomRace(): void {
    if (!this.room) return;
    this.room = { ...this.room, inRace: true };
    this.channel?.postMessage({
      type: 'race_start',
      code: this.room.code,
      mapId: this.room.mapId,
    } satisfies RoomMessage);
    this.onRoomUpdate(this.room);
    this.onRaceStart(this.room.mapId);
  }

  public leaveRoom(): void {
    if (this.room) {
      this.channel?.postMessage({
        type: 'room_leave',
        code: this.room.code,
        playerId: this.peerId,
      } satisfies RoomMessage);
    }
    this.room = null;
    this.peers.clear();
    this.onRoomUpdate(null);
  }

  public broadcastState(state: Omit<LocalPeerState, 'id' | 'updatedAt'>): void {
    if (!this.room) return;
    this.channel?.postMessage({
      type: 'peer_state',
      code: this.room.code,
      state: { ...state, id: this.peerId, updatedAt: Date.now() },
    } satisfies RoomMessage);
  }

  public getPeers(): LocalPeerState[] {
    const now = Date.now();
    for (const [id, peer] of this.peers.entries()) {
      if (now - peer.updatedAt > 4000) this.peers.delete(id);
    }
    return Array.from(this.peers.values());
  }

  public dispose(): void {
    this.leaveRoom();
    this.channel?.close();
    this.channel = null;
  }
}
