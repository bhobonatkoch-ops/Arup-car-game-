# Extreme Horizon Racing

An offline-first 3D open-world supercar racing game engineered for smooth performance on Android landscape devices (including low-end phones such as the Realme C11) and desktop browsers, built with **React 19**, **TypeScript**, **Three.js**, **Express**, and **Tailwind CSS v4**.

## Features

- **6 Selectable Supercars** (unique handling, acceleration, braking, and procedural Web Audio engine/exhaust synthesis):
  1. **Lamborghini Countach LPI 800-4** — **Uploaded GLB model** (`public/models/lamborghini_countach.glb`), clearcoat PBR upgrade, glowing lights, shadows.
  2. **BMW M8 Competition GT** — Procedural PBR coupe (GLB not yet uploaded).
  3. **Toyota GR Supra Hyper** — Procedural PBR coupe (uploaded Supra GLB is not yet present in the repository).
  4. **Bugatti Chiron Pur Sport** — Integration pending real GLB upload.
  5. **Koenigsegg Agera** — **Uploaded GLB model** (`public/models/koenigsegg_agera.glb`), repaired missing material, working 4-wheel spin & front steering pivots, shadows.
  6. **Dodge Viper SR Demon** — Procedural PBR widebody muscle coupe (GLB not yet uploaded).
- **5 Open-World Maps** (barrier-free off-road driving with 4-wheel terrain contact slope alignment):
  1. **Zigzag Drag Racing Map** — 6.0 km
  2. **Desert Drift Map** — 3.0 km (dune basin, zero trees)
  3. **Green Monsoon Map** — 5.0 km (wet mud trail, puddles, rain, rainforest canopy)
  4. **Coastal Skyscraper City** — 4.0 km (ocean, beach, palms, skyscrapers, parks, intersections)
  5. **Open Nature Exploration** — 5.0 km (dirt trails, river crossing, meadows, forests, rocky hills)
- **Interactive Full-Screen 2D Map & Rotating Minimap** — Built from the actual 3D world layout (roads, ocean/beach, river, forests, city blocks, parks, puddles, Start/Finish landmarks, live player direction arrow) with drag-pan, zoom `+`/`−`, pinch-to-zoom, wheel zoom, Reset, and Close (`Tab`).
- **Engine Ignition / Start Button** — Dedicated `ENGINE ON / START ENGINE` control (`I` key) triggering headlight sweep, exhaust flame flare, RPM rev blip, and unique car ignition sound.
- **Physics & Transmission** — 506 km/h top speed cap, ~1.6 s 0–100 km/h target launch, 6 gears + Neutral + Reverse, customizable touch controls (size, position, transparency), and 360° auto-recentering chase camera.
- **Photorealistic Graphics Presets & FPS Cap** — `Super Smooth`, `Smooth`, `Balanced`, `High`, `Ultra`, `HD`, and `HDR` plus `30 FPS / 60 FPS` limiter. Cinematic PBR (normal/roughness/AO maps, HDRI sky PMREM reflections, branching 3D trees, backlit SSS foliage, wind-swaying 3D grass, volumetric god rays, color grading) activates strictly at **High** and above.
- **Strict Silent Lobby & Glitch-Free Audio** — Lobby stays completely silent until a race starts; gameplay audio uses a DynamicsCompressor limiter and loop-safe pink-filtered noise.
- **Offline, LAN Multiplayer & Optional Google Sign-In** — Offline-first with `localStorage`, real Express/WebSocket local Wi-Fi/hotspot rooms, and optional client-side Google Sign-In (playable without login).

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

See [`docs/ASSET_CREDITS.md`](docs/ASSET_CREDITS.md).

## License

MIT — see [`LICENSE`](LICENSE).
