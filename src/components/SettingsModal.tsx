import { ArrowLeft, LogOut, RotateCcw, Sliders, Sparkles } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  getGoogleClientIdStatus,
  isGoogleAuthConfigured,
  signInWithGoogle,
  signOutFromGoogle,
} from '../game/googleAuth';
import {
  createDefaultControls,
  detectHardwareCapabilities,
  GRAPHICS_PRESETS,
  recommendGraphicsPreset,
} from '../game/settings';
import type {
  GameSettings,
  GraphicsPresetId,
  HdrReflectionSettings,
  PlayerProfile,
  ReflectionQuality,
} from '../game/types';

type SettingsTab =
  | 'graphics'
  | 'controls'
  | 'audio'
  | 'camera'
  | 'gameplay'
  | 'account';

interface SettingsModalProps {
  settings: GameSettings;
  profile: PlayerProfile;
  onUpdateSettings: (next: GameSettings) => void;
  onUpdateProfile: (next: PlayerProfile) => void;
  onOpenControlEditor: () => void;
  onClose: () => void;
}

const AVATAR_COLORS = ['#f59e0b', '#ef4444', '#3b82f6', '#10b981', '#e2e8f0', '#f97316'];

function SliderField({
  label,
  valueLabel,
  min,
  max,
  step,
  value,
  onChange,
}: {
  label: string;
  valueLabel: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (val: number) => void;
}) {
  return (
    <label className="block space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <span className="text-slate-200">{label}</span>
        <span className="font-mono-num text-amber-400">{valueLabel}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="ehr-slider"
      />
    </label>
  );
}

