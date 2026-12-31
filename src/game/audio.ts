import type { AudioSettings, CarSpec, SurfaceType } from './types';

/**
 * Glitch-free Web Audio procedural engine & FX synthesizer.
 *
 * Key guarantees:
 * - Strict silent lobby: NO AudioContext creation, NO music, NO engine hum,
 *   NO environmental ambience, and NO UI click noise while in lobby/menus.
 * - Single shared AudioContext & DynamicsCompressor limiter to eliminate clipping/crackle.
 * - Loop-safe pink-weighted filtered noise buffer (zero white-noise harshness or seam pops).
 * - Proper gain ramping (setTargetAtTime) & node disconnect onended to prevent leaks.
 */
export class RacingAudioEngine {
  private ctx: AudioContext | null = null;
  private limiter: DynamicsCompressorNode | null = null;
  private masterFilter: BiquadFilterNode | null = null;
  private masterGain: GainNode | null = null;
  private engineGain: GainNode | null = null;
  private envGain: GainNode | null = null;
  private fxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;

  private oscA: OscillatorNode | null = null;
  private oscB: OscillatorNode | null = null;
  private subOsc: OscillatorNode | null = null;
  private turboOsc: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineBodyGain: GainNode | null = null;
  private turboGain: GainNode | null = null;

  private windSrc: AudioBufferSourceNode | null = null;
  private tireSrc: AudioBufferSourceNode | null = null;
  private rainSrc: AudioBufferSourceNode | null = null;
  private windGain: GainNode | null = null;
  private tireGain: GainNode | null = null;
  private rainGain: GainNode | null = null;

  private musicTimer: number | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private started = false;
  private inGameplay = false;
  private activeCar: CarSpec | null = null;
  private lastCollisionMs = 0;
  private lastShiftMs = 0;

  private settings: AudioSettings = {
    master: 0.85,
    engine: 0.9,
    environment: 0.6,
    effects: 0.85,
    music: 0.35,
    muted: false,
  };

  public isLobbySilent(): boolean {
    return !this.inGameplay;
  }

  public isStarted(): boolean {
    return this.started;
  }

  public updateSettings(settings: AudioSettings): void {
    this.settings = settings;
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const activeMult = this.inGameplay && !settings.muted ? 1 : 0;
    this.masterGain.gain.setTargetAtTime(settings.master * activeMult * 0.72, now, 0.05);
    this.engineGain?.gain.setTargetAtTime(
      this.inGameplay ? settings.engine * 0.22 : 0,
      now,
      0.05
    );
    this.envGain?.gain.setTargetAtTime(
      this.inGameplay ? settings.environment * 0.2 : 0,
      now,
      0.05
    );
    this.fxGain?.gain.setTargetAtTime(
      this.inGameplay ? settings.effects * 0.42 : 0,
      now,
      0.05
    );
    this.musicGain?.gain.setTargetAtTime(
      this.inGameplay ? settings.music * 0.09 : 0,
      now,
      0.08
    );
  }

  /**
   * Explicitly switches audio into Lobby mode: COMPLETE SILENCE.
   * Stops any music loop, ramps all continuous gains to 0, and suspends the AudioContext.
   */
  public enterLobby(): void {
    this.inGameplay = false;
    this.stopMusicLoop();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.masterGain?.gain.setTargetAtTime(0, now, 0.025);
    this.engineGain?.gain.setTargetAtTime(0, now, 0.025);
    this.engineBodyGain?.gain.setTargetAtTime(0, now, 0.025);
    this.turboGain?.gain.setTargetAtTime(0, now, 0.025);
    this.windGain?.gain.setTargetAtTime(0, now, 0.025);
    this.tireGain?.gain.setTargetAtTime(0, now, 0.025);
    this.rainGain?.gain.setTargetAtTime(0, now, 0.025);
    this.envGain?.gain.setTargetAtTime(0, now, 0.025);
    this.fxGain?.gain.setTargetAtTime(0, now, 0.025);
    this.musicGain?.gain.setTargetAtTime(0, now, 0.025);

    if (this.ctx.state === 'running') {
      window.setTimeout(() => {
        if (!this.inGameplay && this.ctx && this.ctx.state === 'running') {
          this.ctx.suspend().catch(() => {});
        }
      }, 120);
    }
  }

