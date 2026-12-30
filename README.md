# Extreme Horizon Racing

An offline-first 3D supercar racing game engineered for smooth performance on mobile landscape devices (including low-end Android hardware such as the Realme C11) and desktop browsers, built with **React**, **TypeScript**, **Three.js**, and **Tailwind CSS**.

## Features

- **6 Unique Supercars** (all selectable from the 3D Garage): Lamborghini Revuelto SV, BMW M8 Competition GT, Toyota GR Supra Hyper, Bugatti Chiron Pur Sport, Koenigsegg Jesko Absolut, and Dodge Viper SR Demon — each with a custom sculpted 3D silhouette, working steering/wheels/suspension, headlights/brake/reverse lights, exhaust flames, predefined collision damage states, and unique procedural Web Audio engine/exhaust synthesis.
- **3 Large Playable Environments** (loaded one at a time and cleanly disposed on exit):
  1. **Zigzag Drag Racing Map (6.0 km)** — High-speed alpine tarmac with alternating turns, elevation shifts, pines, and start/finish arches.
  2. **Desert Drift Map (3.0 km)** — Extreme winding dune drift course with zero roadside trees, towering golden sand dunes, and dust plumes.
  3. **Green Monsoon Map (5.0 km)** — Lush rainforest mud/dirt trail with swaying canopy density, reflective puddles, mud splashes, and monsoon rain.
- **Advanced 360° Third-Person Chase Camera** — Attached to the car with full horizontal 360° orbit and vertical pitch via touch/mouse drag, smooth exponential damping, automatic recentering when driving resumes, speed-based FOV kick, drift lag, impact shake, and terrain collision pull-up.
- **Physics & Manual 6-Gear Transmission** — 506 km/h top speed limit, ~1.6 s 0–100 km/h target acceleration, Gears 1–6 + Neutral + Reverse, RPM curve, engine braking, handbrake drifting with live score/combo, and surface traction differences.
- **7 Real Graphics Presets** — `Super Smooth`, `Smooth`, `Balanced`, `High`, `Ultra`, `HD`, and `HDR` plus separate `30 FPS / 60 FPS` limiter, `Motion Blur` toggle, and automatic device recommendation.
- **Customizable Touch Controls** — Drag to reposition, resize, change transparency, save locally, and restore defaults for every button.
- **Offline-First & Local Multiplayer** — Complete offline single-player experience with `localStorage` persistence plus local room creation/joining synced via `BroadcastChannel` (ready for LAN WebRTC bridging on Android Wi-Fi/hotspot builds).

## Development

```bash
npm install
npm run dev
```

## Testing & Build

```bash
npx tsx --test src/game/physics.test.ts
npm run lint
npm run build
```

## Android Packaging

See [`docs/ANDROID_BUILD.md`](docs/ANDROID_BUILD.md) for packaging this web build into a landscape-locked offline Android APK using Capacitor.

## Asset Credits

See [`docs/ASSET_CREDITS.md`](docs/ASSET_CREDITS.md). All 3D geometry, PBR canvas textures, sky shaders, and Web Audio sound effects are 100% procedurally generated in TypeScript with zero third-party copyrighted media files.

## License

MIT — see [`LICENSE`](LICENSE).