export function SettingsModal({
  settings,
  profile,
  onUpdateSettings,
  onUpdateProfile,
  onOpenControlEditor,
  onClose,
}: SettingsModalProps) {
  const [tab, setTab] = useState<SettingsTab>('graphics');
  const [googleMessage, setGoogleMessage] = useState<string | null>(null);
  const [googleError, setGoogleError] = useState<string | null>(null);
  const [googleBusy, setGoogleBusy] = useState(false);

  const hwCaps = useMemo(() => detectHardwareCapabilities(), []);
  const googleConfigured = isGoogleAuthConfigured();
  const googleStatus = getGoogleClientIdStatus();

  const updateHdr = (patch: Partial<HdrReflectionSettings>) => {
    onUpdateSettings({
      ...settings,
      hdrReflections: { ...settings.hdrReflections, ...patch },
    });
  };

  const handleGoogleSignIn = async () => {
    setGoogleError(null);
    setGoogleMessage(null);
    setGoogleBusy(true);
    try {
      const user = await signInWithGoogle();
      onUpdateProfile({
        ...profile,
        name: user.name || profile.name,
        googleConnected: true,
        googleEmail: user.email,
        googlePicture: user.picture ?? null,
      });
      setGoogleMessage(`Signed in as ${user.email}`);
    } catch (err) {
      setGoogleError(err instanceof Error ? err.message : 'Google Sign-In failed.');
    } finally {
      setGoogleBusy(false);
    }
  };

  const handleGoogleSignOut = () => {
    signOutFromGoogle();
    onUpdateProfile({
      ...profile,
      googleConnected: false,
      googleEmail: null,
      googlePicture: null,
    });
    setGoogleError(null);
    setGoogleMessage('Signed out. Local offline progress remains saved.');
  };

  const tabs: Array<{ id: SettingsTab; label: string }> = [
    { id: 'graphics', label: 'Graphics' },
    { id: 'controls', label: 'Controls' },
    { id: 'audio', label: 'Audio' },
    { id: 'camera', label: 'Camera' },
    { id: 'gameplay', label: 'Gameplay' },
    { id: 'account', label: 'Account' },
  ];

  const handleAutoRecommend = () => {
    const rec: GraphicsPresetId = recommendGraphicsPreset();
    onUpdateSettings({
      ...settings,
      graphicsPreset: rec,
      fpsLimit: rec === 'super-smooth' ? 30 : 60,
      motionBlur: false,
    });
  };

  return (
    <div className="fixed inset-0 z-30 flex flex-col bg-[#0b0d10]/96 p-4 sm:p-6 overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between gap-4 border-b border-white/10 pb-3">
        <button
          type="button"
          onClick={onClose}
          className="flex min-h-[40px] items-center gap-2 rounded-lg border border-white/15 bg-[#121721] px-4 text-sm font-semibold text-white hover:border-amber-400/70"
        >
          <ArrowLeft className="h-4 w-4" />
          Back
        </button>

        <h2 className="font-display text-xl font-bold text-white">Settings</h2>

        <span className="text-xs text-slate-400 whitespace-nowrap">
          Saved locally
        </span>
      </div>

      {/* Category tabs */}
      <div className="ehr-scrollbar mt-3 flex gap-1.5 overflow-x-auto pb-1">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`min-h-[40px] rounded-lg px-4 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
              tab === t.id
                ? 'bg-amber-500 text-[#0b0d10]'
                : 'bg-[#121721] text-slate-300 hover:bg-[#1a2230] hover:text-white'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Body */}
      <div className="ehr-scrollbar mt-4 flex-1 overflow-y-auto pr-1">
        {tab === 'graphics' && (
          <div className="mx-auto max-w-3xl space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-bold text-white">
                  Graphics Quality Presets
                </h3>
                <p className="text-xs text-slate-400">
                  Real rendering changes for resolution, shadows, draw distance, foliage, reflections & particles.
                </p>
              </div>
              <button
                type="button"
                onClick={handleAutoRecommend}
                className="min-h-[38px] rounded-lg border border-amber-400/50 bg-amber-500/12 px-3.5 text-xs font-semibold text-amber-300 hover:bg-amber-500/20"
              >
                Auto Recommend
              </button>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {GRAPHICS_PRESETS.map((preset) => {
                const active = settings.graphicsPreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({ ...settings, graphicsPreset: preset.id })
                    }
                    className={`rounded-lg border p-3 text-left transition-colors ${
                      active
                        ? 'border-amber-400 bg-amber-500/15'
                        : 'border-white/10 bg-[#121721] hover:border-white/25'
                    }`}
                  >
                    <div className="font-display text-sm font-bold text-white">
                      {preset.label}
                    </div>
                    <p className="mt-0.5 text-[11px] leading-snug text-slate-400">
                      {preset.description}
                    </p>
                    <p className="mt-1.5 font-mono-num text-[11px] text-slate-300">
                      Scale {Math.round(preset.pixelRatioScale * 100)}% · {preset.shadows ? `${preset.shadowMapSize}px Shadow` : 'No Shadows'} · {preset.drawDistance}m
                    </p>
                  </button>
                );
              })}
            </div>

            {/* Separate FPS selector directly below presets */}
            <div className="grid gap-4 rounded-xl border border-white/10 bg-[#121721] p-4 sm:grid-cols-2">
              <div>
                <h4 className="font-display text-sm font-bold text-white">
                  Frame Rate Limit
                </h4>
                <p className="mt-0.5 text-xs text-slate-400">
                  Use 30 FPS on low-end devices for steady thermal performance.
                </p>
                <div className="mt-3 flex gap-2">
                  {([30, 60] as const).map((fps) => (
                    <button
                      key={fps}
                      type="button"
                      onClick={() => onUpdateSettings({ ...settings, fpsLimit: fps })}
                      className={`min-h-[40px] flex-1 rounded-lg border font-mono-num text-sm font-bold transition-colors ${
                        settings.fpsLimit === fps
                          ? 'border-amber-400 bg-amber-500 text-[#0b0d10]'
                          : 'border-white/12 bg-[#0d1117] text-slate-200 hover:border-white/30'
                      }`}
                    >
                      {fps} FPS
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-col justify-between">
                <div>
                  <h4 className="font-display text-sm font-bold text-white">
                    Motion Blur
                  </h4>
                  <p className="mt-0.5 text-xs text-slate-400">
                    Adds subtle peripheral speed streaks above 220 km/h.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSettings({
                      ...settings,
                      motionBlur: !settings.motionBlur,
                    })
                  }
                  className={`mt-3 min-h-[40px] rounded-lg border text-sm font-semibold transition-colors ${
                    settings.motionBlur
                      ? 'border-amber-400 bg-amber-500/20 text-amber-300'
                      : 'border-white/12 bg-[#0d1117] text-slate-300'
                  }`}
                >
                  Motion Blur: {settings.motionBlur ? 'On' : 'Off'}
                </button>
              </div>
            </div>

            {/* Dedicated HDR & Reflections section */}
            <div className="rounded-xl border border-white/10 bg-[#121721] p-4 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-white/8 pb-3">
                <div>
                  <h4 className="flex items-center gap-2 font-display text-sm font-bold text-white">
                    <Sparkles className="h-4 w-4 text-amber-400" />
                    HDR & Reflections
                  </h4>
                  <p className="mt-0.5 text-xs text-slate-400">
                    {hwCaps.summary}
                  </p>
                </div>
                <span className="text-[11px] font-medium text-amber-300">
                  {settings.hdrReflections.hdrEnabled ? 'HDR Active' : 'Standard Range'}
                </span>
              </div>

              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {(
                  [
                    {
                      key: 'hdrEnabled',
                      label: 'HDR Tone Mapping',
                      desc: hwCaps.supportsHdr
                        ? 'Expanded dynamic highlights & contrast'
                        : 'Defaults off on low-end GPUs',
                    },
                    {
                      key: 'screenSpaceReflections',
                      label: 'Screen-Space Reflections',
                      desc: hwCaps.supportsSsr
                        ? 'Hardware-assisted road & glass shimmer'
                        : 'Auto-fallback on low-end hardware',
                    },
                    {
                      key: 'envReflections',
                      label: 'Environment Reflections',
                      desc: 'Studio & sky reflections on PBR surfaces',
                    },
                    {
                      key: 'carBodyReflections',
                      label: 'Car Body Clearcoat',
                      desc: 'Glossy metallic paint reflections',
                    },
                    {
                      key: 'glassReflections',
                      label: 'Glass & Skyscraper Sheen',
                      desc: 'Windshield & city tower glass highlights',
                    },
                    {
                      key: 'waterReflections',
                      label: 'Ocean & River Reflections',
                      desc: 'Animated reflective water surfaces',
                    },
                  ] as Array<{
                    key: Exclude<keyof HdrReflectionSettings, 'reflectionQuality'>;
                    label: string;
                    desc: string;
                  }>
                ).map((item) => {
                  const enabled = settings.hdrReflections[item.key];
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => updateHdr({ [item.key]: !enabled })}
                      className={`rounded-lg border p-3 text-left transition-colors ${
                        enabled
                          ? 'border-amber-400/75 bg-amber-500/14'
                          : 'border-white/10 bg-[#0d1117] hover:border-white/25'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-white">{item.label}</span>
                        <span
                          className={`font-mono-num text-[11px] font-bold ${
                            enabled ? 'text-amber-400' : 'text-slate-500'
                          }`}
                        >
                          {enabled ? 'ON' : 'OFF'}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] leading-snug text-slate-400">
                        {item.desc}
                      </p>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <span className="text-xs font-semibold text-slate-200">
                  Reflection Quality
                </span>
                <div className="flex gap-1.5">
                  {(['low', 'medium', 'high', 'ultra'] as ReflectionQuality[]).map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => updateHdr({ reflectionQuality: q })}
                      className={`min-h-[34px] rounded-md px-3 text-xs font-semibold capitalize transition-colors ${
                        settings.hdrReflections.reflectionQuality === q
                          ? 'bg-amber-500 text-[#0b0d10]'
                          : 'border border-white/12 bg-[#0d1117] text-slate-300 hover:border-white/30'
                      }`}
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {tab === 'controls' && (
          <div className="mx-auto max-w-2xl space-y-5">
            <div className="rounded-xl border border-white/10 bg-[#121721] p-4 space-y-3">
              <h3 className="font-display text-base font-bold text-white">
                Custom Touch Control Layout
              </h3>
              <p className="text-xs text-slate-300">
                Reposition, resize, and adjust opacity for Left, Right, Gas, Brake, Reverse, Handbrake, Gear Up, Gear Down, and Nitro buttons.
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={onOpenControlEditor}
                  className="flex min-h-[42px] items-center gap-2 rounded-lg bg-amber-500 px-4 text-sm font-bold text-[#0b0d10] hover:bg-amber-400"
                >
                  <Sliders className="h-4 w-4" />
                  Customize Touch Buttons
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSettings({
                      ...settings,
                      controls: createDefaultControls(),
                    })
                  }
                  className="flex min-h-[42px] items-center gap-2 rounded-lg border border-white/15 bg-[#0d1117] px-4 text-sm font-semibold text-slate-200 hover:border-white/35"
                >
                  <RotateCcw className="h-4 w-4" />
                  Restore Default Layout
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#121721] p-4">
              <h4 className="font-display text-sm font-bold text-white">
                Keyboard Controls (Desktop)
              </h4>
              <p className="mt-2 text-xs leading-relaxed text-slate-300">
                W / Up: Accelerate · S / Down: Brake & Reverse · A / D or Left / Right: Steer · Space: Handbrake Drift · E / Q: Gear Up / Down · N: Nitro · C: Switch Camera · P / Esc: Pause · R: Restart
              </p>
            </div>
          </div>
        )}

        {tab === 'audio' && (
          <div className="mx-auto max-w-xl space-y-4 rounded-xl border border-white/10 bg-[#121721] p-5">
            <SliderField
              label="Master Volume"
              valueLabel={`${Math.round(settings.audio.master * 100)}%`}
              min={0}
              max={1}
              step={0.05}
              value={settings.audio.master}
              onChange={(v) =>
                onUpdateSettings({
                  ...settings,
                  audio: { ...settings.audio, master: v },
                })
              }
            />
            <SliderField
              label="Engine & Exhaust Volume"
              valueLabel={`${Math.round(settings.audio.engine * 100)}%`}
              min={0}
              max={1}
              step={0.05}
              value={settings.audio.engine}
              onChange={(v) =>
                onUpdateSettings({
                  ...settings,
                  audio: { ...settings.audio, engine: v },
                })
              }
            />
            <SliderField
              label="Environment & Wind Volume"
              valueLabel={`${Math.round(settings.audio.environment * 100)}%`}
              min={0}
              max={1}
              step={0.05}
              value={settings.audio.environment}
              onChange={(v) =>
                onUpdateSettings({
                  ...settings,
                  audio: { ...settings.audio, environment: v },
                })
              }
            />
            <SliderField
              label="Effects (Tires, Crash, Glass)"
              valueLabel={`${Math.round(settings.audio.effects * 100)}%`}
              min={0}
              max={1}
              step={0.05}
              value={settings.audio.effects}
              onChange={(v) =>
                onUpdateSettings({
                  ...settings,
                  audio: { ...settings.audio, effects: v },
                })
              }
            />
            <SliderField
              label="Music Pulse Volume"
              valueLabel={`${Math.round(settings.audio.music * 100)}%`}
              min={0}
              max={1}
              step={0.05}
              value={settings.audio.music}
              onChange={(v) =>
                onUpdateSettings({
                  ...settings,
                  audio: { ...settings.audio, music: v },
                })
              }
            />
          </div>
        )}

        {tab === 'camera' && (
          <div className="mx-auto max-w-xl space-y-4 rounded-xl border border-white/10 bg-[#121721] p-5">
            <SliderField
              label="Camera Sensitivity"
              valueLabel={`${settings.camera.sensitivity.toFixed(2)}×`}
              min={0.3}
              max={2.0}
              step={0.05}
              value={settings.camera.sensitivity}
              onChange={(v) =>
                onUpdateSettings({
                  ...settings,
                  camera: { ...settings.camera, sensitivity: v },
                })
              }
            />
            <SliderField
              label="Follow Speed"
              valueLabel={`${settings.camera.followSpeed.toFixed(2)}×`}
              min={0.4}
              max={2.0}
              step={0.05}
              value={settings.camera.followSpeed}
              onChange={(v) =>
                onUpdateSettings({
                  ...settings,
                  camera: { ...settings.camera, followSpeed: v },
                })
              }
            />
            <SliderField
              label="Camera Distance"
              valueLabel={`${settings.camera.distance.toFixed(1)} m`}
              min={5.5}
              max={11.0}
              step={0.1}
              value={settings.camera.distance}
              onChange={(v) =>
                onUpdateSettings({
                  ...settings,
                  camera: { ...settings.camera, distance: v },
                })
              }
            />
            <SliderField
              label="Camera Height"
              valueLabel={`${settings.camera.height.toFixed(1)} m`}
              min={1.8}
              max={4.5}
              step={0.1}
              value={settings.camera.height}
              onChange={(v) =>
                onUpdateSettings({
                  ...settings,
                  camera: { ...settings.camera, height: v },
                })
              }
            />
          </div>
        )}

        {tab === 'gameplay' && (
          <div className="mx-auto max-w-xl space-y-3 rounded-xl border border-white/10 bg-[#121721] p-5">
            <div className="flex items-center justify-between gap-4 border-b border-white/8 pb-3">
              <div>
                <div className="text-sm font-semibold text-white">Driving Assist</div>
                <div className="text-xs text-slate-400">Assisted adds gentle drift stabilization.</div>
              </div>
              <div className="flex gap-1.5">
                {(['assisted', 'manual'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        ...settings,
                        gameplay: { ...settings.gameplay, drivingMode: m },
                      })
                    }
                    className={`rounded-md px-3 py-1.5 text-xs font-semibold capitalize ${
                      settings.gameplay.drivingMode === m
                        ? 'bg-amber-500 text-[#0b0d10]'
                        : 'bg-[#0d1117] text-slate-300'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-4 border-b border-white/8 pb-3">
              <div>
                <div className="text-sm font-semibold text-white">Transmission</div>
                <div className="text-xs text-slate-400">Manual gives full 6-gear shift control.</div>
              </div>
              <div className="flex gap-1.5">
                {(['manual', 'assisted'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        ...settings,
                        gameplay: { ...settings.gameplay, transmission: m },
                      })
                    }
                    className={`rounded-md px-3 py-1.5 text-xs font-semibold capitalize ${
                      settings.gameplay.transmission === m
                        ? 'bg-amber-500 text-[#0b0d10]'
                        : 'bg-[#0d1117] text-slate-300'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-4 border-b border-white/8 pb-3">
              <div>
                <div className="text-sm font-semibold text-white">Auto-Center Camera</div>
                <div className="text-xs text-slate-400">Smoothly returns behind car when driving.</div>
              </div>
              <button
                type="button"
                onClick={() =>
                  onUpdateSettings({
                    ...settings,
                    gameplay: {
                      ...settings.gameplay,
                      autoCenterCamera: !settings.gameplay.autoCenterCamera,
                    },
                  })
                }
                className={`rounded-md px-3.5 py-1.5 text-xs font-semibold ${
                  settings.gameplay.autoCenterCamera
                    ? 'bg-amber-500 text-[#0b0d10]'
                    : 'bg-[#0d1117] text-slate-300'
                }`}
              >
                {settings.gameplay.autoCenterCamera ? 'On' : 'Off'}
              </button>
            </div>

            <div className="flex items-center justify-between gap-4 border-b border-white/8 pb-3">
              <div>
                <div className="text-sm font-semibold text-white">Vibration on Impact</div>
                <div className="text-xs text-slate-400">Haptic feedback on mobile devices.</div>
              </div>
              <button
                type="button"
                onClick={() =>
                  onUpdateSettings({
                    ...settings,
                    gameplay: {
                      ...settings.gameplay,
                      vibration: !settings.gameplay.vibration,
                    },
                  })
                }
                className={`rounded-md px-3.5 py-1.5 text-xs font-semibold ${
                  settings.gameplay.vibration
                    ? 'bg-amber-500 text-[#0b0d10]'
                    : 'bg-[#0d1117] text-slate-300'
                }`}
              >
                {settings.gameplay.vibration ? 'On' : 'Off'}
              </button>
            </div>

            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="text-sm font-semibold text-white">Show Minimap</div>
                <div className="text-xs text-slate-400">Displays spline road map during race.</div>
              </div>
              <button
                type="button"
                onClick={() =>
                  onUpdateSettings({
                    ...settings,
                    gameplay: {
                      ...settings.gameplay,
                      showMinimap: !settings.gameplay.showMinimap,
                    },
                  })
                }
                className={`rounded-md px-3.5 py-1.5 text-xs font-semibold ${
                  settings.gameplay.showMinimap
                    ? 'bg-amber-500 text-[#0b0d10]'
                    : 'bg-[#0d1117] text-slate-300'
                }`}
              >
                {settings.gameplay.showMinimap ? 'On' : 'Off'}
              </button>
            </div>
          </div>
        )}

        {tab === 'account' && (
          <div className="mx-auto max-w-xl space-y-4 rounded-xl border border-white/10 bg-[#121721] p-5">
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-slate-200">
                Driver Display Name
              </span>
              <input
                type="text"
                maxLength={22}
                value={profile.name}
                onChange={(e) =>
                  onUpdateProfile({ ...profile, name: e.target.value })
                }
                className="w-full rounded-lg border border-white/15 bg-[#0b0d10] px-3.5 py-2.5 text-sm text-white outline-none focus:border-amber-400"
              />
            </label>

            <div>
              <span className="block text-xs font-semibold text-slate-200 mb-2">
                Profile Accent Color
              </span>
              <div className="flex gap-2">
                {AVATAR_COLORS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    aria-label={`Select color ${hex}`}
                    onClick={() => onUpdateProfile({ ...profile, avatarColor: hex })}
                    className={`h-8 w-8 rounded-md border-2 ${
                      profile.avatarColor === hex ? 'border-white' : 'border-transparent'
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
            </div>

            <div className="border-t border-white/10 pt-4">
              <div className="text-sm font-semibold text-white">
                Local Offline Profile
              </div>
              <p className="mt-1 font-mono-num text-xs text-slate-300">
                {profile.racesCompleted} Races Completed · {profile.totalDistanceKm.toFixed(2)} km Driven · Best Drift {profile.bestDriftScore}
              </p>
            </div>

            <div className="border-t border-white/10 pt-4 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold text-white">
                    Google Account Login (Optional)
                  </div>
                  <p className="mt-0.5 text-xs text-slate-400">
                    Offline racing works permanently without signing in.
                  </p>
                </div>
                <span className="text-[11px] font-medium text-amber-300 whitespace-nowrap">
                  {profile.googleConnected
                    ? 'Connected'
                    : googleConfigured
                      ? 'Ready'
                      : 'Not Configured'}
                </span>
              </div>

              {profile.googleConnected ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-400/35 bg-emerald-500/10 p-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {profile.googlePicture ? (
                      <img
                        src={profile.googlePicture}
                        alt=""
                        className="h-9 w-9 rounded-full object-cover"
                      />
                    ) : (
                      <div className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-500/25 text-xs font-bold text-emerald-200">
                        {profile.name.slice(0, 1).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-white">
                        {profile.name}
                      </div>
                      <div className="truncate text-xs text-emerald-200">
                        {profile.googleEmail}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleGoogleSignOut}
                    className="flex min-h-[38px] items-center gap-1.5 rounded-lg border border-white/15 bg-[#0d1117] px-3.5 text-xs font-semibold text-slate-200 hover:border-red-400 hover:text-white"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Sign Out
                  </button>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <button
                    type="button"
                    disabled={googleBusy}
                    onClick={handleGoogleSignIn}
                    className="flex min-h-[42px] items-center justify-center gap-2.5 rounded-lg border border-white/20 bg-white px-4 text-sm font-semibold text-slate-900 hover:bg-slate-100 disabled:opacity-60"
                  >
                    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="#4285F4"
                        d="M23.49 12.27c0-.82-.07-1.64-.21-2.44H12v4.62h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.56-5.15 3.56-8.8Z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 24c3.24 0 5.96-1.07 7.95-2.91l-3.87-3c-1.07.72-2.45 1.15-4.08 1.15-3.13 0-5.79-2.12-6.74-4.96H1.26v3.1A12 12 0 0 0 12 24Z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.26 14.28a7.2 7.2 0 0 1 0-4.56v-3.1H1.26a12 12 0 0 0 0 10.76l4-3.1Z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 4.77c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.26 6.62l4 3.1C6.21 6.89 8.87 4.77 12 4.77Z"
                      />
                    </svg>
                    {googleBusy ? 'Connecting...' : 'Sign in with Google'}
                  </button>

                  {!googleConfigured && (
                    <div className="rounded-lg border border-amber-400/25 bg-[#0d1117] p-3 text-[11px] leading-relaxed text-slate-300">
                      <div className="font-semibold text-amber-300">{googleStatus}</div>
                      <p className="mt-1 text-slate-400">
                        To enable real Google login, create an OAuth 2.0 Web Client ID in Google Cloud Console, add this app origin to Authorized JavaScript origins, and set <code className="text-slate-200">VITE_GOOGLE_CLIENT_ID</code> in <code className="text-slate-200">.env</code> (see <code className="text-slate-200">docs/ANDROID_BUILD.md</code> for Android SHA-1 setup).
                      </p>
                    </div>
                  )}
                </div>
              )}

              {googleMessage && (
                <p className="text-xs text-emerald-300">{googleMessage}</p>
              )}
              {googleError && (
                <p className="text-xs text-red-300">{googleError}</p>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