  /**
   * Explicitly activates audio ONLY when starting gameplay from user interaction.
   */
  public enterGameplay(car: CarSpec): void {
    this.activeCar = car;
    this.inGameplay = true;
    this.unlockInternal();
    if (!this.ctx) return;
    this.setCarProfile(car);
    this.updateSettings(this.settings);
    this.startMusicLoop();
  }

  /**
   * Legacy safe unlock: does NOTHING while in the lobby so no stray sounds ever leak.
   */
  public unlock(): void {
    if (!this.inGameplay) return;
    this.unlockInternal();
  }

  private unlockInternal(): void {
    if (typeof window === 'undefined' || !this.inGameplay) return;
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as Window & { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AC) return;
      try {
        this.ctx = new AC({ latencyHint: 'playback' });
        this.setupGraph();
      } catch {
        this.ctx = null;
        return;
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  /**
   * Generates a warm, seamless pink-weighted noise buffer with cross-faded endpoints
   * so looping tire/wind/rain audio never crackles or clicks at seam boundaries.
   */
  private createSeamlessPinkNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const sampleRate = ctx.sampleRate;
    const durationSec = 3;
    const length = sampleRate * durationSec;
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);

    // Paul Kellet pink noise filter approximation (warm organic spectrum)
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    let peak = 0.001;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      const sample = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
      b6 = white * 0.115926;
      data[i] = sample;
      const abs = Math.abs(sample);
      if (abs > peak) peak = abs;
    }

