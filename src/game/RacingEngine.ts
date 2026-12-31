import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RacingAudioEngine } from './audio';
import { applyCarDamageVisuals, buildSupercarModel, type BuiltCarRig } from './carBuilder';
import { CAR_MAP } from './cars';
import { loadGlbCarModel } from './glbCarLoader';
import { buildTrackData, queryTrackAt, sampleTerrainHeight, type TrackData } from './maps';
import { LocalMultiplayerClient } from './multiplayer';
import { interpolatePeerTransform } from './multiplayerProtocol';
import { createInitialVehicleState, stepVehiclePhysics } from './physics';
import { GRAPHICS_PRESET_MAP } from './settings';
import { createShowroomFloorTexture, createSoftParticleTexture } from './textures';
import { buildTrackScene, type BuiltTrackScene } from './trackBuilder';
import type {
  CameraMode,
  CarId,
  GameSettings,
  HudSnapshot,
  InputState,
  LocalPeerState,
  MapId,
  RacePhase,
  VehiclePhysicsState,
} from './types';

interface Particle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  size: number;
  r: number;
  g: number;
  b: number;
  gravity: number;
}

export interface RacingEngineCallbacks {
  onHudUpdate: (hud: HudSnapshot) => void;
  onRaceFinish: (summary: {
    mapId: MapId;
    carId: CarId;
    timeSec: number;
    driftScore: number;
    distanceMeters: number;
    damagePct: number;
  }) => void;
  onPhaseChange: (phase: RacePhase) => void;
  onLoadProgress: (progress: number, label: string) => void;
}

const isSoftwareGl = (() => {
  if (typeof document === 'undefined') return false;
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
})();

// Reusable scratch math objects (zero GC in render loop!)
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();

