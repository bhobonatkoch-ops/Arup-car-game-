import { AlertCircle, ArrowLeft, Copy, Play, RefreshCw, Users, Wifi, WifiOff } from 'lucide-react';
import { useState } from 'react';
import { CAR_CATALOG } from '../game/cars';
import { MAP_CATALOG } from '../game/maps';
import type { LanConnectionStatus, LanServerInfo, RoomSummary } from '../game/multiplayer';
import type { CarId, MapId, MultiplayerRoomInfo, PlayerProfile } from '../game/types';

interface MultiplayerPanelProps {
  profile: PlayerProfile;
  selectedCarId: CarId;
  selectedMapId: MapId;
  room: MultiplayerRoomInfo | null;
  status: LanConnectionStatus;
  error: string | null;
  lanInfo: LanServerInfo | null;
  availableRooms: RoomSummary[];
  onCreateRoom: () => void;
  onJoinRoom: (code: string) => void;
  onLeaveRoom: () => void;
  onStartRace: () => void;
  onRefreshRooms: () => void;
  onReconnect: () => void;
  onBack: () => void;
}

const STATUS_LABELS: Record<LanConnectionStatus, string> = {
  connected: 'LAN Server Connected',
  connecting: 'Connecting...',
  'fallback-local': 'Local Same-Device Mode',
  disconnected: 'Disconnected',
};