    // Normalize gently & cross-fade tail into head for clickless looping
    const norm = 0.65 / peak;
    for (let i = 0; i < length; i++) {
      data[i] *= norm;
    }
    const fadeLen = Math.min(2048, Math.floor(length * 0.05));
    for (let i = 0; i < fadeLen; i++) {
      const t = i / fadeLen;
      data[i] = data[i] * t + data[length - fadeLen + i] * (1 - t);
    }
    return buffer;
  }

  private setupGraph(): void {
    if (!this.ctx || this.started) return;
    const ctx = this.ctx;

    // Anti-clipping DynamicsCompressor limiter + gentle ultrasonic smoothing filter
    this.limiter = ctx.createDynamicsCompressor();
    this.limiter.threshold.value = -14;
    this.limiter.knee.value = 14;
    this.limiter.ratio.value = 8;
    this.limiter.attack.value = 0.004;
    this.limiter.release.value = 0.16;

    this.masterFilter = ctx.createBiquadFilter();
    this.masterFilter.type = 'lowpass';
    this.masterFilter.frequency.value = 7200;
    this.masterFilter.Q.value = 0.6;

    const dcBlocker = ctx.createBiquadFilter();
    dcBlocker.type = 'highpass';
    dcBlocker.frequency.value = 28;
    dcBlocker.Q.value = 0.5;

    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = 0;

    this.masterGain.connect(dcBlocker);
    dcBlocker.connect(this.masterFilter);
    this.masterFilter.connect(this.limiter);
    this.limiter.connect(ctx.destination);

    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineGain.connect(this.masterGain);

    this.envGain = ctx.createGain();
    this.envGain.gain.value = 0;
    this.envGain.connect(this.masterGain);

    this.fxGain = ctx.createGain();
    this.fxGain.gain.value = 0;
    this.fxGain.connect(this.masterGain);

    this.musicGain = ctx.createGain();
    this.musicGain.gain.value = 0;
    this.musicGain.connect(this.masterGain);

    this.noiseBuffer = this.createSeamlessPinkNoiseBuffer(ctx);

    // Continuous engine chain (gentle warm tone — zero harsh digital buzzing)
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 460;
    this.engineFilter.Q.value = 1.6;

    this.engineBodyGain = ctx.createGain();
    this.engineBodyGain.gain.value = 0;
    this.engineFilter.connect(this.engineBodyGain);
    this.engineBodyGain.connect(this.engineGain);

    const oscAGain = ctx.createGain();
    oscAGain.gain.value = 0.38;
    const oscBGain = ctx.createGain();
    oscBGain.gain.value = 0.24;
    const subGain = ctx.createGain();
    subGain.gain.value = 0.34;

    this.oscA = ctx.createOscillator();
    this.oscB = ctx.createOscillator();
    this.subOsc = ctx.createOscillator();
    this.subOsc.type = 'triangle';
    this.oscA.type = this.activeCar?.sound.waveA ?? 'sawtooth';
    this.oscB.type = this.activeCar?.sound.waveB ?? 'triangle';

    this.oscA.connect(oscAGain).connect(this.engineFilter);
    this.oscB.connect(oscBGain).connect(this.engineFilter);
    this.subOsc.connect(subGain).connect(this.engineFilter);

    this.turboOsc = ctx.createOscillator();
    this.turboOsc.type = 'sine';
    this.turboGain = ctx.createGain();
    this.turboGain.gain.value = 0;
    this.turboOsc.connect(this.turboGain).connect(this.engineGain);

    this.oscA.start();
    this.oscB.start();
    this.subOsc.start();
    this.turboOsc.start();

    // Continuous wind loop (pink noise)
    this.windSrc = ctx.createBufferSource();
    this.windSrc.buffer = this.noiseBuffer;
    this.windSrc.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 420;
    windFilter.Q.value = 0.6;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    this.windSrc.connect(windFilter).connect(this.windGain).connect(this.envGain);
    this.windSrc.start();

    // Continuous tire friction loop (pink noise)
    this.tireSrc = ctx.createBufferSource();
    this.tireSrc.buffer = this.noiseBuffer;
    this.tireSrc.loop = true;
    const tireFilter = ctx.createBiquadFilter();
    tireFilter.type = 'bandpass';
    tireFilter.frequency.value = 1150;
    tireFilter.Q.value = 2.0;
    this.tireGain = ctx.createGain();
    this.tireGain.gain.value = 0;
    this.tireSrc.connect(tireFilter).connect(this.tireGain).connect(this.fxGain);
    this.tireSrc.start();

    // Continuous rain/monsoon loop (pink noise)
    this.rainSrc = ctx.createBufferSource();
    this.rainSrc.buffer = this.noiseBuffer;
    this.rainSrc.loop = true;
    const rainFilter = ctx.createBiquadFilter();
    rainFilter.type = 'bandpass';
    rainFilter.frequency.value = 950;
    rainFilter.Q.value = 0.45;
    this.rainGain = ctx.createGain();
    this.rainGain.gain.value = 0;
    this.rainSrc.connect(rainFilter).connect(this.rainGain).connect(this.envGain);
    this.rainSrc.start();

    this.started = true;
    this.updateSettings(this.settings);
  }

  private startMusicLoop(): void {
    if (this.musicTimer !== null || !this.ctx || !this.musicGain || !this.inGameplay) return;
    let step = 0;
    // Warm, calm cinematic synth chord progression (only plays during active races!)
    const bassNotes = [110, 110, 98, 98, 130.81, 130.81, 146.83, 123.47];
    this.musicTimer = window.setInterval(() => {
      if (
        !this.inGameplay ||
        !this.ctx ||
        !this.musicGain ||
        this.ctx.state !== 'running' ||
        this.settings.muted ||
        this.settings.music < 0.02
      ) {
        return;
      }
      const now = this.ctx.currentTime;
      const freq = bassNotes[step % bassNotes.length];
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      filter.type = 'lowpass';
      filter.frequency.value = 420;
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(0.22, now + 0.08);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.62);

      osc.connect(filter).connect(g).connect(this.musicGain);
      osc.onended = () => {
        osc.disconnect();
        filter.disconnect();
        g.disconnect();
      };
      osc.start(now);
      osc.stop(now + 0.66);
      step++;
    }, 680);
  }

  private stopMusicLoop(): void {
    if (this.musicTimer !== null) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  public setCarProfile(car: CarSpec): void {
    this.activeCar = car;
    if (!this.ctx || !this.oscA || !this.oscB) return;
    // Map harsh 'square' waves to warm 'sawtooth' so no buzzy aliasing occurs
    this.oscA.type = car.sound.waveA === 'square' ? 'sawtooth' : car.sound.waveA;
    this.oscB.type = car.sound.waveB === 'square' ? 'triangle' : car.sound.waveB;
  }

  public playIgnition(car: CarSpec): void {
    if (!this.inGameplay || this.settings.muted) return;
    this.unlockInternal();
    this.setCarProfile(car);
    if (!this.ctx || !this.engineGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(car.sound.baseFreq * 0.5, now);
    osc.frequency.exponentialRampToValueAtTime(car.sound.baseFreq * 1.9, now + 0.36);
    osc.frequency.exponentialRampToValueAtTime(car.sound.baseFreq * 0.92, now + 0.85);
    filter.type = 'lowpass';
    filter.frequency.value = 540;
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.32, now + 0.16);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.88);

    osc.connect(filter).connect(g).connect(this.engineGain);
    osc.onended = () => {
      osc.disconnect();
      filter.disconnect();
      g.disconnect();
    };
    osc.start(now);
    osc.stop(now + 0.92);
  }

  public updateTelemetry(params: {
    active: boolean;
    rpm: number;
    redlineRpm: number;
    idleRpm: number;
    speedKmh: number;
    throttle: number;
    isDrifting: boolean;
    handbrake: boolean;
    surface: SurfaceType;
    hasRain: boolean;
    nitroActive: boolean;
  }): void {
    if (!this.started || !this.ctx || !this.activeCar) return;
    const now = this.ctx.currentTime;

    if (!this.inGameplay || !params.active || this.settings.muted) {
      this.engineBodyGain?.gain.setTargetAtTime(0, now, 0.05);
      this.turboGain?.gain.setTargetAtTime(0, now, 0.05);
      this.windGain?.gain.setTargetAtTime(0, now, 0.06);
      this.tireGain?.gain.setTargetAtTime(0, now, 0.05);
      this.rainGain?.gain.setTargetAtTime(0, now, 0.08);
      return;
    }

    const s = this.activeCar.sound;
    const normRpm = Math.max(
      0,
      Math.min(1.06, (params.rpm - params.idleRpm) / Math.max(1000, params.redlineRpm - params.idleRpm))
    );
    const freq = s.baseFreq + (s.maxFreq * 0.85 - s.baseFreq) * normRpm;
    const loadMult = 0.52 + params.throttle * 0.42 + (params.nitroActive ? 0.18 : 0);

    this.engineBodyGain?.gain.setTargetAtTime(Math.min(1.0, loadMult), now, 0.045);
    this.oscA?.frequency.setTargetAtTime(freq, now, 0.03);
    this.oscB?.frequency.setTargetAtTime(freq * s.harmonicRatio, now, 0.03);
    this.subOsc?.frequency.setTargetAtTime(freq * 0.5, now, 0.035);
    this.engineFilter?.frequency.setTargetAtTime(
      240 + normRpm * (1150 + s.exhaustGrit * 700) + params.throttle * 380,
      now,
      0.045
    );

    this.turboOsc?.frequency.setTargetAtTime(880 + normRpm * 1700, now, 0.045);
    this.turboGain?.gain.setTargetAtTime(
      s.turboWhine * (0.015 + normRpm * 0.065) * (params.throttle > 0.2 ? 1 : 0.2),
      now,
      0.055
    );

    const speedRatio = Math.min(1, params.speedKmh / 506);
    this.windGain?.gain.setTargetAtTime(speedRatio * speedRatio * 0.38, now, 0.08);

    const tireTarget =
      params.isDrifting || (params.handbrake && params.speedKmh > 25)
        ? Math.min(0.32, 0.1 + speedRatio * 0.22)
        : params.surface === 'desert-sand' && params.speedKmh > 80
          ? 0.07
          : (params.surface === 'puddle' || params.surface === 'water') && params.speedKmh > 35
            ? 0.15
            : 0;
    this.tireGain?.gain.setTargetAtTime(tireTarget, now, 0.05);

    this.rainGain?.gain.setTargetAtTime(params.hasRain ? 0.16 : 0, now, 0.18);
  }

  public playShiftPop(): void {
    if (!this.inGameplay || !this.ctx || !this.fxGain || !this.noiseBuffer || this.settings.muted) return;
    if (this.ctx.state !== 'running') return;
    const ms = performance.now();
    if (ms - this.lastShiftMs < 140) return;
    this.lastShiftMs = ms;

    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(520, now);
    const g = this.ctx.createGain();
    const pop = this.activeCar?.sound.shiftPop ?? 0.7;
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.24 * pop, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);

    src.connect(filter).connect(g).connect(this.fxGain);
    src.onended = () => {
      src.disconnect();
      filter.disconnect();
      g.disconnect();
    };
    src.start(now, Math.random() * 1.2, 0.11);
  }

  public playCollision(severity: number): void {
    if (!this.inGameplay || !this.ctx || !this.fxGain || !this.noiseBuffer || this.settings.muted) return;
    if (this.ctx.state !== 'running') return;
    const ms = performance.now();
    if (ms - this.lastCollisionMs < 160) return;
    this.lastCollisionMs = ms;

    const now = this.ctx.currentTime;
    const vol = Math.min(0.85, 0.2 + severity * 0.65);

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(780, now);
    filter.frequency.exponentialRampToValueAtTime(140, now + 0.26);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(vol * 0.52, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);

    src.connect(filter).connect(g).connect(this.fxGain);
    src.onended = () => {
      src.disconnect();
      filter.disconnect();
      g.disconnect();
    };
    src.start(now, Math.random() * 1.0, 0.3);

    const osc = this.ctx.createOscillator();
    const og = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(118, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.2);
    og.gain.setValueAtTime(0.001, now);
    og.gain.linearRampToValueAtTime(vol * 0.58, now + 0.008);
    og.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);

    osc.connect(og).connect(this.fxGain);
    osc.onended = () => {
      osc.disconnect();
      og.disconnect();
    };
    osc.start(now);
    osc.stop(now + 0.24);
  }

  public playGlassBreak(): void {
    if (!this.inGameplay || !this.ctx || !this.fxGain || !this.noiseBuffer || this.settings.muted) return;
    if (this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    for (let i = 0; i < 3; i++) {
      const start = now + i * 0.036;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const f = this.ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = 2600 + i * 700;
      f.Q.value = 1.6;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, start);
      g.gain.linearRampToValueAtTime(0.22 - i * 0.04, start + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, start + 0.14);
      src.connect(f).connect(g).connect(this.fxGain);
      src.onended = () => {
        src.disconnect();
        f.disconnect();
        g.disconnect();
      };
      src.start(start, Math.random() * 1.2, 0.16);
    }
  }

  public playCountdownBeep(isGo: boolean): void {
    if (!this.inGameplay || !this.ctx || !this.fxGain || this.settings.muted) return;
    if (this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = isGo ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(isGo ? 880 : 440, now);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.24, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, now + (isGo ? 0.32 : 0.15));
    osc.connect(g).connect(this.fxGain);
    osc.onended = () => {
      osc.disconnect();
      g.disconnect();
    };
    osc.start(now);
    osc.stop(now + (isGo ? 0.34 : 0.17));
  }

  /**
   * Silent by default in the lobby — only produces subtle click feedback during active gameplay!
   */
  public playUiClick(): void {
    if (!this.inGameplay || !this.ctx || !this.fxGain || this.settings.muted) return;
    if (this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(580, now);
    osc.frequency.exponentialRampToValueAtTime(360, now + 0.04);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.08, now + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);
    osc.connect(g).connect(this.fxGain);
    osc.onended = () => {
      osc.disconnect();
      g.disconnect();
    };
    osc.start(now);
    osc.stop(now + 0.05);
  }

  public dispose(): void {
    this.inGameplay = false;
    this.stopMusicLoop();
    try {
      this.oscA?.stop();
      this.oscB?.stop();
      this.subOsc?.stop();
      this.turboOsc?.stop();
      this.windSrc?.stop();
      this.tireSrc?.stop();
      this.rainSrc?.stop();
    } catch {
      // Already stopped
    }
    this.oscA = null;
    this.oscB = null;
    this.subOsc = null;
    this.turboOsc = null;
    this.windSrc = null;
    this.tireSrc = null;
    this.rainSrc = null;
    this.ctx?.close().catch(() => {});
    this.ctx = null;
    this.started = false;
  }
}
