import express from 'express';
import http from 'http';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocket, WebSocketServer } from 'ws';
import {
  isValidRoomCode,
  MAX_ROOM_PLAYERS,
  normalizeRoomCode,
  ROOM_CODE_CHARS,
  ROOM_CODE_LENGTH,
  sanitizeCarId,
  sanitizeMapId,
  sanitizePeerState,
  sanitizePlayerId,
  sanitizePlayerName,
  SERVER_HEARTBEAT_INTERVAL_MS,
} from './src/game/multiplayerProtocol';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';
const DISCONNECT_GRACE_MS = 8000;
const HOST_MIGRATE_GRACE_MS = 4500;

interface RoomMember {
  id: string;
  name: string;
  carId: string;
  isHost: boolean;
  ready: boolean;
  connected: boolean;
  ws: WebSocket | null;
  disconnectTimer: NodeJS.Timeout | null;
}

interface LanRoom {
  code: string;
  hostId: string;
  mapId: string;
  inRace: boolean;
  raceSeq: number;
  members: Map<string, RoomMember>;
}

interface ClientSocketMeta {
  roomCode: string;
  playerId: string;
}

interface AliveWebSocket extends WebSocket {
  isAlive?: boolean;
}

const rooms = new Map<string, LanRoom>();
const clientMeta = new WeakMap<WebSocket, ClientSocketMeta>();
let wssRef: WebSocketServer | null = null;

function getLocalLanIps(): string[] {
  const result: string[] = [];
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        result.push(net.address);
      }
    }
  }
  return result;
}

function serializeRoom(room: LanRoom) {
  const players = Array.from(room.members.values()).map((m, idx) => ({
    id: m.id,
    name: m.name,
    carId: m.carId,
    isHost: m.id === room.hostId,
    ready: m.ready,
    connected: m.connected,
    gridSlot: idx,
  }));
  return {
    code: room.code,
    hostId: room.hostId,
    hostName: room.members.get(room.hostId)?.name || players[0]?.name || 'Host',
    mapId: room.mapId,
    maxPlayers: MAX_ROOM_PLAYERS,
    inRace: room.inRace,
    raceSeq: room.raceSeq,
    players,
  };
}

function serializeRoomList() {
  return Array.from(rooms.values()).map((r) => ({
    code: r.code,
    hostName: r.members.get(r.hostId)?.name || 'Host',
    mapId: r.mapId,
    playerCount: Array.from(r.members.values()).filter((m) => m.connected).length,
    maxPlayers: MAX_ROOM_PLAYERS,
    inRace: r.inRace,
  }));
}

function sendJson(ws: WebSocket | null, payload: object) {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  ws.send(JSON.stringify(payload));
}

function broadcastRoom(room: LanRoom, payload: object, exclude?: WebSocket) {
  const raw = JSON.stringify(payload);
  for (const member of room.members.values()) {
    if (member.ws && member.ws !== exclude && member.ws.readyState === WebSocket.OPEN) {
      member.ws.send(raw);
    }
  }
}

function broadcastRoomListToLobby() {
  if (!wssRef) return;
  const raw = JSON.stringify({ type: 'room_list', rooms: serializeRoomList() });
  for (const client of wssRef.clients) {
    if (client.readyState === WebSocket.OPEN && !clientMeta.has(client)) {
      client.send(raw);
    }
  }
}

function promoteNextConnectedHost(room: LanRoom): RoomMember | null {
  let nextHost: RoomMember | null = null;
  for (const member of room.members.values()) {
    if (member.connected) {
      nextHost = member;
      break;
    }
  }
  if (!nextHost) {
    nextHost = room.members.values().next().value ?? null;
  }
  for (const member of room.members.values()) {
    member.isHost = Boolean(nextHost && member.id === nextHost.id);
  }
  if (nextHost) {
    room.hostId = nextHost.id;
    nextHost.ready = true;
  }
  return nextHost;
}

