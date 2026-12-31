import { useCallback, useEffect, useRef, useState } from 'react';
import { FullMapModal } from './components/FullMapModal';
import { GaragePanel } from './components/GaragePanel';
import { LoadingOverlay } from './components/LoadingOverlay';
import { LobbyOverlay } from './components/LobbyOverlay';
import { MapSelectPanel } from './components/MapSelectPanel';
import { MultiplayerPanel } from './components/MultiplayerPanel';
import { FinishModal, PauseModal } from './components/RaceModals';
import { RaceHud } from './components/RaceHud';
import { SettingsModal } from './components/SettingsModal';
import { TouchControlEditor } from './components/TouchControlEditor';
import { CAR_MAP } from './game/cars';
import { MAP_SPEC_MAP } from './game/maps';
import {
  LocalMultiplayerClient,
  type LanConnectionStatus,
  type LanServerInfo,
  type RoomEventNotice,
  type RoomSummary,
} from './game/multiplayer';
import { RacingEngine } from './game/RacingEngine';
import {
  GRAPHICS_PRESET_MAP,
  loadProfile,
  loadRecords,
  loadSelection,
  loadSettings,
  saveProfile,
  saveRecords,
  saveSelection,
  saveSettings,
} from './game/settings';
import type {
  AppScreen,
  CarId,
  ControlButtonLayout,
  GameSettings,
  HudSnapshot,
  InputState,
  MapId,
  MultiplayerRoomInfo,
  PlayerProfile,
  RacePhase,
  RaceRecords,
} from './game/types';

const INITIAL_HUD: HudSnapshot = {
  speedKmh: 0,
  rpm: 1000,
  redlineRpm: 9000,
  gear: 1,
  nitro: 100,
  nitroActive: false,
  progress: 0,
  distanceMeters: 0,
  totalLengthMeters: 6000,
  elapsedSec: 0,
  driftScore: 0,
  activeDriftPoints: 0,
  driftCombo: 1,
  isDrifting: false,
  isOffRoad: false,
  damageTotal: 0,
  damageWindows: 0,
  surface: 'asphalt',
  countdown: 3,
  cameraMode: 'chase',
  wrongWay: false,
  fpsEstimate: 60,
  carX: 0,
  carZ: 0,
  carHeading: 0,
  engineOn: true,
};

