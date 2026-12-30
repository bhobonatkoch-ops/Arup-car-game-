import type { AudioSettings, CarSpec, SurfaceType } from './types';

/**
 * Zero-dependency Web Audio procedural engine & FX synthesizer.
 * Each supercar uses its own oscillator layout, harmonics, grit and turbo profile.
 */
export class RacingAudioEngine {
  private ctx: AudioContext | null = null;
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
  private turboGain: GainNode | null = null;

  private windGain: GainNode | null = null;
  private tireGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private musicInterval: number | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private started = false;
  private activeCar: CarSpec | null = null;
  private settings: AudioSettings = {
    master: 0.85,
    engine: 0.9,
    environment: 0.6,
    effects: 0.85,
    music: 0.35,
    muted: false,
  };

  public updateSettings(settings: AudioSettings): void {
    this.settings = settings;
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const muteMult = settings.muted ? 0 : 1;
    this.masterGain.gain.setTargetAtTime(settings.master * muteMult, now, 0.04);
    this.engineGain?.gain.setTargetAtTime(settings.engine * 0.28, now, 0.04);
    this.envGain?.gain.setTargetAtTime(settings.environment * 0.22, now, 0.04);
    this.fxGain?.gain.setTargetAtTime(settings.effects * 0.48, now, 0.04);
    this.musicGain?.gain.setTargetAtTime(settings.music * 0.14, now, 0.06);
  }

  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as Window & { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.setupGraph();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  private setupGraph(): void {
    if (!this.ctx) return;
    const ctx = this.ctx;

    this.masterGain = ctx.createGain();
    this.masterGain.connect(ctx.destination);

    this.engineGain = ctx.createGain();
    this.engineGain.connect(this.masterGain);

    this.envGain = ctx.createGain();
    this.envGain.connect(this.masterGain);

    this.fxGain = ctx.createGain();
    this.fxGain.connect(this.masterGain);

    this.musicGain = ctx.createGain();
    this.musicGain.connect(this.masterGain);

    // Pre-generate shared noise buffer for wind, tires, rain, crashes & splashes
    const sampleRate = ctx.sampleRate;
    const length = sampleRate * 2;
    this.noiseBuffer = ctx.createBuffer(1, length, sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    // Continuous engine chain
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 600;
    this.engineFilter.Q.value = 2.6;
    this.engineFilter.connect(this.engineGain);

    this.oscA = ctx.createOscillator();
    this.oscB = ctx.createOscillator();
    this.subOsc = ctx.createOscillator();
    this.subOsc.type = 'triangle';
    this.oscA.connect(this.engineFilter);
    this.oscB.connect(this.engineFilter);
    this.subOsc.connect(this.engineFilter);

    this.turboOsc = ctx.createOscillator();
    this.turboOsc.type = 'sine';
    this.turboGain = ctx.createGain();
    this.turboGain.gain.value = 0;
    this.turboOsc.connect(this.turboGain);
    this.turboGain.connect(this.engineGain);

    this.oscA.start();
    this.oscB.start();
    this.subOsc.start();
    this.turboOsc.start();

    // Continuous wind loop
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = this.noiseBuffer;
    windSrc.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 520;
    windFilter.Q.value = 0.7;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    windSrc.connect(windFilter);
    windFilter.connect(this.windGain);
    this.windGain.connect(this.envGain);
    windSrc.start();

    // Continuous tire squeal / drift loop
    const tireSrc = ctx.createBufferSource();
    tireSrc.buffer = this.noiseBuffer;
    tireSrc.loop = true;
    const tireFilter = ctx.createBiquadFilter();
    tireFilter.type = 'bandpass';
    tireFilter.frequency.value = 1450;
    tireFilter.Q.value = 3.2;
    this.tireGain = ctx.createGain();
    this.tireGain.gain.value = 0;
    tireSrc.connect(tireFilter);
    tireFilter.connect(this.tireGain);
    this.tireGain.connect(this.fxGain);
    tireSrc.start();

    // Continuous rain/monsoon loop
    const rainSrc = ctx.createBufferSource();
    rainSrc.buffer = this.noiseBuffer;
    rainSrc.loop = true;
    const rainFilter = ctx.createBiquadFilter();
    rainFilter.type = 'highpass';
    rainFilter.frequency.value = 1100;
    this.rainGain = ctx.createGain();
    this.rainGain.gain.value = 0;
    rainSrc.connect(rainFilter);
    rainFilter.connect(this.rainGain);
    this.rainGain.connect(this.envGain);
    rainSrc.start();

    this.updateSettings(this.settings);
    this.started = true;
    this.startMusicPulse();
  }

  private startMusicPulse(): void {
    if (this.musicInterval !== null || !this.ctx || !this.musicGain) return;
    let step = 0;
    const notes = [110, 110, 130.81, 146.83, 110, 164.81, 130.81, 98];
    this.musicInterval = window.setInterval(() => {
      if (!this.ctx || !this.musicGain || this.ctx.state !== 'running' || this.settings.muted || this.settings.music < 0.02) {
        return;
      }
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(notes[step % notes.length], now);
      g.gain.setValueAtTime(0.001, now);
      g.gain.exponentialRampToValueAtTime(0.18, now + 0.04);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
      osc.connect(g);
      g.connect(this.musicGain);
      osc.start(now);
      osc.stop(now + 0.36);
      step++;
    }, 380);
  }

  public setCarProfile(car: CarSpec): void {
    this.activeCar = car;
    if (!this.ctx || !this.oscA || !this.oscB) return;
    this.oscA.type = car.sound.waveA;
    this.oscB.type = car.sound.waveB;
  }

  public playIgnition(car: CarSpec): void {
    this.unlock();
    this.setCarProfile(car);
    if (!this.ctx || !this.engineGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = car.sound.waveA;
    osc.frequency.setValueAtTime(car.sound.baseFreq * 0.45, now);
    osc.frequency.exponentialRampToValueAtTime(car.sound.baseFreq * 2.1, now + 0.38);
    osc.frequency.exponentialRampToValueAtTime(car.sound.baseFreq * 0.95, now + 0.9);
    g.gain.setValueAtTime(0.01, now);
    g.gain.linearRampToValueAtTime(0.55, now + 0.18);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.95);
    osc.connect(g);
    g.connect(this.engineGain);
    osc.start(now);
    osc.stop(now + 0.98);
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

    if (!params.active) {
      this.oscA?.frequency.setTargetAtTime(this.activeCar.sound.baseFreq * 0.85, now, 0.08);
      this.engineGain?.gain.setTargetAtTime(0, now, 0.08);
      this.windGain?.gain.setTargetAtTime(0, now, 0.08);
      this.tireGain?.gain.setTargetAtTime(0, now, 0.08);
      this.rainGain?.gain.setTargetAtTime(0, now, 0.1);
      return;
    }

    const s = this.activeCar.sound;
    const normRpm = Math.max(
      0,
      Math.min(1.08, (params.rpm - params.idleRpm) / Math.max(1000, params.redlineRpm - params.idleRpm))
    );
    const freq = s.baseFreq + (s.maxFreq - s.baseFreq) * normRpm;
    const loadMult = 0.72 + params.throttle * 0.42 + (params.nitroActive ? 0.25 : 0);

    this.engineGain?.gain.setTargetAtTime(this.settings.engine * 0.28 * loadMult, now, 0.04);
    this.oscA?.frequency.setTargetAtTime(freq, now, 0.025);
    this.oscB?.frequency.setTargetAtTime(freq * s.harmonicRatio, now, 0.025);
    this.subOsc?.frequency.setTargetAtTime(freq * 0.5, now, 0.03);
    this.engineFilter?.frequency.setTargetAtTime(
      260 + normRpm * (1500 + s.exhaustGrit * 1200) + params.throttle * 550,
      now,
      0.04
    );

    this.turboOsc?.frequency.setTargetAtTime(950 + normRpm * 2400, now, 0.04);
    this.turboGain?.gain.setTargetAtTime(
      s.turboWhine * (0.04 + normRpm * 0.14) * (params.throttle > 0.2 ? 1 : 0.25),
      now,
      0.05
    );

    // Wind rush rises with speed up to 506 km/h
    const speedRatio = Math.min(1, params.speedKmh / 506);
    this.windGain?.gain.setTargetAtTime(speedRatio * speedRatio * 0.52, now, 0.06);

    // Tire squeal / desert dust hiss / mud splash friction
    const tireTarget =
      params.isDrifting || (params.handbrake && params.speedKmh > 25)
        ? Math.min(0.45, 0.15 + speedRatio * 0.35)
        : params.surface === 'desert-sand' && params.speedKmh > 80
          ? 0.09
          : params.surface === 'puddle' && params.speedKmh > 40
            ? 0.18
            : 0;
    this.tireGain?.gain.setTargetAtTime(tireTarget, now, 0.04);

    // Monsoon ambience
    this.rainGain?.gain.setTargetAtTime(params.hasRain ? 0.28 : 0, now, 0.18);
  }

  public playShiftPop(): void {
    if (!this.ctx || !this.fxGain || !this.noiseBuffer || this.settings.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(620, now);
    const g = this.ctx.createGain();
    const pop = this.activeCar?.sound.shiftPop ?? 0.8;
    g.gain.setValueAtTime(0.32 * pop, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.fxGain);
    src.start(now);
    src.stop(now + 0.1);
  }

  public playCollision(severity: number): void {
    if (!this.ctx || !this.fxGain || !this.noiseBuffer || this.settings.muted) return;
    const now = this.ctx.currentTime;
    const vol = Math.min(1, 0.25 + severity * 0.75);

    // Metallic crunch noise
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(950, now);
    filter.frequency.exponentialRampToValueAtTime(140, now + 0.28);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol * 0.75, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.fxGain);
    src.start(now);
    src.stop(now + 0.32);

    // Low body thud
    const osc = this.ctx.createOscillator();
    const og = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(125, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.22);
    og.gain.setValueAtTime(vol * 0.8, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(og);
    og.connect(this.fxGain);
    osc.start(now);
    osc.stop(now + 0.25);
  }

  public playGlassBreak(): void {
    if (!this.ctx || !this.fxGain || !this.noiseBuffer || this.settings.muted) return;
    const now = this.ctx.currentTime;
    for (let i = 0; i < 4; i++) {
      const start = now + i * 0.032;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const f = this.ctx.createBiquadFilter();
      f.type = 'highpass';
      f.frequency.value = 3200 + i * 900;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.28 - i * 0.05, start);
      g.gain.exponentialRampToValueAtTime(0.001, start + 0.14);
      src.connect(f);
      f.connect(g);
      g.connect(this.fxGain);
      src.start(start);
      src.stop(start + 0.16);
    }
  }

  public playCountdownBeep(isGo: boolean): void {
    this.unlock();
    if (!this.ctx || !this.fxGain || this.settings.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = isGo ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(isGo ? 880 : 440, now);
    g.gain.setValueAtTime(0.32, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (isGo ? 0.36 : 0.16));
    osc.connect(g);
    g.connect(this.fxGain);
    osc.start(now);
    osc.stop(now + (isGo ? 0.38 : 0.18));
  }

  public playUiClick(): void {
    this.unlock();
    if (!this.ctx || !this.fxGain || this.settings.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(620, now);
    osc.frequency.exponentialRampToValueAtTime(380, now + 0.045);
    g.gain.setValueAtTime(0.12, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(g);
    g.connect(this.fxGain);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  public dispose(): void {
    if (this.musicInterval !== null) {
      clearInterval(this.musicInterval);
      this.musicInterval = null;
    }
    this.ctx?.close().catch(() => {});
    this.ctx = null;
    this.started = false;
  }
}
