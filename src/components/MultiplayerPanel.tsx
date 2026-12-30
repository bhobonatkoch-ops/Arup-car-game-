import { ArrowLeft, Play, Users, Wifi } from 'lucide-react';
import { useState } from 'react';
import { CAR_CATALOG } from '../game/cars';
import { MAP_CATALOG } from '../game/maps';
import type { CarId, MapId, MultiplayerRoomInfo, PlayerProfile } from '../game/types';

interface MultiplayerPanelProps {
  profile: PlayerProfile;
  selectedCarId: CarId;
  selectedMapId: MapId;
  room: MultiplayerRoomInfo | null;
  onCreateRoom: () => void;
  onJoinRoom: (code: string) => void;
  onLeaveRoom: () => void;
  onStartRace: () => void;
  onBack: () => void;
}

export function MultiplayerPanel({
  profile,
  selectedCarId,
  selectedMapId,
  room,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onStartRace,
  onBack,
}: MultiplayerPanelProps) {
  const [joinCode, setJoinCode] = useState('');
  const car = CAR_CATALOG.find((c) => c.id === selectedCarId) || CAR_CATALOG[0];
  const map = MAP_CATALOG.find((m) => m.id === selectedMapId) || MAP_CATALOG[0];

  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-between bg-[#0b0d10]/95 p-4 sm:p-6 overflow-y-auto ehr-scrollbar">
      <div className="flex items-center justify-between gap-4">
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

        <div className="flex items-center gap-1.5 text-xs text-amber-400">
          <Wifi className="h-4 w-4" />
          <span>Offline LAN</span>
        </div>
      </div>

      <div className="mx-auto my-auto w-full max-w-2xl py-6">
        {!room ? (
          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-white/12 bg-[#121721] p-5 space-y-3">
              <h3 className="font-display text-lg font-bold text-white">
                Host Local Room
              </h3>
              <p className="text-xs leading-relaxed text-slate-300">
                Create a hotspot / LAN room code. Other players on the same local session can join with your code using their own car selection.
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
                Enter the 4-character room code shared by the local host. Works across browser tabs locally and bridges to Wi-Fi hotspot sockets in Android builds.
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
                disabled={joinCode.trim().length < 2}
                onClick={() => onJoinRoom(joinCode)}
                className="w-full min-h-[44px] rounded-lg border border-white/15 bg-[#1b2230] font-display text-sm font-bold tracking-wider text-white uppercase hover:border-amber-400 disabled:opacity-40"
              >
                Join Room
              </button>
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-amber-400/50 bg-[#121721] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
              <div>
                <div className="text-xs text-slate-400">Room Code</div>
                <div className="font-mono-num text-3xl font-bold tracking-widest text-amber-400">
                  {room.code}
                </div>
              </div>
              <div className="text-right text-xs text-slate-300">
                <div>Map: {map.name}</div>
                <div className="mt-0.5 text-slate-400">
                  {room.players.length} driver{room.players.length === 1 ? '' : 's'} connected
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
                  <span className="text-xs text-slate-400 capitalize">{p.carId}</span>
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
        No internet connection required. Local sessions sync via BroadcastChannel in-browser or LAN WebRTC on Android hotspot.
      </p>
    </div>
  );
}