function finalizeMemberRemoval(roomCode: string, playerId: string, reason: 'left' | 'timeout') {
  const room = rooms.get(roomCode);
  if (!room) return;
  const member = room.members.get(playerId);
  if (!member) return;

  if (member.disconnectTimer) {
    clearTimeout(member.disconnectTimer);
    member.disconnectTimer = null;
  }

  const wasHost = room.hostId === playerId;
  const leftName = member.name;
  room.members.delete(playerId);

  if (room.members.size === 0) {
    rooms.delete(roomCode);
    broadcastRoomListToLobby();
    return;
  }

  let eventMsg =
    reason === 'timeout'
      ? `${leftName} disconnected (timed out).`
      : `${leftName} left the room.`;

  if (wasHost) {
    const nextHost = promoteNextConnectedHost(room);
    if (nextHost) {
      eventMsg = `${leftName} (Host) left. ${nextHost.name} is now the host.`;
    }
  }

  broadcastRoom(room, {
    type: 'room_event',
    level: reason === 'timeout' ? 'warning' : 'info',
    message: eventMsg,
  });
  broadcastRoom(room, { type: 'room_update', room: serializeRoom(room) });
  broadcastRoomListToLobby();
}

function detachSocket(ws: WebSocket, immediateRemove: boolean) {
  const meta = clientMeta.get(ws);
  if (!meta) return;
  clientMeta.delete(ws);

  const room = rooms.get(meta.roomCode);
  if (!room) return;
  const member = room.members.get(meta.playerId);
  if (!member) return;

  // Ignore stale socket close events after the member already reconnected on a new socket
  if (member.ws && member.ws !== ws) return;
  member.ws = null;

  if (immediateRemove) {
    finalizeMemberRemoval(meta.roomCode, meta.playerId, 'left');
    return;
  }

  // Mark disconnected and grant a brief reconnect grace window
  member.connected = false;
  if (member.disconnectTimer) clearTimeout(member.disconnectTimer);
  const graceMs = room.hostId === member.id ? HOST_MIGRATE_GRACE_MS : DISCONNECT_GRACE_MS;

  broadcastRoom(room, {
    type: 'room_event',
    level: 'warning',
    message: `${member.name} connection dropped. Waiting to reconnect...`,
  });
  broadcastRoom(room, { type: 'room_update', room: serializeRoom(room) });

  member.disconnectTimer = setTimeout(() => {
    finalizeMemberRemoval(meta.roomCode, meta.playerId, 'timeout');
  }, graceMs);
}

function generateRoomCode(): string {
  let code = '';
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
    code += ROOM_CODE_CHARS[Math.floor(Math.random() * ROOM_CODE_CHARS.length)];
  }
  return rooms.has(code) ? generateRoomCode() : code;
}