export function MultiplayerPanel({
  profile,
  selectedCarId,
  selectedMapId,
  room,
  status,
  error,
  lanInfo,
  availableRooms,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onStartRace,
  onRefreshRooms,
  onReconnect,
  onBack,
}: MultiplayerPanelProps) {
  const [joinCode, setJoinCode] = useState('');
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);
  const car = CAR_CATALOG.find((c) => c.id === selectedCarId) || CAR_CATALOG[0];
  const map = MAP_CATALOG.find((m) => m.id === (room?.mapId ?? selectedMapId)) || MAP_CATALOG[0];

  const handleCopy = (val: string) => {
    navigator.clipboard?.writeText(val).catch(() => {});
    setCopiedUrl(val);
    window.setTimeout(() => setCopiedUrl(null), 1600);
  };

  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-between bg-[#0b0d10]/96 p-4 sm:p-6 overflow-y-auto ehr-scrollbar">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="flex min-h-[42px] items-center gap-2 rounded-lg border border-white/15 bg-[#121721] px-4 text-sm font-semibold text-white hover:border-amber-400/70"
        >
          <ArrowLeft className="h-4 w-4" />
          Lobby
        </button>

        <h2 className="font-display text-xl sm:text-2xl font-bold text-white">
          Local Network Multiplayer
        </h2>

        <div className="flex items-center gap-2 text-xs">
          {status === 'connected' ? (
            <Wifi className="h-4 w-4 text-emerald-400" />
          ) : (
            <WifiOff className="h-4 w-4 text-amber-400" />
          )}
          <span className={status === 'connected' ? 'text-emerald-300' : 'text-amber-300'}>
            {STATUS_LABELS[status]}
          </span>
          {status !== 'connected' && status !== 'connecting' && (
            <button
              type="button"
              onClick={onReconnect}
              aria-label="Reconnect to LAN server"
              className="rounded border border-white/15 bg-[#121721] p-1.5 text-slate-200 hover:border-amber-400"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      <div className="mx-auto my-auto w-full max-w-3xl py-5 space-y-4">
        {error && (
          <div className="flex items-center gap-2.5 rounded-lg border border-red-400/45 bg-red-500/12 px-4 py-2.5 text-xs text-red-200">
            <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
            <span>{error}</span>
          </div>
        )}

        {/* Wi-Fi / Hotspot LAN address bar */}
        {lanInfo && lanInfo.addresses.length > 0 && (
          <div className="rounded-xl border border-white/10 bg-[#121721] px-4 py-3 flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs text-slate-300">
              <span className="font-semibold text-white">Same Wi-Fi / Hotspot URL: </span>
              <span className="font-mono-num text-amber-300">
                http://{lanInfo.addresses[0]}:{lanInfo.port}
              </span>
            </div>
            <button
              type="button"
              onClick={() => handleCopy(`http://${lanInfo.addresses[0]}:${lanInfo.port}`)}
              className="flex items-center gap-1.5 rounded-md border border-white/15 bg-[#0d1117] px-3 py-1.5 text-[11px] font-semibold text-slate-200 hover:border-amber-400"
            >
              <Copy className="h-3.5 w-3.5" />
              {copiedUrl ? 'Copied' : 'Copy Address'}
            </button>
          </div>
        )}

        {!room ? (
          <>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="rounded-xl border border-white/12 bg-[#121721] p-5 space-y-3">
                <h3 className="font-display text-lg font-bold text-white">
                  Host Local Room
                </h3>
                <p className="text-xs leading-relaxed text-slate-300">
                  Creates a live LAN room with a unique 4-character code. Other players connected to the same Wi-Fi network or mobile hotspot can join in real time.
                </p>
                <div className="border-t border-white/10 pt-2.5 text-xs text-slate-400">
                  Host: {profile.name} · {car.brand} {car.model} · {map.shortName}
                </div>
                <button
                  type="button"
                  onClick={onCreateRoom}
                  className="w-full min-h-[44px] rounded-lg bg-amber-500 font-display text-sm font-bold tracking-wider text-[#0b0d10] uppercase hover:bg-amber-400"
                >
                  Create Room
                </button>
              </div>

              <div className="rounded-xl border border-white/12 bg-[#121721] p-5 space-y-3">
                <h3 className="font-display text-lg font-bold text-white">
                  Join Local Room
                </h3>
                <p className="text-xs leading-relaxed text-slate-300">
                  Enter the room code shown on the host device. Invalid or full room codes report an immediate error.
                </p>
                <input
                  type="text"
                  maxLength={6}
                  placeholder="Enter code (e.g. A7K2)"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  className="w-full rounded-lg border border-white/15 bg-[#0b0d10] px-3.5 py-2.5 font-mono-num text-sm uppercase tracking-widest text-white outline-none focus:border-amber-400"
                />
                <button
                  type="button"
                  disabled={joinCode.trim().length < 4}
                  onClick={() => onJoinRoom(joinCode)}
                  className="w-full min-h-[44px] rounded-lg border border-white/15 bg-[#1b2230] font-display text-sm font-bold tracking-wider text-white uppercase hover:border-amber-400 disabled:opacity-40"
                >
                  Join Room
                </button>
              </div>
            </div>

            {/* Real discoverable rooms on the LAN server (zero fake entries!) */}
            {status === 'connected' && (
              <div className="rounded-xl border border-white/10 bg-[#121721] p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-white">
                    Active Rooms on Network ({availableRooms.length})
                  </span>
                  <button
                    type="button"
                    onClick={onRefreshRooms}
                    className="flex items-center gap-1 text-[11px] text-amber-300 hover:text-amber-200"
                  >
                    <RefreshCw className="h-3 w-3" />
                    Refresh
                  </button>
                </div>
                {availableRooms.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    No active rooms found right now. Create one above to host a local race.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {availableRooms.map((r) => (
                      <div
                        key={r.code}
                        className="flex items-center justify-between rounded-lg border border-white/8 bg-[#0d1117] px-3 py-2"
                      >
                        <div className="text-xs">
                          <span className="font-mono-num font-bold text-amber-400">{r.code}</span>
                          <span className="mx-2 text-slate-500">·</span>
                          <span className="text-white">{r.hostName}</span>
                          <span className="mx-2 text-slate-500">·</span>
                          <span className="text-slate-400">
                            {MAP_CATALOG.find((m) => m.id === r.mapId)?.shortName ?? r.mapId} · {r.playerCount} player{r.playerCount === 1 ? '' : 's'}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => onJoinRoom(r.code)}
                          className="rounded-md bg-amber-500/20 px-3 py-1 text-xs font-semibold text-amber-300 hover:bg-amber-500/30"
                        >
                          Join
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </>
        ) : (
          <div className="rounded-xl border border-amber-400/50 bg-[#121721] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
              <div>
                <div className="text-xs text-slate-400">Room Code</div>
                <div className="flex items-center gap-3">
                  <span className="font-mono-num text-3xl font-bold tracking-widest text-amber-400">
                    {room.code}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopy(room.code)}
                    className="rounded border border-white/15 bg-[#0d1117] px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:border-amber-400"
                  >
                    {copiedUrl === room.code ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </div>
              <div className="text-right text-xs text-slate-300">
                <div>Map: {map.name}</div>
                <div className="mt-0.5 text-slate-400">
                  {room.players.length} real player{room.players.length === 1 ? '' : 's'} connected
                </div>
              </div>
            </div>

            <div className="space-y-2">
              {room.players.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between rounded-lg border border-white/8 bg-[#0d1117] px-3.5 py-2.5"
                >
                  <div className="flex items-center gap-2.5">
                    <Users className="h-4 w-4 text-amber-400" />
                    <span className="text-sm font-semibold text-white">{p.name}</span>
                    {p.isHost && (
                      <span className="text-[11px] font-medium text-amber-400">Host</span>
                    )}
                  </div>
                  <span className="text-xs text-slate-300 capitalize">
                    {CAR_CATALOG.find((c) => c.id === p.carId)?.brand ?? p.carId}
                  </span>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap gap-2 pt-2">
              <button
                type="button"
                onClick={onStartRace}
                className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-lg bg-amber-500 font-display text-sm font-bold tracking-wider text-[#0b0d10] uppercase hover:bg-amber-400"
              >
                <Play className="h-4 w-4 fill-current" />
                Start Local Race
              </button>
              <button
                type="button"
                onClick={onLeaveRoom}
                className="min-h-[44px] rounded-lg border border-white/15 bg-[#0d1117] px-5 text-sm font-semibold text-slate-300 hover:border-red-400 hover:text-white"
              >
                Leave Room
              </button>
            </div>
          </div>
        )}
      </div>

      <p className="text-center text-xs text-slate-400">
        Zero bots or fake players. Syncs live via local Wi-Fi/hotspot WebSocket relay, with BroadcastChannel fallback for offline same-device play.
      </p>
    </div>
  );
}