export default function App() {
  const initialSel = useRef(loadSelection());
  const initialCar = (
    initialSel.current.carId in CAR_MAP ? initialSel.current.carId : 'lamborghini'
  ) as CarId;
  const initialMap = (
    initialSel.current.mapId in MAP_SPEC_MAP ? initialSel.current.mapId : 'zigzag-drag'
  ) as MapId;

  const [screen, setScreen] = useState<AppScreen>('lobby');
  const [previousScreen, setPreviousScreen] = useState<AppScreen>('lobby');
  const [selectedCarId, setSelectedCarId] = useState<CarId>(initialCar);
  const [selectedMapId, setSelectedMapId] = useState<MapId>(initialMap);
  const [settings, setSettings] = useState<GameSettings>(() => loadSettings());
  const [profile, setProfile] = useState<PlayerProfile>(() => loadProfile());
  const [records, setRecords] = useState<RaceRecords>(() => loadRecords());
  const [showControlEditor, setShowControlEditor] = useState(false);
  const [showFullMap, setShowFullMap] = useState(false);

  const [racePhase, setRacePhase] = useState<RacePhase>('countdown');
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [loadProgress, setLoadProgress] = useState({ value: 0, label: 'Initializing...' });
  const [finishSummary, setFinishSummary] = useState<{
    mapId: MapId;
    timeSec: number;
    driftScore: number;
    damagePct: number;
  } | null>(null);
  const [room, setRoom] = useState<MultiplayerRoomInfo | null>(null);
  const [mpStatus, setMpStatus] = useState<LanConnectionStatus>('disconnected');
  const [mpPing, setMpPing] = useState<number | null>(null);
  const [mpError, setMpError] = useState<string | null>(null);
  const [mpNotice, setMpNotice] = useState<RoomEventNotice | null>(null);
  const [mpServerUrl, setMpServerUrl] = useState<string>('');
  const [lanInfo, setLanInfo] = useState<LanServerInfo | null>(null);
  const [availableRooms, setAvailableRooms] = useState<RoomSummary[]>([]);

  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<RacingEngine | null>(null);
  const mpRef = useRef<LocalMultiplayerClient | null>(null);
  const screenRef = useRef<AppScreen>(screen);
  const phaseRef = useRef<RacePhase>(racePhase);
  const dragPointerRef = useRef<{ id: number; x: number; y: number } | null>(null);
  const startRaceRef = useRef<(carId?: CarId, mapId?: MapId) => void>(() => {});

  screenRef.current = screen;
  phaseRef.current = racePhase;

  // Mirror state to body[data-state]
  useEffect(() => {
    if (screen === 'racing') {
      document.body.dataset.state =
        racePhase === 'paused'
          ? 'paused'
          : racePhase === 'finished'
            ? 'gameover'
            : 'playing';
    } else {
      document.body.dataset.state = 'title';
    }
  }, [screen, racePhase]);

  // Persist user selections
  useEffect(() => {
    saveSelection(selectedCarId, selectedMapId);
  }, [selectedCarId, selectedMapId]);

  const handleUpdateSettings = useCallback((next: GameSettings) => {
    setSettings(next);
    saveSettings(next);
    engineRef.current?.applySettings(next);
  }, []);

  const handleUpdateProfile = useCallback(
    (next: PlayerProfile) => {
      setProfile(next);
      saveProfile(next);
      engineRef.current?.setPlayerName(next.name);
      mpRef.current?.updateMember(next.name, selectedCarId);
    },
    [selectedCarId]
  );

  const startRace = useCallback(
    (carOverride?: CarId, mapOverride?: MapId) => {
      const c = carOverride ?? selectedCarId;
      const m = mapOverride ?? selectedMapId;
      if (carOverride) setSelectedCarId(carOverride);
      if (mapOverride) setSelectedMapId(mapOverride);
      (document.activeElement as HTMLElement | null)?.blur?.();
      setFinishSummary(null);
      setLoadProgress({ value: 5, label: 'Preparing vehicle...' });
      setScreen('loading');
      engineRef.current?.startRace(c, m);
    },
    [selectedCarId, selectedMapId]
  );

  startRaceRef.current = startRace;

  // Initialize isolated WebGL engine ONCE
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const engine = new RacingEngine(mount, initialCar, initialMap, loadSettings(), {
      onHudUpdate: (snapshot) => setHud(snapshot),
      onPhaseChange: (phase) => setRacePhase(phase),
      onLoadProgress: (value, label) => {
        setLoadProgress({ value, label });
        if (value >= 100) {
          window.setTimeout(() => {
            setScreen('racing');
          }, 180);
        }
      },
      onRaceFinish: (summary) => {
        setFinishSummary({
          mapId: summary.mapId,
          timeSec: summary.timeSec,
          driftScore: summary.driftScore,
          damagePct: summary.damagePct,
        });

        setRecords((prev) => {
          const prevBest = prev.bestTimes[summary.mapId];
          const prevDrift = prev.bestDrifts[summary.mapId] ?? 0;
          const next: RaceRecords = {
            bestTimes: {
              ...prev.bestTimes,
              [summary.mapId]:
                prevBest === undefined
                  ? summary.timeSec
                  : Math.min(prevBest, summary.timeSec),
            },
            bestDrifts: {
              ...prev.bestDrifts,
              [summary.mapId]: Math.max(prevDrift, summary.driftScore),
            },
          };
          saveRecords(next);
          return next;
        });

        setProfile((prev) => {
          const next: PlayerProfile = {
            ...prev,
            racesCompleted: prev.racesCompleted + 1,
            totalDistanceKm: prev.totalDistanceKm + summary.distanceMeters / 1000,
            bestDriftScore: Math.max(prev.bestDriftScore, summary.driftScore),
          };
          saveProfile(next);
          return next;
        });
      },
    });
    engineRef.current = engine;

    const mp = new LocalMultiplayerClient({
      onRoomUpdate: (nextRoom) => setRoom(nextRoom),
      onRaceStart: (mapId) => startRaceRef.current(undefined, mapId),
      onStatusChange: (st) => {
        setMpStatus(st);
        if (st === 'connected') {
          mp.fetchLanInfo().then((info) => {
            if (info) setLanInfo(info);
          });
        }
      },
      onError: (err) => setMpError(err),
      onEvent: (notice) => setMpNotice(notice),
      onRoomList: (rooms) => setAvailableRooms(rooms),
      onPingChange: (ping) => setMpPing(ping),
    });
    setMpServerUrl(mp.getCustomServerUrl());
    mp.fetchLanInfo().then((info) => {
      if (info) setLanInfo(info);
    });
    mpRef.current = mp;
    engine.setPlayerName(loadProfile().name);
    engine.setMultiplayerClient(mp);

    // Support ?autostart=1 for instant gameplay verification
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('autostart') === '1') {
        window.setTimeout(() => startRaceRef.current(), 60);
      }
    }

    return () => {
      mp.dispose();
      mpRef.current = null;
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Unified keyboard listener & focus-loss release
  useEffect(() => {
    const mapKey = (code: string): keyof InputState | null => {
      switch (code) {
        case 'KeyA':
        case 'ArrowLeft':
          return 'left';
        case 'KeyD':
        case 'ArrowRight':
          return 'right';
        case 'KeyW':
        case 'ArrowUp':
          return 'accel';
        case 'KeyS':
        case 'ArrowDown':
          return 'brake';
        case 'Space':
          return 'handbrake';
        case 'KeyN':
        case 'ShiftLeft':
        case 'ShiftRight':
          return 'nitro';
        default:
          return null;
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }

      if (screenRef.current === 'lobby' && (e.code === 'Enter' || e.code === 'Space')) {
        e.preventDefault();
        startRaceRef.current();
        return;
      }

      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (screenRef.current === 'racing') {
          e.preventDefault();
          const next = phaseRef.current === 'paused' ? 'playing' : 'paused';
          engineRef.current?.setPhase(next);
        }
        return;
      }

      if (screenRef.current !== 'racing') return;

      if (e.code === 'KeyE') {
        engineRef.current?.queueShiftUp();
        return;
      }
      if (e.code === 'KeyQ') {
        engineRef.current?.queueShiftDown();
        return;
      }
      if (e.code === 'KeyC') {
        engineRef.current?.cycleCameraMode();
        return;
      }
      if (e.code === 'KeyR' && !e.repeat) {
        engineRef.current?.resetRaceState();
        return;
      }
      if (e.code === 'KeyI' && !e.repeat) {
        engineRef.current?.toggleEngineIgnition();
        return;
      }
      if (e.code === 'Tab' && !e.repeat) {
        e.preventDefault();
        setShowFullMap((prev) => !prev);
        return;
      }
      if (e.code === 'KeyM' && !e.repeat) {
        setSettings((prev) => {
          const next = {
            ...prev,
            audio: { ...prev.audio, muted: !prev.audio.muted },
          };
          saveSettings(next);
          engineRef.current?.applySettings(next);
          return next;
        });
        return;
      }

      const flag = mapKey(e.code);
      if (flag) {
        e.preventDefault();
        engineRef.current?.audio.unlock();
        engineRef.current?.setInputFlag(flag, true);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const flag = mapKey(e.code);
      if (flag) {
        engineRef.current?.setInputFlag(flag, false);
      }
    };

    const onBlur = () => engineRef.current?.clearInput();
    const onVis = () => {
      if (document.hidden) engineRef.current?.clearInput();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  // Free 360-degree camera touch/mouse drag directly on viewport
  const onCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (screenRef.current === 'racing') {
      engineRef.current?.audio.unlock();
    }
    dragPointerRef.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onCanvasPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragPointerRef.current;
    if (!drag || drag.id !== e.pointerId) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    drag.x = e.clientX;
    drag.y = e.clientY;
    engineRef.current?.dragCamera(dx, dy);
  };

  const onCanvasPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragPointerRef.current?.id === e.pointerId) {
      dragPointerRef.current = null;
    }
  };

  const openSettingsFrom = (from: AppScreen) => {
    engineRef.current?.audio.playUiClick();
    if (from === 'racing' && racePhase === 'playing') {
      engineRef.current?.setPhase('paused');
    }
    setPreviousScreen(from);
    setScreen('settings');
  };

  const returnToLobby = () => {
    engineRef.current?.audio.enterLobby();
    setShowFullMap(false);
    setFinishSummary(null);
    if (mpRef.current?.getRoom()?.inRace) {
      mpRef.current.returnToRoomLobby();
      setScreen('multiplayer');
    } else {
      setScreen('lobby');
    }
    engineRef.current?.enterShowroom(selectedCarId);
  };

  const selectedCar = CAR_MAP[selectedCarId];
  const selectedMap = MAP_SPEC_MAP[selectedMapId];
  const activePreset = GRAPHICS_PRESET_MAP[settings.graphicsPreset];
  const hdrActive = settings.hdrReflections.hdrEnabled;
  const colorGradeFilter =
    screen === 'racing' && activePreset.enableColorGrading
      ? `contrast(${(selectedMap.gradeContrast * (hdrActive ? 1.05 : 1)).toFixed(2)}) saturate(${(
          selectedMap.gradeSaturation * (hdrActive ? 1.06 : 1)
        ).toFixed(2)}) brightness(${(selectedMap.gradeBrightness * (hdrActive ? 1.02 : 1)).toFixed(2)})`
      : 'none';

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#0b0d10]">
      {/* Isolated WebGL Viewport container (supports 360° touch/mouse drag camera) */}
      <div
        ref={canvasMountRef}
        onPointerDown={onCanvasPointerDown}
        onPointerMove={onCanvasPointerMove}
        onPointerUp={onCanvasPointerUp}
        onPointerCancel={onCanvasPointerUp}
        style={{ filter: colorGradeFilter }}
        className="absolute inset-0 h-full w-full cursor-grab active:cursor-grabbing"
      />

      {/* Screen Overlays */}
      {screen === 'lobby' && (
        <LobbyOverlay
          profile={profile}
          selectedCar={selectedCar}
          selectedMap={selectedMap}
          records={records}
          onPlay={() => startRace()}
          onOpenCars={() => {
            engineRef.current?.audio.playUiClick();
            setScreen('cars');
          }}
          onOpenMaps={() => {
            engineRef.current?.audio.playUiClick();
            setScreen('maps');
          }}
          onOpenSettings={() => openSettingsFrom('lobby')}
          onOpenMultiplayer={() => {
            engineRef.current?.audio.playUiClick();
            setScreen('multiplayer');
          }}
        />
      )}

      {screen === 'cars' && (
        <GaragePanel
          selectedCarId={selectedCarId}
          onSelectCar={(id) => {
            engineRef.current?.audio.playUiClick();
            setSelectedCarId(id);
            engineRef.current?.setShowroomCar(id);
            mpRef.current?.updateMember(profile.name, id);
          }}
          onBack={() => {
            engineRef.current?.audio.playUiClick();
            setScreen('lobby');
          }}
          onPlay={() => startRace()}
        />
      )}

      {screen === 'maps' && (
        <MapSelectPanel
          selectedMapId={selectedMapId}
          records={records}
          onSelectMap={(id) => {
            engineRef.current?.audio.playUiClick();
            setSelectedMapId(id);
          }}
          onBack={() => {
            engineRef.current?.audio.playUiClick();
            setScreen('lobby');
          }}
          onPlay={() => startRace()}
        />
      )}

      {screen === 'multiplayer' && (
        <MultiplayerPanel
          profile={profile}
          myPeerId={mpRef.current?.peerId || ''}
          selectedCarId={selectedCarId}
          selectedMapId={selectedMapId}
          room={room}
          status={mpStatus}
          pingMs={mpPing}
          error={mpError}
          notice={mpNotice}
          lanInfo={lanInfo}
          serverUrl={mpServerUrl}
          availableRooms={availableRooms}
          onCreateRoom={() => {
            engineRef.current?.audio.playUiClick();
            mpRef.current?.createRoom(profile.name, selectedCarId, selectedMapId);
          }}
          onJoinRoom={(code) => {
            engineRef.current?.audio.playUiClick();
            mpRef.current?.joinRoom(code, profile.name, selectedCarId);
          }}
          onLeaveRoom={() => {
            engineRef.current?.audio.playUiClick();
            mpRef.current?.leaveRoom();
          }}
          onToggleReady={() => {
            engineRef.current?.audio.playUiClick();
            mpRef.current?.toggleReady();
          }}
          onChangeMap={(mapId) => {
            engineRef.current?.audio.playUiClick();
            setSelectedMapId(mapId);
            mpRef.current?.updateMap(mapId);
          }}
          onStartRace={() => mpRef.current?.startRoomRace()}
          onRefreshRooms={() => mpRef.current?.refreshRooms()}
          onReconnect={() => mpRef.current?.reconnectNow()}
          onSaveServerUrl={(url) => {
            const mp = mpRef.current;
            if (!mp) return { ok: false, error: 'Multiplayer client unavailable.' };
            const res = mp.setServerUrl(url);
            if (res.ok) {
              setMpServerUrl(mp.getCustomServerUrl());
              mp.fetchLanInfo().then((info) => {
                setLanInfo(info);
              });
            }
            return res;
          }}
          onBack={() => {
            engineRef.current?.audio.playUiClick();
            setScreen('lobby');
          }}
        />
      )}

      {screen === 'loading' && (
        <LoadingOverlay
          progress={loadProgress.value}
          label={loadProgress.label}
          mapName={selectedMap.name}
        />
      )}

      {screen === 'racing' && (
        <>
          <RaceHud
            hud={hud}
            mapId={selectedMapId}
            phase={racePhase}
            settings={settings}
            onSetInput={(key, val) => {
              engineRef.current?.audio.unlock();
              engineRef.current?.setInputFlag(key, val);
            }}
            onShiftUp={() => engineRef.current?.queueShiftUp()}
            onShiftDown={() => engineRef.current?.queueShiftDown()}
            onCycleCamera={() => engineRef.current?.cycleCameraMode()}
            onToggleMute={() =>
              handleUpdateSettings({
                ...settings,
                audio: { ...settings.audio, muted: !settings.audio.muted },
              })
            }
            onPause={() =>
              engineRef.current?.setPhase(racePhase === 'paused' ? 'playing' : 'paused')
            }
            onOpenMap={() => setShowFullMap(true)}
            onToggleIgnition={() => engineRef.current?.toggleEngineIgnition()}
          />

          {showFullMap && (
            <FullMapModal
              mapId={selectedMapId}
              carX={hud.carX}
              carZ={hud.carZ}
              carHeading={hud.carHeading}
              onClose={() => setShowFullMap(false)}
            />
          )}

          {racePhase === 'paused' && (
            <PauseModal
              onResume={() => engineRef.current?.setPhase('playing')}
              onRestart={() => engineRef.current?.resetRaceState()}
              onOpenSettings={() => openSettingsFrom('racing')}
              onLobby={returnToLobby}
            />
          )}

          {racePhase === 'finished' && finishSummary && (
            <FinishModal
              mapId={finishSummary.mapId}
              timeSec={finishSummary.timeSec}
              bestTimeSec={records.bestTimes[finishSummary.mapId]}
              driftScore={finishSummary.driftScore}
              damagePct={finishSummary.damagePct}
              onRestart={() => engineRef.current?.resetRaceState()}
              onSelectMap={() => {
                setFinishSummary(null);
                setScreen('maps');
              }}
              onLobby={returnToLobby}
            />
          )}
        </>
      )}

      {screen === 'settings' && (
        <SettingsModal
          settings={settings}
          profile={profile}
          onUpdateSettings={handleUpdateSettings}
          onUpdateProfile={handleUpdateProfile}
          onOpenControlEditor={() => setShowControlEditor(true)}
          onClose={() => {
            engineRef.current?.audio.playUiClick();
            setScreen(previousScreen);
          }}
        />
      )}

      {showControlEditor && (
        <TouchControlEditor
          controls={settings.controls}
          onSave={(next: Record<ControlButtonLayout['id'], ControlButtonLayout>) => {
            handleUpdateSettings({ ...settings, controls: next });
            setShowControlEditor(false);
          }}
          onCancel={() => setShowControlEditor(false)}
        />
      )}
    </div>
  );
}