export class RacingEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private rimLight: THREE.DirectionalLight;
  private envMapTex: THREE.Texture | null = null;
  private trackEnvMapTex: THREE.Texture | null = null;

  private showroomGroup: THREE.Group | null = null;
  private trackScene: BuiltTrackScene | null = null;
  private trackData: TrackData | null = null;
  private carRig: BuiltCarRig | null = null;
  private carId: CarId = 'lamborghini';
  private mapId: MapId = 'zigzag-drag';
  private carSwapToken = 0;
  private groundPitchSmoothed = 0;
  private groundRollSmoothed = 0;
  private peerRigs = new Map<
    string,
    {
      carId: CarId;
      name: string;
      rig: BuiltCarRig;
      labelSprite: THREE.Sprite;
      glbRequested: boolean;
      current: { x: number; y: number; z: number; heading: number; pitch: number; roll: number };
    }
  >();
  private playerName = 'Driver';

  private settings: GameSettings;
  private callbacks: RacingEngineCallbacks;
  public audio: RacingAudioEngine;
  public multiplayer: LocalMultiplayerClient | null = null;

  private mode: 'showroom' | 'race' = 'showroom';
  private phase: RacePhase = 'countdown';
  private vehicle: VehiclePhysicsState | null = null;
  private input: InputState = {
    left: false,
    right: false,
    accel: false,
    brake: false,
    reverse: false,
    handbrake: false,
    nitro: false,
    shiftUpQueued: false,
    shiftDownQueued: false,
  };

  // Advanced 3rd-person chase camera state
  private cameraMode: CameraMode = 'chase';
  private camUserYaw = 0; // manual 360-degree horizontal offset
  private camUserPitch = 0.22; // manual vertical pitch (radians)
  private camIdleTimer = 0; // time since user stopped dragging
  private camPos = new THREE.Vector3(0, 3.2, -9);
  private camTarget = new THREE.Vector3(0, 1.2, 0);
  private camHeadingSmoothed = 0;
  private camTrauma = 0;
  private showroomYaw = 0.65;
  private showroomPitch = 0.24;
  private showroomDist = 6.9;

  // Pooled zero-GC particle buffer
  private readonly MAX_PARTICLES = 160;
  private particles: Particle[] = [];
  private particlePositions: Float32Array;
  private particleColors: Float32Array;
  private particlePoints: THREE.Points;
  private particleCursor = 0;

  // Timing & pacing
  private rafId = 0;
  private disposed = false;
  private lastTime = 0;
  private lastFrameRenderMs = 0;
  private countdownTimer = 3.2;
  private lastCountdownInt = 4;
  private raceElapsed = 0;
  private hudTimer = 0;
  private fpsSamples = 60;
  private netSyncTimer = 0;
  private resizeObserver: ResizeObserver | null = null;
  private webglLostHandler = (e: Event) => e.preventDefault();

  constructor(
    container: HTMLElement,
    initialCar: CarId,
    initialMap: MapId,
    settings: GameSettings,
    callbacks: RacingEngineCallbacks
  ) {
    this.container = container;
    this.carId = initialCar;
    this.mapId = initialMap;
    this.settings = settings;
    this.callbacks = callbacks;
    this.audio = new RacingAudioEngine();
    this.audio.updateSettings(settings.audio);

    // WebGL Renderer
    this.renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl && GRAPHICS_PRESET_MAP[settings.graphicsPreset].antialiasPreferred,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.dataset.testid = 'racing-canvas';
    this.renderer.domElement.addEventListener('webglcontextlost', this.webglLostHandler);
    this.container.appendChild(this.renderer.domElement);

    // Scene & Camera
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0b0e13);
    this.camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.25, 1800);

    // Mandatory Studio PBR Environment Map (RoomEnvironment)
    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      this.envMapTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      this.scene.environment = this.envMapTex;
      pmrem.dispose();
    } catch {
      // Safe fallback
    }

    // 3-point warm/cool lighting rig (1 shadow-casting directional sun)
    this.hemiLight = new THREE.HemisphereLight(0x9bc4ec, 0x3b4036, 0.95);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff1d6, 2.2);
    this.sunLight.position.set(36, 54, 28);
    this.sunLight.shadow.bias = -0.0003;
    this.sunLight.shadow.normalBias = 0.04;
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 190;
    const d = 64;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.rimLight = new THREE.DirectionalLight(0x93c5fd, 0.85);
    this.rimLight.position.set(-28, 18, -32);
    this.scene.add(this.rimLight);

    // Zero-GC particle pool
    this.particlePositions = new Float32Array(this.MAX_PARTICLES * 3);
    this.particleColors = new Float32Array(this.MAX_PARTICLES * 3);
    for (let i = 0; i < this.MAX_PARTICLES; i++) {
      this.particles.push({
        x: 0,
        y: -999,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 1,
        size: 1,
        r: 1,
        g: 1,
        b: 1,
        gravity: 4.2,
      });
      this.particlePositions[i * 3 + 1] = -999;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(this.particlePositions, 3));
    pGeo.setAttribute('color', new THREE.BufferAttribute(this.particleColors, 3));
    const pMat = new THREE.PointsMaterial({
      map: createSoftParticleTexture(),
      size: 2.2,
      vertexColors: true,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    this.particlePoints = new THREE.Points(pGeo, pMat);
    this.particlePoints.frustumCulled = false;
    this.scene.add(this.particlePoints);

    this.applySettings(settings);
    this.handleResize();
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    // Initialize in Showroom Lobby mode
    this.enterShowroom(initialCar);

    this.lastTime = performance.now();
    this.startLoop();
  }

  public isSoftwareRenderer(): boolean {
    return isSoftwareGl;
  }

  public handleResize(): void {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  public setMultiplayerClient(client: LocalMultiplayerClient | null): void {
    this.multiplayer = client;
  }

  public setPlayerName(name: string): void {
    this.playerName = name.trim().slice(0, 24) || 'Driver';
  }

  public applySettings(settings: GameSettings): void {
    this.settings = settings;
    const preset = GRAPHICS_PRESET_MAP[settings.graphicsPreset];
    const baseDpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio, 2) : 1;
    const targetDpr = isSoftwareGl
      ? 1
      : Math.max(0.55, Math.min(2.0, baseDpr * preset.pixelRatioScale));
    this.renderer.setPixelRatio(targetDpr);
    const hdr = settings.hdrReflections;
    const exposureBoost = hdr?.hdrEnabled && !isSoftwareGl ? 1.08 : 1.0;
    this.renderer.toneMapping = hdr?.hdrEnabled
      ? THREE.ACESFilmicToneMapping
      : THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = preset.exposure * exposureBoost;
    this.renderer.shadowMap.enabled = preset.shadows && !isSoftwareGl;
    this.sunLight.castShadow = preset.shadows && !isSoftwareGl;
    if (this.sunLight.shadow.mapSize.width !== preset.shadowMapSize) {
      this.sunLight.shadow.mapSize.set(preset.shadowMapSize, preset.shadowMapSize);
      this.sunLight.shadow.map?.dispose();
      this.sunLight.shadow.map = null;
    }
    this.renderer.shadowMap.needsUpdate = true;

    const activeEnv =
      this.mode === 'race' && this.trackEnvMapTex ? this.trackEnvMapTex : this.envMapTex;
    this.scene.environment = hdr?.envReflections === false ? null : activeEnv;

    this.camera.far = Math.max(2400, preset.drawDistance * 2.4);
    this.camera.updateProjectionMatrix();

    if (this.trackData) {
      const fogDensity = this.trackData.spec.fogDensity * preset.fogMultiplier;
      this.scene.fog = new THREE.FogExp2(this.trackData.spec.fogColor, fogDensity);
    }

    if (this.carRig) {
      const reflScale = hdr?.carBodyReflections === false ? 0.35 : 1.15;
      const glassScale = hdr?.glassReflections === false ? 0.35 : 1.65;
      this.carRig.paintMaterial.envMapIntensity = preset.reflectionIntensity * reflScale;
      this.carRig.paintMaterial.clearcoat = hdr?.carBodyReflections === false ? 0.2 : 1.0;
      this.carRig.glassMaterial.envMapIntensity = preset.reflectionIntensity * glassScale;
      this.carRig.glassMaterial.clearcoat = hdr?.glassReflections === false ? 0.1 : 1.0;
    }

    this.audio.updateSettings(settings.audio);
  }

  public enterShowroom(carId: CarId): void {
    this.mode = 'showroom';
    this.carId = carId;
    this.clearTrack();
    this.clearPeers();
    this.audio.enterLobby();
    this.scene.environment =
      this.settings.hdrReflections?.envReflections === false ? null : this.envMapTex;

    this.scene.background = new THREE.Color(0x0c1016);
    this.scene.fog = new THREE.FogExp2(0x0c1016, 0.022);
    this.hemiLight.color.setHex(0x9bc4ec);
    this.hemiLight.groundColor.setHex(0x282c34);
    this.hemiLight.intensity = 0.58;
    this.sunLight.color.setHex(0xfff1dc);
    this.sunLight.intensity = 1.45;
    this.sunLight.position.set(10, 14, 10);
    this.sunLight.target.position.set(0, 0.6, 0);

    if (!this.showroomGroup) {
      const grp = new THREE.Group();
      const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
      const floorTex = createShowroomFloorTexture(maxAniso);
      const floor = new THREE.Mesh(
        new THREE.CircleGeometry(42, 48),
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: floorTex,
          roughness: 0.42,
          metalness: 0.35,
        })
      );
      floor.rotation.x = -Math.PI / 2;
      floor.receiveShadow = true;
      grp.add(floor);

      // Sleek circular racing turntable plinth
      const plinth = new THREE.Mesh(
        new THREE.CylinderGeometry(4.6, 4.9, 0.16, 48),
        new THREE.MeshStandardMaterial({
          color: 0x1b2028,
          roughness: 0.34,
          metalness: 0.62,
        })
      );
      plinth.position.y = 0.08;
      plinth.receiveShadow = true;
      grp.add(plinth);

      // Amber edge light ring
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(4.56, 4.68, 64),
        new THREE.MeshBasicMaterial({ color: 0xf59e0b, side: THREE.DoubleSide })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.165;
      grp.add(ring);

      // Sleek architectural studio cyclorama ring + vertical light strips
      const wall = new THREE.Mesh(
        new THREE.CylinderGeometry(24, 24, 14, 40, 1, true),
        new THREE.MeshStandardMaterial({
          color: 0x10141c,
          roughness: 0.82,
          metalness: 0.18,
          side: THREE.BackSide,
        })
      );
      wall.position.y = 6.5;
      grp.add(wall);

      const stripMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
      const amberStripMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2;
        const pillar = new THREE.Mesh(
          new THREE.BoxGeometry(0.16, 7.5, 0.16),
          i % 2 === 0 ? stripMat : amberStripMat
        );
        pillar.position.set(Math.sin(ang) * 18.5, 4.2, Math.cos(ang) * 18.5);
        pillar.lookAt(0, 4.2, 0);
        grp.add(pillar);
      }

      // Soft overhead studio halo
      const halo = new THREE.Mesh(
        new THREE.RingGeometry(5.6, 5.85, 64),
        new THREE.MeshBasicMaterial({ color: 0xe2e8f0, side: THREE.DoubleSide })
      );
      halo.rotation.x = Math.PI / 2;
      halo.position.y = 5.4;
      grp.add(halo);

      this.showroomGroup = grp;
      this.scene.add(grp);
    }
    this.showroomGroup.visible = true;

    this.swapCarModel(carId);
    if (this.carRig) {
      this.carRig.root.position.set(0, 0.16, 0);
      this.carRig.root.rotation.set(0, 0, 0);
    }
  }

  public setShowroomCar(carId: CarId): void {
    this.carId = carId;
    if (this.mode === 'showroom') {
      this.swapCarModel(carId);
      if (this.carRig) {
        this.carRig.root.position.set(0, 0.16, 0);
        this.carRig.root.rotation.set(0, 0, 0);
      }
    }
  }

  private swapCarModel(carId: CarId): void {
    const token = ++this.carSwapToken;
    const spec = CAR_MAP[carId];
    const modeAtCall = this.mode;

    const installRig = (rig: BuiltCarRig) => {
      if (this.disposed || token !== this.carSwapToken) {
        rig.dispose();
        return;
      }
      if (this.carRig) {
        this.scene.remove(this.carRig.root);
        this.carRig.dispose();
        this.carRig = null;
      }
      const reflBoost = this.settings.hdrReflections?.carBodyReflections === false ? 0.35 : 1.15;
      rig.paintMaterial.envMapIntensity =
        GRAPHICS_PRESET_MAP[this.settings.graphicsPreset].reflectionIntensity * reflBoost;
      if (this.mode === 'showroom') {
        rig.root.position.set(0, 0.16, 0);
        rig.root.rotation.set(0, 0, 0);
      } else if (this.vehicle) {
        rig.root.position.set(this.vehicle.x, this.vehicle.y, this.vehicle.z);
        rig.root.rotation.order = 'YXZ';
        rig.root.rotation.set(this.groundPitchSmoothed, this.vehicle.heading, this.groundRollSmoothed);
        applyCarDamageVisuals(rig, this.vehicle.damage);
      }
      this.scene.add(rig.root);
      this.carRig = rig;
      this.renderer.shadowMap.needsUpdate = true;
    };

    // Show lightweight procedural rig immediately ONLY if no rig yet or switching away from GLB while loading
    if (!this.carRig || !spec.glbUrl) {
      installRig(
        buildSupercarModel(spec, {
          isSoftwareGl,
          includeHeadlightSpot: modeAtCall === 'race',
          reflections: this.settings.hdrReflections,
        })
      );
    }

    // Load real uploaded GLB model if available for this car
    if (spec.glbUrl) {
      loadGlbCarModel(spec, {
        isSoftwareGl,
        includeHeadlightSpot: modeAtCall === 'race',
        reflections: this.settings.hdrReflections,
      })
        .then((glbRig) => {
          installRig(glbRig);
        })
        .catch((err) => {
          console.warn('[GLB] Failed to load uploaded car model, falling back to procedural:', spec.id, err);
          // Graceful fallback to procedural rig if GLB fails to fetch
          if (!this.disposed && token === this.carSwapToken && !this.carRig) {
            installRig(
              buildSupercarModel(spec, {
                isSoftwareGl,
                includeHeadlightSpot: modeAtCall === 'race',
                reflections: this.settings.hdrReflections,
              })
            );
          }
        });
    }
  }

  private clearTrack(): void {
    if (this.trackEnvMapTex) {
      if (this.scene.environment === this.trackEnvMapTex) {
        this.scene.environment =
          this.settings.hdrReflections?.envReflections === false ? null : this.envMapTex;
      }
      this.trackEnvMapTex.dispose();
      this.trackEnvMapTex = null;
    }
    if (this.trackScene) {
      this.scene.remove(this.trackScene.group);
      this.trackScene.dispose();
      this.trackScene = null;
    }
    this.trackData = null;
  }

  private createDriverLabelSprite(name: string): THREE.Sprite {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = 'rgba(11, 14, 20, 0.84)';
      ctx.beginPath();
      ctx.roundRect(12, 12, 232, 40, 10);
      ctx.fill();
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.8)';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 24px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(name.slice(0, 16), 128, 33);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(2.9, 0.72, 1);
    sprite.position.set(0, 2.15, 0);
    sprite.renderOrder = 20;
    return sprite;
  }

  private clearPeers(): void {
    for (const p of this.peerRigs.values()) {
      this.scene.remove(p.rig.root);
      p.labelSprite.material.map?.dispose();
      p.labelSprite.material.dispose();
      p.rig.dispose();
    }
    this.peerRigs.clear();
  }

  public startRace(carId: CarId, mapId: MapId): void {
    this.carId = carId;
    this.mapId = mapId;
    this.mode = 'race';
    this.callbacks.onLoadProgress(15, 'Clearing previous map memory...');

    if (this.showroomGroup) this.showroomGroup.visible = false;
    this.clearTrack();
    this.clearPeers();

    // Yield one frame for smooth loading bar progress
    window.setTimeout(() => {
      if (this.disposed) return;
      this.callbacks.onLoadProgress(45, 'Generating terrain & road spline...');
      this.trackData = buildTrackData(mapId);

      window.setTimeout(() => {
        if (this.disposed || !this.trackData) return;
        this.callbacks.onLoadProgress(78, 'Building environment & shaders...');
        const preset = GRAPHICS_PRESET_MAP[this.settings.graphicsPreset];
        const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
        this.trackScene = buildTrackScene(
          this.trackData,
          preset,
          maxAniso,
          this.settings.hdrReflections
        );
        this.scene.add(this.trackScene.group);

        // Bake equirectangular HDRI sky panorama into PMREM environment reflections (High+)
        if (this.trackScene.hdrSkyTexture && preset.enableHdriSky) {
          try {
            const pmrem = new THREE.PMREMGenerator(this.renderer);
            pmrem.compileEquirectangularShader();
            this.trackEnvMapTex = pmrem.fromEquirectangular(this.trackScene.hdrSkyTexture).texture;
            pmrem.dispose();
            if (this.settings.hdrReflections?.envReflections !== false) {
              this.scene.environment = this.trackEnvMapTex;
            }
          } catch {
            // Keep studio fallback envMapTex if equirectangular PMREM fails
          }
        }

        const spec = this.trackData.spec;
        this.scene.background = new THREE.Color(spec.fogColor);
        this.scene.fog = new THREE.FogExp2(
          spec.fogColor,
          spec.fogDensity * preset.fogMultiplier
        );
        this.sunLight.color.set(spec.sunColor);
        this.sunLight.intensity = spec.sunIntensity;
        this.hemiLight.color.set(spec.hemiSky);
        this.hemiLight.groundColor.set(spec.hemiGround);
        this.hemiLight.intensity = spec.hasRain ? 0.82 : 0.56;

        if (!CAR_MAP[carId].glbUrl) {
          this.swapCarModel(carId);
        }
        this.resetRaceState();

        const finalizeStart = () => {
          if (this.disposed) return;
          if (!isSoftwareGl) {
            this.renderer.compile(this.scene, this.camera);
          }
          this.callbacks.onLoadProgress(100, 'Ready to launch');
          this.audio.enterGameplay(CAR_MAP[carId]);
          this.audio.playIgnition(CAR_MAP[carId]);
        };

        if (CAR_MAP[carId].glbUrl) {
          this.callbacks.onLoadProgress(90, `Loading ${CAR_MAP[carId].brand} 3D model...`);
          let finished = false;
          const finishOnce = () => {
            if (finished) return;
            finished = true;
            finalizeStart();
          };
          // Safety cap so slow networks still enter gameplay smoothly
          const fallbackTimer = window.setTimeout(finishOnce, 8000);
          loadGlbCarModel(CAR_MAP[carId], {
            isSoftwareGl,
            includeHeadlightSpot: true,
            reflections: this.settings.hdrReflections,
          })
            .then((glbRig) => {
              window.clearTimeout(fallbackTimer);
              if (!this.disposed && this.mode === 'race' && this.carId === carId) {
                ++this.carSwapToken;
                if (this.carRig) {
                  this.scene.remove(this.carRig.root);
                  this.carRig.dispose();
                }
                const reflBoost = this.settings.hdrReflections?.carBodyReflections === false ? 0.35 : 1.15;
                glbRig.paintMaterial.envMapIntensity =
                  GRAPHICS_PRESET_MAP[this.settings.graphicsPreset].reflectionIntensity * reflBoost;
                if (this.vehicle) {
                  glbRig.root.position.set(this.vehicle.x, this.vehicle.y, this.vehicle.z);
                  glbRig.root.rotation.order = 'YXZ';
                  glbRig.root.rotation.set(this.groundPitchSmoothed, this.vehicle.heading, this.groundRollSmoothed);
                  applyCarDamageVisuals(glbRig, this.vehicle.damage);
                }
                this.scene.add(glbRig.root);
                this.carRig = glbRig;
                this.renderer.shadowMap.needsUpdate = true;
              } else {
                glbRig.dispose();
              }
              finishOnce();
            })
            .catch(() => {
              window.clearTimeout(fallbackTimer);
              finishOnce();
            });
        } else {
          finalizeStart();
        }
      }, 45);
    }, 35);
  }

  public resetRaceState(): void {
    if (!this.trackData) return;
    const car = CAR_MAP[this.carId];
    this.vehicle = createInitialVehicleState(this.trackData, car);

    // Apply clean staggered grid offset when racing inside a multiplayer room
    const room = this.multiplayer?.getRoom();
    if (room && room.players.length > 1) {
      const { lateral, back } = this.multiplayer!.getMyGridOffset();
      const s0 = this.trackData.samples[0];
      const spawnX = s0.x + s0.nx * lateral - s0.tx * back;
      const spawnZ = s0.z + s0.nz * lateral - s0.tz * back;
      const q = queryTrackAt(this.trackData, spawnX, spawnZ, 0);
      this.vehicle.x = spawnX;
      this.vehicle.z = spawnZ;
      this.vehicle.y = sampleTerrainHeight(this.trackData, q.sample.y, q.lateralOffset, spawnX, spawnZ) + 0.02;
    }

    if (this.carRig) {
      applyCarDamageVisuals(this.carRig, this.vehicle.damage);
      this.carRig.root.position.set(this.vehicle.x, this.vehicle.y, this.vehicle.z);
      this.carRig.root.rotation.order = 'YXZ';
      this.carRig.root.rotation.set(0, this.vehicle.heading, 0);
    }

    this.countdownTimer = 3.2;
    this.lastCountdownInt = 4;
    this.raceElapsed = 0;
    this.phase = 'countdown';
    this.callbacks.onPhaseChange('countdown');
    this.clearInput();

    this.camUserYaw = 0;
    this.camUserPitch = 0.2;
    this.camIdleTimer = 10;
    this.camHeadingSmoothed = this.vehicle.heading;
    this.camTrauma = 0;
    this.snapCameraBehindCar();
    this.pushHudSnapshot();
  }

  public setPhase(phase: RacePhase): void {
    this.phase = phase;
    if (phase !== 'playing') {
      this.clearInput();
    }
    this.callbacks.onPhaseChange(phase);
  }

  public clearInput(): void {
    this.input.left = false;
    this.input.right = false;
    this.input.accel = false;
    this.input.brake = false;
    this.input.reverse = false;
    this.input.handbrake = false;
    this.input.nitro = false;
    this.input.shiftUpQueued = false;
    this.input.shiftDownQueued = false;
  }

  public setInputFlag<K extends keyof InputState>(key: K, value: InputState[K]): void {
    this.input[key] = value;
  }

  public queueShiftUp(): void {
    this.input.shiftUpQueued = true;
  }

  public queueShiftDown(): void {
    this.input.shiftDownQueued = true;
  }

  public cycleCameraMode(): CameraMode {
    const order: CameraMode[] = ['chase', 'far', 'hood'];
    const next = order[(order.indexOf(this.cameraMode) + 1) % order.length];
    this.cameraMode = next;
    this.camUserYaw = 0;
    this.camUserPitch = next === 'hood' ? 0.04 : 0.2;
    return next;
  }

  public resetCameraAngle(): void {
    this.camUserYaw = 0;
    this.camUserPitch = 0.2;
    this.camIdleTimer = 10;
  }

  /**
   * Engine ignition / start-stop button handler (strictly no-op in silent lobby).
   */
  public toggleEngineIgnition(): void {
    if (this.mode !== 'race' || !this.vehicle) return;
    const car = CAR_MAP[this.carId];
    this.vehicle.engineOn = !this.vehicle.engineOn;
    if (this.vehicle.engineOn) {
      this.vehicle.startupTimer = 1.65;
      this.vehicle.exhaustFlare = 1.0;
      this.vehicle.rpm = Math.max(this.vehicle.rpm, car.idleRpm * 2.1);
      this.audio.enterGameplay(car);
      this.audio.playIgnition(car);
    } else {
      this.vehicle.throttle = 0;
      this.vehicle.exhaustFlare = 0;
    }
    this.pushHudSnapshot();
  }

  /**
   * Free 360° horizontal & full vertical camera rotation via drag/touch.
   */
  public dragCamera(deltaX: number, deltaY: number): void {
    const sens = 0.0065 * this.settings.camera.sensitivity;
    if (this.mode === 'showroom') {
      this.showroomYaw -= deltaX * sens * 1.15;
      this.showroomPitch = Math.max(
        0.06,
        Math.min(1.18, this.showroomPitch + deltaY * sens)
      );
      return;
    }

    // In race mode: full 360° horizontal + full vertical look up/down
    this.camUserYaw -= deltaX * sens;
    // Wrap yaw cleanly within [-PI, PI]
    if (this.camUserYaw > Math.PI) this.camUserYaw -= Math.PI * 2;
    if (this.camUserYaw < -Math.PI) this.camUserYaw += Math.PI * 2;
    this.camUserPitch = Math.max(
      -0.38,
      Math.min(1.18, this.camUserPitch + deltaY * sens)
    );
    this.camIdleTimer = 0;
  }

  private snapCameraBehindCar(): void {
    if (!this.vehicle) return;
    const dist = this.settings.camera.distance;
    const height = this.settings.camera.height;
    const hx = Math.sin(this.vehicle.heading);
    const hz = Math.cos(this.vehicle.heading);
    this.camPos.set(
      this.vehicle.x - hx * dist,
      this.vehicle.y + height,
      this.vehicle.z - hz * dist
    );
    this.camTarget.set(this.vehicle.x, this.vehicle.y + 1.25, this.vehicle.z);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camTarget);
  }

  private spawnParticle(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    r: number,
    g: number,
    b: number,
    gravity = 4.2
  ): void {
    const p = this.particles[this.particleCursor];
    this.particleCursor = (this.particleCursor + 1) % this.MAX_PARTICLES;
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.life = life;
    p.maxLife = life;
    p.r = r;
    p.g = g;
    p.b = b;
    p.gravity = gravity;
  }

  private startLoop(): void {
    const tick = (now: number) => {
      if (this.disposed) return;

      // Enforce 30 FPS or 60 FPS cap
      const minInterval = this.settings.fpsLimit === 30 ? 31 : 0;
      const elapsedSinceDraw = now - this.lastFrameRenderMs;
      if (!isSoftwareGl && minInterval > 0 && elapsedSinceDraw < minInterval) {
        this.rafId = requestAnimationFrame(tick);
        return;
      }

      const rawDt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
      this.lastTime = now;
      this.lastFrameRenderMs = now;
      this.fpsSamples = this.fpsSamples * 0.9 + (1 / rawDt) * 0.1;

      this.update(rawDt, now);
      this.renderer.render(this.scene, this.camera);

      if (isSoftwareGl) {
        this.afterDraw(() => {
          if (!this.disposed) tick(performance.now());
        });
      } else {
        this.rafId = requestAnimationFrame(tick);
      }
    };

    this.rafId = requestAnimationFrame(tick);
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || !gl.fenceSync) {
      this.rafId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (state === gl.UNSIGNALED) {
        this.rafId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.rafId = window.setTimeout(cb, 80);
      }
    };
    this.rafId = window.setTimeout(poll, 5);
  }

  private update(dt: number, nowMs: number): void {
    if (this.mode === 'showroom') {
      this.updateShowroom(dt, nowMs);
      return;
    }
    if (!this.vehicle || !this.carRig || !this.trackData || !this.trackScene) return;

    const car = CAR_MAP[this.carId];

    // Keep sky dome anchored on camera
    this.trackScene.skyMesh.position.copy(this.camera.position);

    // Countdown timer
    if (this.phase === 'countdown') {
      this.countdownTimer -= dt;
      const curInt = Math.ceil(this.countdownTimer);
      if (curInt < this.lastCountdownInt && curInt >= 1 && curInt <= 3) {
        this.lastCountdownInt = curInt;
        this.audio.playCountdownBeep(false);
      }
      if (this.countdownTimer <= 0) {
        this.audio.playCountdownBeep(true);
        this.phase = 'playing';
        this.callbacks.onPhaseChange('playing');
      }
    }

    // Active simulation physics
    if (this.phase === 'playing') {
      this.raceElapsed += dt;
      const stepRes = stepVehiclePhysics(this.vehicle, this.input, car, this.trackData, dt, {
        drivingMode: this.settings.gameplay.drivingMode,
        transmission: this.settings.gameplay.transmission,
        colliders: this.trackScene.colliders,
      });

      if (stepRes.gearChanged) {
        this.audio.playShiftPop();
      }

      if (stepRes.collided) {
        this.camTrauma = Math.min(1, this.camTrauma + 0.4 + stepRes.collisionSeverity * 0.65);
        this.audio.playCollision(stepRes.collisionSeverity);
        applyCarDamageVisuals(this.carRig, this.vehicle.damage);
        if (this.settings.gameplay.vibration && typeof navigator !== 'undefined' && navigator.vibrate) {
          navigator.vibrate(Math.round(45 + stepRes.collisionSeverity * 120));
        }
        // Sparks/debris burst on collision
        const burst = Math.floor(10 * GRAPHICS_PRESET_MAP[this.settings.graphicsPreset].particleQuality + 4);
        for (let i = 0; i < burst; i++) {
          this.spawnParticle(
            this.vehicle.x + Math.sin(this.vehicle.heading) * 2.1,
            this.vehicle.y + 0.65,
            this.vehicle.z + Math.cos(this.vehicle.heading) * 2.1,
            (Math.random() - 0.5) * 14,
            2 + Math.random() * 6,
            (Math.random() - 0.5) * 14,
            0.35 + Math.random() * 0.35,
            1.0,
            0.68,
            0.18
          );
        }
      }

      if (stepRes.glassJustBroke) {
        this.audio.playGlassBreak();
      }

      if (stepRes.finished) {
        this.phase = 'finished';
        this.callbacks.onPhaseChange('finished');
        this.callbacks.onRaceFinish({
          mapId: this.mapId,
          carId: this.carId,
          timeSec: this.raceElapsed,
          driftScore: this.vehicle.driftScore + Math.round(this.vehicle.activeDriftPoints * this.vehicle.driftCombo),
          distanceMeters: this.vehicle.distanceTraveled,
          damagePct: Math.round(this.vehicle.damage.total * 100),
        });
      }

      // Emit dust, mud splashes, or tire drift smoke
      const pQuality = GRAPHICS_PRESET_MAP[this.settings.graphicsPreset].particleQuality;
      if (this.vehicle.speedKmh > 25 && Math.random() < 0.72 * pQuality) {
        const rearX = this.vehicle.x - Math.sin(this.vehicle.heading) * 2.1;
        const rearZ = this.vehicle.z - Math.cos(this.vehicle.heading) * 2.1;
        const side = Math.random() < 0.5 ? -0.9 : 0.9;
        const rx = rearX + Math.cos(this.vehicle.heading) * side;
        const rz = rearZ - Math.sin(this.vehicle.heading) * side;

        if (this.vehicle.surface === 'water') {
          this.spawnParticle(rx, this.vehicle.y + 0.25, rz, (Math.random() - 0.5) * 4.5, 3.2 + Math.random() * 2.8, (Math.random() - 0.5) * 4.5, 0.52, 0.72, 0.88, 0.98);
        } else if (this.vehicle.surface === 'sand' || this.vehicle.surface === 'desert-sand' || this.trackData.spec.hasDust) {
          this.spawnParticle(rx, this.vehicle.y + 0.25, rz, (Math.random() - 0.5) * 2.5, 1.2 + Math.random() * 1.8, (Math.random() - 0.5) * 2.5, 0.75, 0.86, 0.71, 0.5);
        } else if (this.vehicle.surface === 'puddle' || this.vehicle.surface === 'mud') {
          this.spawnParticle(rx, this.vehicle.y + 0.2, rz, (Math.random() - 0.5) * 3.8, 2.6 + Math.random() * 2.8, (Math.random() - 0.5) * 3.8, 0.48, 0.38, 0.3, 0.22);
        } else if (this.vehicle.surface === 'grass') {
          this.spawnParticle(rx, this.vehicle.y + 0.2, rz, (Math.random() - 0.5) * 3.0, 1.4 + Math.random() * 1.6, (Math.random() - 0.5) * 3.0, 0.44, 0.42, 0.58, 0.3);
        } else if (this.vehicle.isDrifting || this.vehicle.handbrake > 0) {
          this.spawnParticle(rx, this.vehicle.y + 0.2, rz, (Math.random() - 0.5) * 1.8, 0.9 + Math.random() * 1.1, (Math.random() - 0.5) * 1.8, 0.65, 0.88, 0.9, 0.94);
        }
      }
    }

    // Update car transform with 4-wheel terrain contact sampling (prevents sinking/floating on hills!)
    const v = this.vehicle;
    const fwdX = Math.sin(v.heading);
    const fwdZ = Math.cos(v.heading);
    const rgtX = Math.cos(v.heading);
    const rgtZ = -Math.sin(v.heading);
    const halfWb = car.wheelBase * 0.5;
    const halfTw = car.width * 0.42;

    const sampleG = (wx: number, wz: number) => {
      const q = queryTrackAt(this.trackData!, wx, wz, v.trackIndex);
      return sampleTerrainHeight(this.trackData!, q.roadY, q.lateralOffset, wx, wz);
    };
    const hFL = sampleG(v.x + fwdX * halfWb - rgtX * halfTw, v.z + fwdZ * halfWb - rgtZ * halfTw);
    const hFR = sampleG(v.x + fwdX * halfWb + rgtX * halfTw, v.z + fwdZ * halfWb + rgtZ * halfTw);
    const hRL = sampleG(v.x - fwdX * halfWb - rgtX * halfTw, v.z - fwdZ * halfWb - rgtZ * halfTw);
    const hRR = sampleG(v.x - fwdX * halfWb + rgtX * halfTw, v.z - fwdZ * halfWb + rgtZ * halfTw);
    const avgWheelY = (hFL + hFR + hRL + hRR) * 0.25;
    const frontH = (hFL + hFR) * 0.5;
    const rearH = (hRL + hRR) * 0.5;
    const leftH = (hFL + hRL) * 0.5;
    const rightH = (hFR + hRR) * 0.5;
    const groundedY = Math.max(v.y, avgWheelY);

    const targetGroundPitch = Math.max(
      -0.32,
      Math.min(0.32, Math.atan2(rearH - frontH, car.wheelBase))
    );
    const targetGroundRoll = Math.max(
      -0.28,
      Math.min(0.28, Math.atan2(rightH - leftH, halfTw * 2))
    );
    this.groundPitchSmoothed = THREE.MathUtils.damp(this.groundPitchSmoothed, targetGroundPitch, 11, dt);
    this.groundRollSmoothed = THREE.MathUtils.damp(this.groundRollSmoothed, targetGroundRoll, 11, dt);

    this.carRig.root.position.set(v.x, groundedY + 0.01, v.z);
    this.carRig.root.rotation.order = 'YXZ';
    this.carRig.root.rotation.set(this.groundPitchSmoothed, v.heading, this.groundRollSmoothed);
    this.carRig.bodyGroup.position.y = v.suspensionBounce;
    this.carRig.bodyGroup.rotation.x = v.bodyPitch;
    this.carRig.bodyGroup.rotation.z = v.bodyRoll;

    for (const pivot of this.carRig.frontWheelPivots) {
      pivot.rotation.y = v.steerAngle;
    }
    for (const w of this.carRig.wheelMeshes) {
      w.rotation.x = v.wheelSpin;
    }
    this.carRig.steeringWheelMesh.rotation.z = -v.steerAngle * 2.4;

    // Startup headlight sweep animation
    const hlBoost = v.startupTimer > 0 ? 0.6 + Math.sin(v.startupTimer * 18) * 1.4 + 1.1 : 1.9;
    this.carRig.headlightMat.emissiveIntensity = hlBoost;
    this.carRig.brakeLightMat.emissiveIntensity = v.isBrakingLights ? 3.4 : 0.45;
    this.carRig.reverseLightMat.emissiveIntensity = v.isReversingLights ? 2.6 : 0.0;

    for (const cone of this.carRig.exhaustFlames) {
      const m = cone.material as THREE.MeshBasicMaterial;
      m.opacity = v.exhaustFlare * (0.45 + Math.random() * 0.5);
      cone.scale.set(1, 0.6 + v.exhaustFlare * (0.65 + Math.random() * 0.6), 1);
    }

    // Keep shadow frustum tight around player car
    this.sunLight.position.set(v.x + 32, v.y + 48, v.z + 24);
    this.sunLight.target.position.set(v.x, v.y, v.z);

    // Shimmering ocean & river ripple UV animation
    if (this.trackScene.waterBumpTextures.length > 0) {
      for (const tex of this.trackScene.waterBumpTextures) {
        tex.offset.x = (tex.offset.x + dt * 0.045) % 1;
        tex.offset.y = (tex.offset.y + dt * 0.08) % 1;
      }
    }

    // Subtle rain animation in Green Monsoon
    if (this.trackScene.rainPoints) {
      this.trackScene.rainPoints.position.set(v.x, v.y, v.z);
      const posAttr = this.trackScene.rainPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      for (let i = 0; i < arr.length; i += 3) {
        arr[i + 1] -= dt * 36;
        if (arr[i + 1] < 0) arr[i + 1] = 40;
      }
      posAttr.needsUpdate = true;
    }

    // Advance wind-responsive 3D grass shader uniforms
    if (this.trackScene.windUniforms.length > 0) {
      for (const u of this.trackScene.windUniforms) {
        u.value += dt;
      }
    }

    // Keep volumetric sunbeam god rays anchored near the player across 4-6km maps
    if (this.trackScene.volumetricGroup) {
      this.trackScene.volumetricGroup.position.set(v.x, v.y, v.z);
    }

    // Subtle sunlit ambient dust motes / drifting pollen (High+ presets)
    const activePreset = GRAPHICS_PRESET_MAP[this.settings.graphicsPreset];
    if (activePreset.enableAmbientDust && Math.random() < 0.22) {
      const isForest = this.mapId === 'open-nature' || this.mapId === 'green-monsoon';
      this.spawnParticle(
        v.x + (Math.random() - 0.5) * 44,
        v.y + 1.5 + Math.random() * 11,
        v.z + (Math.random() - 0.5) * 44,
        (Math.random() - 0.5) * 0.9,
        -0.1 + Math.random() * 0.35,
        (Math.random() - 0.5) * 0.9,
        2.5 + Math.random() * 1.4,
        isForest ? 0.96 : 0.98,
        isForest ? 0.92 : 0.88,
        isForest ? 0.65 : 0.72,
        0.04
      );
    }

    // Advance pooled particles
    this.updateParticles(dt);

    // Sync local multiplayer peers
    this.updateMultiplayerPeers(dt);

    // Update advanced 3rd-person chase camera
    this.updateChaseCamera(dt);

    // Update Web Audio engine synth
    this.audio.updateTelemetry({
      active: (this.phase === 'playing' || this.phase === 'countdown') && v.engineOn,
      rpm: v.rpm,
      redlineRpm: car.redlineRpm,
      idleRpm: car.idleRpm,
      speedKmh: v.speedKmh,
      throttle: v.throttle,
      isDrifting: v.isDrifting,
      handbrake: v.handbrake > 0,
      surface: v.surface,
      hasRain: this.trackData.spec.hasRain,
      nitroActive: v.nitroActive,
    });

    // Throttled HUD updates (~15Hz) so React never bottlenecks WebGL
    this.hudTimer += dt;
    if (this.hudTimer >= 0.066) {
      this.hudTimer = 0;
      this.pushHudSnapshot();
    }
  }

  private updateShowroom(dt: number, nowMs: number): void {
    this.showroomYaw += dt * 0.16;
    const dist = this.showroomDist;
    const cx = Math.sin(this.showroomYaw) * Math.cos(this.showroomPitch) * dist;
    const cy = Math.sin(this.showroomPitch) * dist + 0.9;
    const cz = Math.cos(this.showroomYaw) * Math.cos(this.showroomPitch) * dist;
    this.camera.position.set(cx, cy, cz);
    this.camera.lookAt(0, 0.72, 0);
    if (this.carRig) {
      this.carRig.headlightMat.emissiveIntensity = 1.6 + Math.sin(nowMs * 0.002) * 0.25;
      for (const w of this.carRig.wheelMeshes) {
        w.rotation.x = 0;
      }
    }
  }

  private updateParticles(dt: number): void {
    const pos = this.particlePositions;
    const col = this.particleColors;
    for (let i = 0; i < this.MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (p.life <= 0) {
        pos[i * 3 + 1] = -999;
        continue;
      }
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vy -= p.gravity * dt;
      const a = Math.max(0, p.life / p.maxLife);
      pos[i * 3] = p.x;
      pos[i * 3 + 1] = p.y;
      pos[i * 3 + 2] = p.z;
      col[i * 3] = p.r * a;
      col[i * 3 + 1] = p.g * a;
      col[i * 3 + 2] = p.b * a;
    }
    this.particlePoints.geometry.attributes.position.needsUpdate = true;
    this.particlePoints.geometry.attributes.color.needsUpdate = true;
  }

  private updateMultiplayerPeers(dt: number): void {
    if (!this.multiplayer || !this.vehicle) return;
    const room = this.multiplayer.getRoom();
    if (!room) {
      if (this.peerRigs.size > 0) this.clearPeers();
      return;
    }

    this.netSyncTimer += dt;
    if (this.netSyncTimer >= 0.066) {
      this.netSyncTimer = 0;
      this.multiplayer.broadcastState({
        name: this.playerName,
        carId: this.carId,
        x: this.vehicle.x,
        y: this.vehicle.y,
        z: this.vehicle.z,
        vx: this.vehicle.vx,
        vz: this.vehicle.vz,
        heading: this.vehicle.heading,
        pitch: this.groundPitchSmoothed,
        roll: this.groundRollSmoothed,
        steerAngle: this.vehicle.visualSteer,
        speedKmh: this.vehicle.speedKmh,
        brakeLights: this.vehicle.isBrakingLights,
        nitroActive: this.vehicle.nitroActive,
      });
    }

    const nowMs = Date.now();
    const peers = this.multiplayer.getPeers();
    const aliveIds = new Set<string>();
    for (const p of peers) {
      aliveIds.add(p.id);
      let entry = this.peerRigs.get(p.id);
      if (!entry || entry.carId !== p.carId) {
        if (entry) {
          this.scene.remove(entry.rig.root);
          entry.labelSprite.material.map?.dispose();
          entry.labelSprite.material.dispose();
          entry.rig.dispose();
        }
        const rig = buildSupercarModel(CAR_MAP[p.carId], { isSoftwareGl });
        const labelSprite = this.createDriverLabelSprite(p.name);
        rig.root.add(labelSprite);
        rig.root.position.set(p.x, p.y, p.z);
        rig.root.rotation.order = 'YXZ';
        rig.root.rotation.set(p.pitch ?? 0, p.heading, p.roll ?? 0);
        this.scene.add(rig.root);

        entry = {
          carId: p.carId,
          name: p.name,
          rig,
          labelSprite,
          glbRequested: false,
          current: {
            x: p.x,
            y: p.y,
            z: p.z,
            heading: p.heading,
            pitch: p.pitch ?? 0,
            roll: p.roll ?? 0,
          },
        };
        this.peerRigs.set(p.id, entry);
      } else if (entry.name !== p.name) {
        entry.name = p.name;
        entry.rig.root.remove(entry.labelSprite);
        entry.labelSprite.material.map?.dispose();
        entry.labelSprite.material.dispose();
        entry.labelSprite = this.createDriverLabelSprite(p.name);
        entry.rig.root.add(entry.labelSprite);
      }

      // Upgrade rival car rig to the real uploaded GLB model if available
      const peerSpec = CAR_MAP[p.carId];
      if (peerSpec.glbUrl && !entry.glbRequested) {
        entry.glbRequested = true;
        const peerId = p.id;
        const targetCarId = p.carId;
        loadGlbCarModel(peerSpec, {
          isSoftwareGl,
          includeHeadlightSpot: false,
          reflections: this.settings.hdrReflections,
        })
          .then((glbRig) => {
            const cur = this.peerRigs.get(peerId);
            if (!cur || cur.carId !== targetCarId || this.disposed) {
              glbRig.dispose();
              return;
            }
            this.scene.remove(cur.rig.root);
            cur.rig.root.remove(cur.labelSprite);
            cur.rig.dispose();
            glbRig.root.add(cur.labelSprite);
            glbRig.root.position.set(cur.current.x, cur.current.y, cur.current.z);
            glbRig.root.rotation.order = 'YXZ';
            glbRig.root.rotation.set(cur.current.pitch, cur.current.heading, cur.current.roll);
            this.scene.add(glbRig.root);
            cur.rig = glbRig;
          })
          .catch(() => {
            // Keep procedural fallback if GLB fails to load
          });
      }

      // Smooth exponential interpolation + velocity dead-reckoning + wrapped heading angle
      entry.current = interpolatePeerTransform(entry.current, p, dt, nowMs);
      entry.rig.root.position.set(entry.current.x, entry.current.y, entry.current.z);
      entry.rig.root.rotation.order = 'YXZ';
      entry.rig.root.rotation.set(entry.current.pitch, entry.current.heading, entry.current.roll);

      // Animate rival wheels, steering, brake lights & nitro flames
      const spinDelta = (p.speedKmh / 3.6) * dt * 2.2;
      for (const w of entry.rig.wheelMeshes) {
        w.rotation.x += spinDelta;
      }
      for (const fp of entry.rig.frontWheelPivots) {
        fp.rotation.y = p.steerAngle ?? 0;
      }
      entry.rig.brakeLightMat.emissiveIntensity = p.brakeLights ? 3.2 : 0.75;
      for (const flame of entry.rig.exhaustFlames) {
        (flame.material as THREE.MeshBasicMaterial).opacity = p.nitroActive ? 0.85 : 0;
      }
    }

    for (const [id, entry] of this.peerRigs.entries()) {
      if (!aliveIds.has(id)) {
        this.scene.remove(entry.rig.root);
        entry.labelSprite.material.map?.dispose();
        entry.labelSprite.material.dispose();
        entry.rig.dispose();
        this.peerRigs.delete(id);
      }
    }
  }

  private updateChaseCamera(dt: number): void {
    if (!this.vehicle || !this.trackData) return;
    const v = this.vehicle;
    const camCfg = this.settings.camera;

    this.camIdleTimer += dt;
    this.camTrauma = Math.max(0, this.camTrauma - dt * 2.2);

    // Smooth auto-recenter behind car once driving starts (camera never gets permanently stuck!)
    const isDriving = v.speedKmh > 8 || v.throttle > 0.1;
    if (
      this.settings.gameplay.autoCenterCamera &&
      this.camIdleTimer > 0.85 &&
      isDriving
    ) {
      const recenterRate = 2.6 * camCfg.followSpeed;
      this.camUserYaw = THREE.MathUtils.damp(this.camUserYaw, 0, recenterRate, dt);
      const targetPitch = this.cameraMode === 'hood' ? 0.04 : 0.2;
      this.camUserPitch = THREE.MathUtils.damp(this.camUserPitch, targetPitch, recenterRate * 0.8, dt);
    }

    // Dynamic FOV kick with speed (up to 506 km/h)
    const speedRatio = Math.min(1, v.speedKmh / 506);
    const targetFov =
      (this.cameraMode === 'hood' ? 68 : 60) +
      speedRatio * 18 +
      (v.nitroActive ? 6 : 0);
    this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 5.5, dt);
    this.camera.updateProjectionMatrix();

    if (this.cameraMode === 'hood') {
      const hx = Math.sin(v.heading);
      const hz = Math.cos(v.heading);
      _vecA.set(v.x + hx * 0.72, v.y + 1.18 + v.suspensionBounce, v.z + hz * 0.72);
      const lookYaw = v.heading + this.camUserYaw;
      _vecB.set(
        _vecA.x + Math.sin(lookYaw) * 28,
        _vecA.y - Math.sin(this.camUserPitch) * 14,
        _vecA.z + Math.cos(lookYaw) * 28
      );
      this.camera.position.copy(_vecA);
      this.camera.lookAt(_vecB);
      return;
    }

    // Smooth yaw follow with drift lag
    let diff = v.heading - this.camHeadingSmoothed;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    const followLambda = (v.isDrifting ? 3.2 : 5.4) * camCfg.followSpeed;
    this.camHeadingSmoothed += diff * (1 - Math.exp(-followLambda * dt));

    const modeDist = this.cameraMode === 'far' ? camCfg.distance + 2.6 : camCfg.distance;
    const accelPull = v.throttle * speedRatio * 1.45 + (v.nitroActive ? 0.9 : 0) - v.brake * 0.75;
    const dist = Math.max(4.2, modeDist + accelPull);

    const orbitYaw = this.camHeadingSmoothed + Math.PI + this.camUserYaw;
    const horiz = Math.cos(this.camUserPitch) * dist;
    const desiredX = v.x + Math.sin(orbitYaw) * horiz;
    const desiredZ = v.z + Math.cos(orbitYaw) * horiz;
    const rawDesiredY = v.y + camCfg.height * 0.48 + Math.sin(this.camUserPitch) * dist;

    // Prevent camera from clipping through terrain!
    const groundInfo = queryTrackAt(this.trackData, desiredX, desiredZ, v.trackIndex);
    const terrainY = sampleTerrainHeight(
      this.trackData,
      groundInfo.roadY,
      groundInfo.lateralOffset,
      desiredX,
      desiredZ
    );
    const desiredY = Math.max(terrainY + 1.05, rawDesiredY);

    _vecA.set(desiredX, desiredY, desiredZ);
    const posLambda = 8.5 * camCfg.followSpeed;
    this.camPos.lerp(_vecA, 1 - Math.exp(-posLambda * dt));

    // Smooth target anchor attached to car
    _vecB.set(
      v.x + Math.sin(v.heading) * (1.2 + speedRatio * 1.4),
      v.y + 1.25 + v.suspensionBounce * 0.5,
      v.z + Math.cos(v.heading) * (1.2 + speedRatio * 1.4)
    );
    this.camTarget.lerp(_vecB, 1 - Math.exp(-12 * dt));

    // Impact trauma^2 shake
    const shake = this.camTrauma * this.camTrauma * 0.42;
    this.camera.position.set(
      this.camPos.x + (Math.random() - 0.5) * shake,
      this.camPos.y + (Math.random() - 0.5) * shake,
      this.camPos.z + (Math.random() - 0.5) * shake
    );
    this.camera.lookAt(this.camTarget);
  }

  private pushHudSnapshot(): void {
    if (!this.vehicle || !this.trackData) return;
    const v = this.vehicle;
    const car = CAR_MAP[this.carId];
    const sample = this.trackData.samples[v.trackIndex] || this.trackData.samples[0];
    const dot = Math.sin(v.heading) * sample.tx + Math.cos(v.heading) * sample.tz;

    this.callbacks.onHudUpdate({
      speedKmh: Math.round(v.displaySpeedKmh),
      rpm: Math.round(v.rpm),
      redlineRpm: car.redlineRpm,
      gear: v.gear,
      nitro: Math.round(v.nitro),
      nitroActive: v.nitroActive,
      progress: v.trackProgress,
      distanceMeters: Math.round(v.distanceTraveled),
      totalLengthMeters: Math.round(this.trackData.totalLength),
      elapsedSec: this.raceElapsed,
      driftScore: Math.round(v.driftScore),
      activeDriftPoints: Math.round(v.activeDriftPoints),
      driftCombo: v.driftCombo,
      isDrifting: v.isDrifting,
      isOffRoad: v.isOffRoad,
      damageTotal: Math.round(v.damage.total * 100),
      damageWindows: v.damage.windows,
      surface: v.surface,
      countdown: Math.min(3, Math.max(0, Math.ceil(this.countdownTimer))),
      cameraMode: this.cameraMode,
      wrongWay: v.speedKmh > 18 && dot < -0.35,
      fpsEstimate: Math.round(Math.min(60, this.fpsSamples)),
      carX: v.x,
      carZ: v.z,
      carHeading: v.heading,
      engineOn: v.engineOn,
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    clearTimeout(this.rafId);
    this.resizeObserver?.disconnect();
    this.renderer.domElement.removeEventListener('webglcontextlost', this.webglLostHandler);
    this.clearTrack();
    this.clearPeers();
    if (this.carRig) {
      this.carRig.dispose();
      this.carRig = null;
    }
    this.particlePoints.geometry.dispose();
    (this.particlePoints.material as THREE.Material).dispose();
    this.trackEnvMapTex?.dispose();
    this.envMapTex?.dispose();
    this.audio.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
