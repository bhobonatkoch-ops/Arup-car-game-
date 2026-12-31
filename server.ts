import express from 'express';
import http from 'http';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocket, WebSocketServer } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

interface RoomMember {
  id: string;
  name: string;
  carId: string;
  isHost: boolean;
  ready: boolean;
  ws: WebSocket;
}

interface LanRoom {
  code: string;
  hostId: string;
  mapId: string;
  inRace: boolean;
  members: Map<string, RoomMember>;
}

const rooms = new Map<string, LanRoom>();
const clientMeta = new WeakMap<WebSocket, { roomCode: string; playerId: string }>();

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
  return {
    code: room.code,
    hostName: room.members.get(room.hostId)?.name || 'Host',
    mapId: room.mapId,
    inRace: room.inRace,
    players: Array.from(room.members.values()).map((m) => ({
      id: m.id,
      name: m.name,
      carId: m.carId,
      isHost: m.isHost,
      ready: m.ready,
    })),
  };
}

function broadcastRoom(room: LanRoom, payload: object, exclude?: WebSocket) {
  const raw = JSON.stringify(payload);
  for (const member of room.members.values()) {
    if (member.ws !== exclude && member.ws.readyState === WebSocket.OPEN) {
      member.ws.send(raw);
    }
  }
}

function removeClientFromRoom(ws: WebSocket) {
  const meta = clientMeta.get(ws);
  if (!meta) return;
  clientMeta.delete(ws);

  const room = rooms.get(meta.roomCode);
  if (!room) return;
  room.members.delete(meta.playerId);

  if (room.members.size === 0) {
    rooms.delete(meta.roomCode);
    return;
  }

  // Promote a new host if the host disconnected
  if (room.hostId === meta.playerId) {
    const nextHost = room.members.values().next().value as RoomMember | undefined;
    if (nextHost) {
      room.hostId = nextHost.id;
      nextHost.isHost = true;
    }
  }

  broadcastRoom(room, { type: 'room_update', room: serializeRoom(room) });
}

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return rooms.has(code) ? generateRoomCode() : code;
}

async function start() {
  const app = express();
  app.use(express.json());

  // Lightweight LAN discovery & health endpoint (no external dependencies)
  app.get('/api/lan-info', (_req, res) => {
    res.json({
      ok: true,
      port: PORT,
      addresses: getLocalLanIps(),
      activeRooms: rooms.size,
      rooms: Array.from(rooms.values()).map((r) => ({
        code: r.code,
        hostName: r.members.get(r.hostId)?.name || 'Host',
        mapId: r.mapId,
        playerCount: r.members.size,
        inRace: r.inRace,
      })),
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
  const wss = new WebSocketServer({ server, path: '/ws/lan' });

  wss.on('connection', (ws) => {
    ws.on('message', (data) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(data));
      } catch {
        ws.send(JSON.stringify({ type: 'error', message: 'Invalid JSON payload.' }));
        return;
      }

      const type = String(msg.type || '');

      if (type === 'list_rooms') {
        const list = Array.from(rooms.values()).map((r) => ({
          code: r.code,
          hostName: r.members.get(r.hostId)?.name || 'Host',
          mapId: r.mapId,
          playerCount: r.members.size,
          inRace: r.inRace,
        }));
        ws.send(JSON.stringify({ type: 'room_list', rooms: list }));
        return;
      }

      if (type === 'create_room') {
        removeClientFromRoom(ws);
        const code = generateRoomCode();
        const playerId = String(msg.peerId || msg.playerId || `drv_${Date.now()}`);
        const name = String(msg.name || 'Driver').slice(0, 24);
        const carId = String(msg.carId || 'lamborghini');
        const mapId = String(msg.mapId || 'zigzag-drag');

        const room: LanRoom = {
          code,
          hostId: playerId,
          mapId,
          inRace: false,
          members: new Map([
            [playerId, { id: playerId, name, carId, isHost: true, ready: true, ws }],
          ]),
        };
        rooms.set(code, room);
        clientMeta.set(ws, { roomCode: code, playerId });
        ws.send(JSON.stringify({ type: 'room_update', room: serializeRoom(room) }));
        return;
      }

      if (type === 'join_room') {
        const code = String(msg.code || '').trim().toUpperCase();
        const room = rooms.get(code);
        if (!room) {
          ws.send(
            JSON.stringify({
              type: 'room_error',
              error: `Room "${code}" was not found on this local network.`,
            })
          );
          return;
        }
        if (room.members.size >= 8) {
          ws.send(
            JSON.stringify({
              type: 'room_error',
              error: `Room "${code}" is full (8 players max).`,
            })
          );
          return;
        }
        removeClientFromRoom(ws);
        const playerId = String(msg.peerId || msg.playerId || `drv_${Date.now()}`);
        const name = String(msg.name || 'Driver').slice(0, 24);
        const carId = String(msg.carId || 'lamborghini');
        room.members.set(playerId, {
          id: playerId,
          name,
          carId,
          isHost: false,
          ready: true,
          ws,
        });
        clientMeta.set(ws, { roomCode: code, playerId });
        broadcastRoom(room, { type: 'room_update', room: serializeRoom(room) });
        return;
      }

      if (type === 'update_member') {
        const meta = clientMeta.get(ws);
        if (!meta) return;
        const room = rooms.get(meta.roomCode);
        const member = room?.members.get(meta.playerId);
        if (!room || !member) return;
        if (typeof msg.carId === 'string') member.carId = msg.carId;
        if (typeof msg.name === 'string') member.name = msg.name.slice(0, 24);
        if (typeof msg.mapId === 'string' && member.isHost) room.mapId = msg.mapId;
        broadcastRoom(room, { type: 'room_update', room: serializeRoom(room) });
        return;
      }

      if (type === 'start_race') {
        const meta = clientMeta.get(ws);
        if (!meta) return;
        const room = rooms.get(meta.roomCode);
        if (!room || room.hostId !== meta.playerId) return;
        room.inRace = true;
        broadcastRoom(room, { type: 'race_start', mapId: room.mapId, room: serializeRoom(room) });
        return;
      }

      if (type === 'leave_room') {
        removeClientFromRoom(ws);
        ws.send(JSON.stringify({ type: 'room_left' }));
        return;
      }

      if (type === 'peer_state') {
        const meta = clientMeta.get(ws);
        if (!meta) return;
        const room = rooms.get(meta.roomCode);
        if (!room) return;
        broadcastRoom(room, { type: 'peer_state', state: msg.state }, ws);
      }
    });

    ws.on('close', () => removeClientFromRoom(ws));
    ws.on('error', () => removeClientFromRoom(ws));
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
