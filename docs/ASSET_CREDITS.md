# Asset Credits

## Uploaded 3D Vehicle Models (`.glb`)

The following user-provided Sketchfab `.glb` vehicle models are preserved unchanged in the project root and copied to `public/models/` for Vite/Android bundling:

- **2021 Lamborghini Countach LPI 800-4** (`public/models/lamborghini_countach.glb`, original: `2021_lamborghini_countach_lpi_800-4.glb`)
- **2011 Koenigsegg Agera** (`public/models/koenigsegg_agera.glb`, original: `2011_koenigsegg_agera.glb`)

*Notice*: Vehicle brand names and uploaded models are used strictly according to the licensing terms provided by their respective authors/owners. Before publishing publicly, confirm the exact Sketchfab/manufacturer asset licenses.

## Pending / Not Yet Uploaded Models

- **Toyota Supra GLB**: Not yet present in the project directory (currently rendered with a procedural PBR coupe fallback in `src/game/carBuilder.ts`).
- **Bugatti Chiron GLB**: Upload pending; marked as pending in the garage UI without substituting a fake third-party model.
- **BMW M8 & Dodge Viper GLBs**: Not yet uploaded (currently rendered with procedural PBR coupe meshes).

## Procedural Runtime Assets

- **3D Environments (`src/game/trackBuilder.ts`)**: Procedural spline roads, terrain, river/ocean water, instanced branching trees, wind-swaying grass, rocks, skyscrapers, rain, and volumetric god rays.
- **PBR Surface Textures (`src/game/textures.ts`)**: Procedural Canvas2D albedo, tangent-space normal, roughness, AO, leaf cluster, and equirectangular HDRI sky panorama maps.
- **Sound & Music (`src/game/audio.ts`)**: Procedural Web Audio API engine synthesis with DynamicsCompressor limiting.
- **Icons**: `lucide-react` (ISC License).
- **Fonts**: `Chakra Petch`, `Plus Jakarta Sans`, `JetBrains Mono` via Google Fonts (SIL Open Font License).