function ensureDistinctPlayerId(raw: unknown): string {
  const cleaned = sanitizePlayerId(raw);
  if (cleaned) return cleaned;
  return `drv_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

async function start() {
  const app = express();
  app.use(express.json());

  // Unauthenticated LAN discovery & health endpoint (CORS enabled for Android WebView pointing at host IP)
  app.get('/api/lan-info', (_req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      port: PORT,
      wsPath: '/ws/lan',
      addresses: getLocalLanIps(),
      activeRooms: rooms.size,
      rooms: serializeRoomList(),
    });
  });

  if (IS_PROD) {
    const distPath = path.join(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get(/.*/, (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({
    server,
    path: '/ws/lan',
    maxPayload: 8192,
  });
  wssRef = wss;

  // Periodic WebSocket ping/pong heartbeat to evict dead Wi-Fi / hotspot clients
  const heartbeat = setInterval(() => {
    for (const rawClient of wss.clients) {
      const client = rawClient as AliveWebSocket;
      if (client.isAlive === false) {
        detachSocket(client, false);
        client.terminate();
        continue;
      }
      client.isAlive = false;
      try {
        client.ping();
      } catch {
        detachSocket(client, false);
      }
    }
  }, SERVER_HEARTBEAT_INTERVAL_MS);

  wss.on('close', () => {
    clearInterval(heartbeat);
  });

  wss.on('connection', (rawWs) => {
    const ws = rawWs as AliveWebSocket;
    ws.isAlive = true;

    ws.on('pong', () => {
      ws.isAlive = true;
    });

    ws.on('message', (data) => {
      ws.isAlive = true;
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(data));
      } catch {
        sendJson(ws, { type: 'room_error', error: 'Invalid message format.' });
        return;
      }
      if (!msg || typeof msg !== 'object') return;

      const type = String(msg.type || '');

      if (type === 'ping') {
        sendJson(ws, { type: 'pong', ts: typeof msg.ts === 'number' ? msg.ts : Date.now() });
        return;
      }

      if (type === 'list_rooms') {
        sendJson(ws, { type: 'room_list', rooms: serializeRoomList() });
        return;
      }

      if (type === 'create_room') {
        detachSocket(ws, true);
        const code = generateRoomCode();
        const playerId = ensureDistinctPlayerId(msg.peerId ?? msg.playerId);
        const name = sanitizePlayerName(msg.name);
        const carId = sanitizeCarId(msg.carId);
        const mapId = sanitizeMapId(msg.mapId);

        const room: LanRoom = {
          code,
          hostId: playerId,
          mapId,
          inRace: false,
          raceSeq: 0,
          members: new Map([
            [
              playerId,
              {
                id: playerId,
                name,
                carId,
                isHost: true,
                ready: true,
                connected: true,
                ws,
                disconnectTimer: null,
              },
            ],
          ]),
        };
        rooms.set(code, room);
        clientMeta.set(ws, { roomCode: code, playerId });
        sendJson(ws, { type: 'room_update', room: serializeRoom(room) });
        sendJson(ws, {
          type: 'room_event',
          level: 'info',
          message: `Room ${code} created. Share this code with players on your Wi-Fi or hotspot.`,
        });
        broadcastRoomListToLobby();
        return;
      }

      if (type === 'join_room' || type === 'reconnect_room') {
        const isReconnect = type === 'reconnect_room';
        const code = normalizeRoomCode(msg.code);
        if (!isValidRoomCode(code)) {
          sendJson(ws, {
            type: 'room_error',
            code: 'INVALID_CODE',
            error: 'Enter a valid 4-character Room ID (letters and numbers).',
          });
          return;
        }

        const room = rooms.get(code);
        if (!room) {
          sendJson(ws, {
            type: 'room_error',
            code: 'ROOM_NOT_FOUND',
            error: `Room "${code}" was not found. Check the Room ID on the host device.`,
          });
          return;
        }

        const playerId = ensureDistinctPlayerId(msg.peerId ?? msg.playerId);
        const name = sanitizePlayerName(msg.name);
        const carId = sanitizeCarId(msg.carId);
        const existingMember = room.members.get(playerId);

        // If already in a DIFFERENT room, leave it cleanly first
        const prevMeta = clientMeta.get(ws);
        if (prevMeta && (prevMeta.roomCode !== code || prevMeta.playerId !== playerId)) {
          detachSocket(ws, true);
        }

        if (existingMember) {
          // Deduplicate / cleanly re-attach returning player socket
          if (existingMember.disconnectTimer) {
            clearTimeout(existingMember.disconnectTimer);
            existingMember.disconnectTimer = null;
          }
          if (existingMember.ws && existingMember.ws !== ws) {
            const oldWs = existingMember.ws;
            clientMeta.delete(oldWs);
            try {
              oldWs.close(4001, 'Replaced by reconnected session');
            } catch {
              // ignore
            }
          }
          existingMember.ws = ws;
          existingMember.connected = true;
          existingMember.name = name;
          existingMember.carId = carId;
          clientMeta.set(ws, { roomCode: code, playerId });

          broadcastRoom(room, {
            type: 'room_event',
            level: 'info',
            message: isReconnect
              ? `${existingMember.name} reconnected.`
              : `${existingMember.name} rejoined the room.`,
          });
          broadcastRoom(room, { type: 'room_update', room: serializeRoom(room) });
          broadcastRoomListToLobby();
          return;
        }

        if (isReconnect) {
          sendJson(ws, {
            type: 'room_error',
            code: 'SESSION_EXPIRED',
            error: `Could not reconnect to Room "${code}". Your slot timed out.`,
          });
          return;
        }

        if (room.members.size >= MAX_ROOM_PLAYERS) {
          sendJson(ws, {
            type: 'room_error',
            code: 'ROOM_FULL',
            error: `Room "${code}" is full (${MAX_ROOM_PLAYERS}/${MAX_ROOM_PLAYERS} players).`,
          });
          return;
        }

        if (room.inRace) {
          sendJson(ws, {
            type: 'room_error',
            code: 'RACE_IN_PROGRESS',
            error: `Room "${code}" is currently racing. Wait until the race returns to lobby.`,
          });
          return;
        }

        room.members.set(playerId, {
          id: playerId,
          name,
          carId,
          isHost: false,
          ready: false,
          connected: true,
          ws,
          disconnectTimer: null,
        });
        clientMeta.set(ws, { roomCode: code, playerId });
        broadcastRoom(room, {
          type: 'room_event',
          level: 'info',
          message: `${name} joined the room.`,
        });
        broadcastRoom(room, { type: 'room_update', room: serializeRoom(room) });
        broadcastRoomListToLobby();
        return;
      }

      if (type === 'update_member') {
        const meta = clientMeta.get(ws);
        if (!meta) return;
        const room = rooms.get(meta.roomCode);
        const member = room?.members.get(meta.playerId);
        if (!room || !member) return;

        if (typeof msg.carId === 'string') member.carId = sanitizeCarId(msg.carId);
        if (typeof msg.name === 'string') member.name = sanitizePlayerName(msg.name);
        if (typeof msg.ready === 'boolean') member.ready = member.isHost ? true : msg.ready;
        if (typeof msg.mapId === 'string' && room.hostId === member.id) {
          room.mapId = sanitizeMapId(msg.mapId);
        }
        broadcastRoom(room, { type: 'room_update', room: serializeRoom(room) });
        broadcastRoomListToLobby();
        return;
      }

      if (type === 'start_race') {
        const meta = clientMeta.get(ws);
        if (!meta) return;
        const room = rooms.get(meta.roomCode);
        if (!room) return;
        if (room.hostId !== meta.playerId) {
          sendJson(ws, {
            type: 'room_error',
            code: 'HOST_ONLY',
            error: 'Only the room host can start the race.',
          });
          return;
        }
        const connectedMembers = Array.from(room.members.values()).filter((m) => m.connected);
        const unready = connectedMembers.filter((m) => !m.isHost && !m.ready);
        if (unready.length > 0) {
          sendJson(ws, {
            type: 'room_error',
            code: 'PLAYERS_NOT_READY',
            error: `Waiting for ${unready.map((u) => u.name).join(', ')} to mark Ready.`,
          });
          return;
        }
        room.inRace = true;
        room.raceSeq += 1;
        broadcastRoom(room, {
          type: 'race_start',
          mapId: room.mapId,
          raceSeq: room.raceSeq,
          room: serializeRoom(room),
        });
        broadcastRoomListToLobby();
        return;
      }

      if (type === 'return_to_lobby') {
        const meta = clientMeta.get(ws);
        if (!meta) return;
        const room = rooms.get(meta.roomCode);
        if (!room) return;
        if (room.hostId === meta.playerId) {
          room.inRace = false;
          for (const m of room.members.values()) {
            m.ready = m.id === room.hostId;
          }
          broadcastRoom(room, {
            type: 'room_event',
            level: 'info',
            message: 'Host returned the room to lobby.',
          });
          broadcastRoom(room, { type: 'room_update', room: serializeRoom(room) });
          broadcastRoomListToLobby();
        }
        return;
      }

      if (type === 'leave_room') {
        detachSocket(ws, true);
        sendJson(ws, { type: 'room_left' });
        return;
      }

      if (type === 'peer_state') {
        const meta = clientMeta.get(ws);
        if (!meta) return;
        const room = rooms.get(meta.roomCode);
        const member = room?.members.get(meta.playerId);
        if (!room || !member) return;

        const cleanState = sanitizePeerState(
          msg.state,
          meta.playerId,
          member.name,
          sanitizeCarId(member.carId)
        );
        if (!cleanState) return;
        member.carId = cleanState.carId;
        broadcastRoom(room, { type: 'peer_state', state: cleanState }, ws);
      }
    });

    ws.on('close', () => detachSocket(ws, false));
    ws.on('error', () => detachSocket(ws, false));
  });

  server.listen(PORT, '0.0.0.0', () => {
    const ips = getLocalLanIps();
    console.log(`Extreme Horizon LAN server listening on http://0.0.0.0:${PORT}`);
    if (ips.length > 0) {
      console.log(`Local Wi-Fi / Hotspot address: http://${ips[0]}:${PORT}`);
    }
  });
}

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
