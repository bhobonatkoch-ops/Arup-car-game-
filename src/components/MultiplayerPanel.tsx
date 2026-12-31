import {
  AlertCircle,
  ArrowLeft,
  Check,
  Clock,
  Copy,
  Crown,
  Play,
  RefreshCw,
  Server,
  Share2,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useState } from 'react';
import { CAR_CATALOG } from '../game/cars';
import { MAP_CATALOG } from '../game/maps';
import type {
  LanConnectionStatus,
  LanServerInfo,
  RoomEventNotice,
  RoomSummary,
} from '../game/multiplayer';
import type { CarId, MapId, MultiplayerRoomInfo, PlayerProfile } from '../game/types';

interface MultiplayerPanelProps {
  profile: PlayerProfile;
  myPeerId: string;
  selectedCarId: CarId;
  selectedMapId: MapId;
  room: MultiplayerRoomInfo | null;
  status: LanConnectionStatus;
  pingMs: number | null;
  error: string | null;
  notice: RoomEventNotice | null;
  lanInfo: LanServerInfo | null;
  serverUrl: string;
  availableRooms: RoomSummary[];
  onCreateRoom: () => void;
  onJoinRoom: (code: string) => void;
  onLeaveRoom: () => void;
  onToggleReady: () => void;
  onChangeMap: (mapId: MapId) => void;
  onStartRace: () => void;
  onRefreshRooms: () => void;
  onReconnect: () => void;
  onSaveServerUrl: (url: string) => { ok: boolean; error?: string };
  onBack: () => void;
}

const STATUS_LABELS: Record<LanConnectionStatus, string> = {
  connected: 'LAN Server Connected',
  connecting: 'Connecting...',
  reconnecting: 'Reconnecting...',
  'fallback-local': 'Same-Device Tab Mode',
  disconnected: 'Disconnected',
};

export function MultiplayerPanel({
  profile,
  myPeerId,
  selectedCarId,
  selectedMapId,
  room,
  status,
  pingMs,
  error,
  notice,
  lanInfo,
  serverUrl,
  availableRooms,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onToggleReady,
  onChangeMap,
  onStartRace,
  onRefreshRooms,
  onReconnect,
  onSaveServerUrl,
  onBack,
}: MultiplayerPanelProps) {
  const [joinCode, setJoinCode] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showServerConfig, setShowServerConfig] = useState(false);
  const [serverDraft, setServerDraft] = useState(serverUrl);
  const [serverError, setServerError] = useState<string | null>(null);

  const car = CAR_CATALOG.find((c) => c.id === selectedCarId) || CAR_CATALOG[0];
  const map = MAP_CATALOG.find((m) => m.id === (room?.mapId ?? selectedMapId)) || MAP_CATALOG[0];

  const isHost = Boolean(
    room &&
      (room.hostId
        ? room.hostId === myPeerId
        : room.players.find((p) => p.id === myPeerId)?.isHost)
  );
  const myPlayer = room?.players.find((p) => p.id === myPeerId);
  const unreadyPlayers = room ? room.players.filter((p) => !p.isHost && p.connected !== false && !p.ready) : [];
  const canHostStart = Boolean(room && isHost && unreadyPlayers.length === 0);

  const handleCopy = (val: string, key: string) => {
    navigator.clipboard?.writeText(val).catch(() => {});
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 1600);
  };

  const handleShareRoom = (code: string) => {
    const shareHost =
      lanInfo && lanInfo.addresses.length > 0
        ? `http://${lanInfo.addresses[0]}:${lanInfo.port}`
        : serverUrl || '';
    const text = shareHost
      ? `Join my Extreme Horizon Racing room: ${code}\nWi-Fi / Hotspot URL: ${shareHost}`
      : `Join my Extreme Horizon Racing room: ${code}`;

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      navigator.share({ title: 'Extreme Horizon Racing Room', text }).catch(() => {
        handleCopy(text, 'share');
      });
      return;
    }
    handleCopy(text, 'share');
  };

  const handleSaveServer = () => {
    const res = onSaveServerUrl(serverDraft);
    if (!res.ok) {
      setServerError(res.error || 'Invalid server URL.');
      return;
    }
    setServerError(null);
    setShowServerConfig(false);
  };

  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-between bg-[#0b0d10]/96 p-4 sm:p-6 overflow-y-auto ehr-scrollbar">
      {/* Header */}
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
          <span
            data-testid="mp-status-label"
            className={status === 'connected' ? 'text-emerald-300' : 'text-amber-300'}
          >
            {STATUS_LABELS[status]}
            {status === 'connected' && pingMs !== null ? ` · ${pingMs} ms` : ''}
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

      {/* Main Content */}
      <div className="mx-auto my-auto w-full max-w-3xl py-5 space-y-4">
        {error && (
          <div
            role="alert"
            data-testid="mp-error"
            className="flex items-center gap-2.5 rounded-lg border border-red-400/45 bg-red-500/12 px-4 py-2.5 text-xs text-red-200"
          >
            <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
            <span>{error}</span>
          </div>
        )}

        {notice && !error && (
          <div
            data-testid="mp-notice"
            className={`flex items-center gap-2 rounded-lg border px-4 py-2 text-xs ${
              notice.level === 'warning'
                ? 'border-amber-400/40 bg-amber-500/10 text-amber-200'
                : 'border-sky-400/35 bg-sky-500/10 text-sky-200'
            }`}
          >
            <span>{notice.message}</span>
          </div>
        )}

        {/* Wi-Fi / Hotspot LAN address & custom host server configuration */}
        <div className="rounded-xl border border-white/10 bg-[#121721] px-4 py-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs text-slate-300">
              {lanInfo && lanInfo.addresses.length > 0 ? (
                <>
                  <span className="font-semibold text-white">Wi-Fi / Hotspot URL: </span>
                  <span className="font-mono-num text-amber-300">
                    http://{lanInfo.addresses[0]}:{lanInfo.port}
                  </span>
                </>
              ) : serverUrl ? (
                <>
                  <span className="font-semibold text-white">Host Server: </span>
                  <span className="font-mono-num text-amber-300">{serverUrl}</span>
                </>
              ) : (
                <span className="text-slate-400">
                  Connecting via same origin. On Android APK, set the host device&apos;s Wi-Fi / Hotspot IP below.
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              {lanInfo && lanInfo.addresses.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    handleCopy(`http://${lanInfo.addresses[0]}:${lanInfo.port}`, 'lan-url')
                  }
                  className="flex items-center gap-1.5 rounded-md border border-white/15 bg-[#0d1117] px-3 py-1.5 text-[11px] font-semibold text-slate-200 hover:border-amber-400"
                >
                  <Copy className="h-3.5 w-3.5" />
                  {copiedKey === 'lan-url' ? 'Copied' : 'Copy URL'}
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowServerConfig((v) => !v)}
                className="flex items-center gap-1.5 rounded-md border border-white/15 bg-[#0d1117] px-3 py-1.5 text-[11px] font-semibold text-slate-200 hover:border-amber-400"
              >
                <Server className="h-3.5 w-3.5" />
                Host IP
              </button>
            </div>
          </div>

          {showServerConfig && (
            <div className="border-t border-white/10 pt-2.5 space-y-2">
              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  aria-label="Host LAN server address"
                  placeholder="e.g. 192.168.43.1:3000 (blank = auto)"
                  value={serverDraft}
                  onChange={(e) => {
                    setServerDraft(e.target.value);
                    setServerError(null);
                  }}
                  className="flex-1 min-w-[210px] rounded-lg border border-white/15 bg-[#0b0d10] px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
                />
                <button
                  type="button"
                  onClick={handleSaveServer}
                  className="rounded-lg bg-amber-500 px-4 py-2 text-xs font-bold text-[#0b0d10] hover:bg-amber-400"
                >
                  Connect
                </button>
              </div>
              {serverError && <p className="text-[11px] text-red-300">{serverError}</p>}
            </div>
          )}
        </div>

        {!room ? (
          <>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="rounded-xl border border-white/12 bg-[#121721] p-5 space-y-3">
                <h3 className="font-display text-lg font-bold text-white">Host Local Room</h3>
                <p className="text-xs leading-relaxed text-slate-300">
                  Creates a live room with a unique 4-character Room ID. Share it with friends on the same Wi-Fi network or mobile hotspot.
                </p>
                <div className="border-t border-white/10 pt-2.5 text-xs text-slate-400">
                  Host: {profile.name} · {car.brand} {car.model} · {map.shortName}
                </div>
                <button
                  type="button"
                  data-testid="create-room-btn"
                  onClick={onCreateRoom}
                  className="w-full min-h-[44px] rounded-lg bg-amber-500 font-display text-sm font-bold tracking-wider text-[#0b0d10] uppercase hover:bg-amber-400"
                >
                  Create Room
                </button>
              </div>

              <div className="rounded-xl border border-white/12 bg-[#121721] p-5 space-y-3">
                <h3 className="font-display text-lg font-bold text-white">Join Local Room</h3>
                <p className="text-xs leading-relaxed text-slate-300">
                  Enter the Room ID shown on the host device. Invalid, full, or in-progress rooms report an immediate error.
                </p>
                <input
                  type="text"
                  maxLength={6}
                  aria-label="Room ID"
                  placeholder="Enter Room ID (e.g. A7K2)"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && joinCode.trim().length >= 4) {
                      onJoinRoom(joinCode);
                    }
                  }}
                  className="w-full rounded-lg border border-white/15 bg-[#0b0d10] px-3.5 py-2.5 font-mono-num text-sm uppercase tracking-widest text-white outline-none focus:border-amber-400"
                />
                <button
                  type="button"
                  data-testid="join-room-btn"
                  disabled={joinCode.trim().length < 4}
                  onClick={() => onJoinRoom(joinCode)}
                  className="w-full min-h-[44px] rounded-lg border border-white/15 bg-[#1b2230] font-display text-sm font-bold tracking-wider text-white uppercase hover:border-amber-400 disabled:opacity-40"
                >
                  Join Room
                </button>
              </div>
            </div>

            {/* Real discoverable rooms on the network */}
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
                  No active rooms found right now. Create one above to host a race.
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
                          {MAP_CATALOG.find((m) => m.id === r.mapId)?.shortName ?? r.mapId} ·{' '}
                          {r.playerCount}/{r.maxPlayers ?? 8}
                          {r.inRace ? ' · In Race' : ''}
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={r.inRace || r.playerCount >= (r.maxPlayers ?? 8)}
                        onClick={() => onJoinRoom(r.code)}
                        className="rounded-md bg-amber-500/20 px-3 py-1 text-xs font-semibold text-amber-300 hover:bg-amber-500/30 disabled:opacity-40"
                      >
                        {r.inRace ? 'Racing' : 'Join'}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        ) : (
          <div className="rounded-xl border border-amber-400/50 bg-[#121721] p-5 space-y-4">
            {/* Room Code + Share + Map */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
              <div>
                <div className="text-xs text-slate-400">Room ID</div>
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    data-testid="room-code"
                    className="font-mono-num text-3xl font-bold tracking-widest text-amber-400"
                  >
                    {room.code}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopy(room.code, 'code')}
                    className="rounded border border-white/15 bg-[#0d1117] px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:border-amber-400"
                  >
                    {copiedKey === 'code' ? 'Copied' : 'Copy'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleShareRoom(room.code)}
                    className="flex items-center gap-1 rounded border border-white/15 bg-[#0d1117] px-2.5 py-1 text-[11px] font-semibold text-amber-300 hover:border-amber-400"
                  >
                    <Share2 className="h-3 w-3" />
                    {copiedKey === 'share' ? 'Shared!' : 'Share'}
                  </button>
                </div>
              </div>

              <div className="text-right text-xs text-slate-300 space-y-1">
                {isHost ? (
                  <label className="flex items-center justify-end gap-2">
                    <span className="text-slate-400">Track:</span>
                    <select
                      aria-label="Select race map"
                      value={room.mapId}
                      onChange={(e) => onChangeMap(e.target.value as MapId)}
                      className="rounded-md border border-white/15 bg-[#0d1117] px-2 py-1 text-xs font-semibold text-white outline-none focus:border-amber-400"
                    >
                      {MAP_CATALOG.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.shortName} ({m.lengthLabel})
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <div>Map: {map.name}</div>
                )}
                <div className="text-slate-400">
                  {room.players.length}/{room.maxPlayers ?? 8} player
                  {room.players.length === 1 ? '' : 's'} connected
                </div>
              </div>
            </div>

            {/* Player List (host always first) */}
            <div className="space-y-2" data-testid="room-player-list">
              {[...room.players]
                .sort((a, b) => Number(b.isHost) - Number(a.isHost))
                .map((p) => {
                  const pCar = CAR_CATALOG.find((c) => c.id === p.carId);
                  const isMe = p.id === myPeerId;
                  const online = p.connected !== false;
                  return (
                    <div
                      key={p.id}
                      className={`flex items-center justify-between rounded-lg border px-3.5 py-2.5 ${
                        isMe
                          ? 'border-amber-400/40 bg-[#151c28]'
                          : 'border-white/8 bg-[#0d1117]'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {p.isHost ? (
                          <Crown className="h-4 w-4 shrink-0 text-amber-400" />
                        ) : (
                          <Users className="h-4 w-4 shrink-0 text-slate-400" />
                        )}
                        <span className="truncate text-sm font-semibold text-white">
                          {p.name}
                          {isMe ? ' (You)' : ''}
                        </span>
                        {p.isHost && (
                          <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold uppercase text-amber-300">
                            Host
                          </span>
                        )}
                        {!online && (
                          <span className="rounded bg-red-500/20 px-1.5 py-0.5 text-[10px] font-bold uppercase text-red-300">
                            Reconnecting
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <span className="hidden sm:inline text-xs text-slate-300">
                          {pCar ? `${pCar.brand} ${pCar.model}` : p.carId}
                        </span>
                        <span
                          className={`flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-semibold ${
                            p.isHost || p.ready
                              ? 'bg-emerald-500/18 text-emerald-300'
                              : 'bg-slate-700/60 text-slate-300'
                          }`}
                        >
                          {p.isHost || p.ready ? (
                            <>
                              <Check className="h-3 w-3" />
                              Ready
                            </>
                          ) : (
                            <>
                              <Clock className="h-3 w-3" />
                              Not Ready
                            </>
                          )}
                        </span>
                      </div>
                    </div>
                  );
                })}
            </div>

            {/* Action Bar */}
            <div className="flex flex-wrap gap-2 pt-2">
              {isHost ? (
                <button
                  type="button"
                  data-testid="start-room-race-btn"
                  disabled={!canHostStart}
                  onClick={onStartRace}
                  className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-lg bg-amber-500 font-display text-sm font-bold tracking-wider text-[#0b0d10] uppercase hover:bg-amber-400 disabled:opacity-45"
                >
                  <Play className="h-4 w-4 fill-current" />
                  {canHostStart
                    ? 'Start Race'
                    : `Waiting for ${unreadyPlayers.length} player${unreadyPlayers.length === 1 ? '' : 's'}`}
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    data-testid="ready-toggle-btn"
                    onClick={onToggleReady}
                    className={`flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-lg font-display text-sm font-bold tracking-wider uppercase transition-colors ${
                      myPlayer?.ready
                        ? 'border border-emerald-400/60 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30'
                        : 'bg-amber-500 text-[#0b0d10] hover:bg-amber-400'
                    }`}
                  >
                    <Check className="h-4 w-4" />
                    {myPlayer?.ready ? 'Ready (Click to Cancel)' : 'Mark Ready'}
                  </button>
                  <div className="flex min-h-[44px] items-center rounded-lg border border-white/10 bg-[#0d1117] px-3 text-xs text-slate-300">
                    Host starts race
                  </div>
                </>
              )}

              <button
                type="button"
                data-testid="leave-room-btn"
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
        Real WebSocket LAN sync for Wi-Fi / hotspot play (zero bots). Falls back to validated BroadcastChannel rooms when testing across tabs on one device.
      </p>
    </div>
  );
}
