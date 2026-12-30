import * as THREE from 'three';
import { sampleTerrainHeight, type TrackData } from './maps';
import {
  createFinishBannerTexture,
  createRoadTexture,
  createTerrainTexture,
} from './textures';
import type { GraphicsPresetConfig } from './types';

export interface BuiltTrackScene {
  group: THREE.Group;
  skyMesh: THREE.Mesh;
  foliageMeshes: THREE.InstancedMesh[];
  rainPoints: THREE.Points | null;
  puddleMeshes: THREE.Mesh[];
  dispose: () => void;
}

function createSkyDome(topHex: string, horizonHex: string, hasSun: boolean): THREE.Mesh {
  const geo = new THREE.SphereGeometry(1400, 24, 14);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      topColor: { value: new THREE.Color(topHex) },
      horizonColor: { value: new THREE.Color(horizonHex) },
      sunDir: { value: new THREE.Vector3(0.45, 0.34, 0.82).normalize() },
      hasSun: { value: hasSun ? 1.0 : 0.0 },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 horizonColor;
      uniform vec3 sunDir;
      uniform float hasSun;
      varying vec3 vWorldPos;
      void main() {
        float h = clamp(vWorldPos.y * 1.15, 0.0, 1.0);
        vec3 col = mix(horizonColor, topColor, pow(h, 0.58));
        if (hasSun > 0.5) {
          float sunDot = max(dot(normalize(vWorldPos), sunDir), 0.0);
          col += vec3(1.0, 0.88, 0.62) * pow(sunDot, 220.0) * 1.3;
          col += vec3(1.0, 0.72, 0.38) * pow(sunDot, 14.0) * 0.25;
        }
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return mesh;
}

function createArchGantry(
  label: string,
  roadWidth: number,
  accentHex: string,
  texturesToDispose: THREE.Texture[]
): THREE.Group {
  const g = new THREE.Group();
  const postX = roadWidth * 0.5 + 2.4;
  const height = 8.4;

  const postMat = new THREE.MeshStandardMaterial({
    color: 0x1b2028,
    metalness: 0.75,
    roughness: 0.32,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(accentHex),
    metalness: 0.5,
    roughness: 0.3,
    emissive: new THREE.Color(accentHex),
    emissiveIntensity: 0.25,
  });

  for (const sx of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.65, height, 0.65), postMat);
    post.position.set(sx * postX, height * 0.5, 0);
    g.add(post);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.72, 1.1, 0.72), accentMat);
    stripe.position.set(sx * postX, 2.2, 0);
    g.add(stripe);
  }

  const bannerTex = createFinishBannerTexture(label);
  texturesToDispose.push(bannerTex);
  const bannerMat = new THREE.MeshStandardMaterial({
    map: bannerTex,
    roughness: 0.45,
    metalness: 0.15,
  });
  const banner = new THREE.Mesh(
    new THREE.BoxGeometry(postX * 2 + 0.8, 2.1, 0.45),
    bannerMat
  );
  banner.position.set(0, height - 0.85, 0);
  g.add(banner);

  return g;
}

function buildExtendedSamples(track: TrackData) {
  const { samples } = track;
  const first = samples[0];
  const last = samples[samples.length - 1];
  const prefix = [];
  for (let d = 80; d >= 10; d -= 10) {
    prefix.push({
      ...first,
      x: first.x - first.tx * d,
      z: first.z - first.tz * d,
      s: -d,
    });
  }
  const suffix = [];
  for (let d = 10; d <= 80; d += 10) {
    suffix.push({
      ...last,
      x: last.x + last.tx * d,
      z: last.z + last.tz * d,
      s: last.s + d,
    });
  }
  return [...prefix, ...samples, ...suffix];
}

function buildRoadRibbonGeometry(track: TrackData): THREE.BufferGeometry {
  const { spec } = track;
  const ext = buildExtendedSamples(track);
  const half = spec.roadWidth * 0.5 + 1.2;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < ext.length; i++) {
    const s = ext[i];
    const lx = s.x - s.nx * half;
    const lz = s.z - s.nz * half;
    const rx = s.x + s.nx * half;
    const rz = s.z + s.nz * half;

    positions.push(lx, s.y + 0.04, lz);
    positions.push(rx, s.y + 0.04, rz);

    const v = s.s / 24;
    uvs.push(0, v);
    uvs.push(1, v);

    if (i < ext.length - 1) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildTerrainSideGeometry(track: TrackData, side: -1 | 1): THREE.BufferGeometry {
  const { spec } = track;
  const ext = buildExtendedSamples(track);
  const innerOffset = spec.roadWidth * 0.5 + 0.7;
  const steps = 4;
  const distances = [innerOffset, innerOffset + 14, innerOffset + 48, innerOffset + 140];

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < ext.length; i++) {
    const s = ext[i];
    for (let j = 0; j < steps; j++) {
      const d = distances[j];
      const wx = s.x + s.nx * side * d;
      const wz = s.z + s.nz * side * d;
      const wy =
        j === 0
          ? s.y - 0.12
          : sampleTerrainHeight(track, s.y, d, wx, wz);
      positions.push(wx, wy, wz);
      uvs.push(d / 32, s.s / 32);
    }

    if (i < ext.length - 1) {
      const rowA = i * steps;
      const rowB = (i + 1) * steps;
      for (let j = 0; j < steps - 1; j++) {
        const a = rowA + j;
        const b = rowA + j + 1;
        const c = rowB + j;
        const d = rowB + j + 1;
        if (side > 0) {
          indices.push(a, c, b);
          indices.push(b, c, d);
        } else {
          indices.push(a, b, c);
          indices.push(b, d, c);
        }
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildCurbPosts(track: TrackData): THREE.InstancedMesh {
  const { samples, spec } = track;
  const step = 4; // every 40m
  const count = Math.floor(samples.length / step) * 2;
  const geo = new THREE.BoxGeometry(0.28, 0.92, 0.28);
  const mat = new THREE.MeshStandardMaterial({
    color: spec.id === 'desert-drift' ? 0xd6b07c : 0xe2e8f0,
    roughness: 0.55,
    metalness: 0.2,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  const dummy = new THREE.Object3D();
  const cWarn = new THREE.Color('#f59e0b');
  const cWhite = new THREE.Color('#e5e7eb');

  let idx = 0;
  for (let i = 0; i < samples.length; i += step) {
    const s = samples[i];
    const edge = spec.roadWidth * 0.5 + 2.8;
    for (const side of [-1, 1]) {
      if (idx >= count) break;
      const wx = s.x + s.nx * side * edge;
      const wz = s.z + s.nz * side * edge;
      dummy.position.set(wx, s.y + 0.44, wz);
      dummy.rotation.set(0, Math.atan2(s.tx, s.tz), 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(idx, dummy.matrix);
      mesh.setColorAt(idx, (i / step) % 2 === 0 ? cWarn : cWhite);
      idx++;
    }
  }
  mesh.count = idx;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.computeBoundingSphere();
  return mesh;
}

/**
 * Constructs the full 3D environment for a single selected map.
 * Unloaded & disposed cleanly before loading another map to keep memory low (Realme C11 optimization).
 */
export function buildTrackScene(
  track: TrackData,
  preset: GraphicsPresetConfig,
  anisotropy: number
): BuiltTrackScene {
  const group = new THREE.Group();
  const { spec, samples } = track;
  const texturesToDispose: THREE.Texture[] = [];
  const foliageMeshes: THREE.InstancedMesh[] = [];
  const puddleMeshes: THREE.Mesh[] = [];

  // 1. Sky dome matching atmosphere
  const skyMesh = createSkyDome(spec.skyTop, spec.skyHorizon, !spec.hasRain);
  group.add(skyMesh);

  // 2. Road ribbon with procedural PBR albedo, roughness, and bump maps (low envMapIntensity prevents washout)
  const roadTex = createRoadTexture(spec.id, anisotropy);
  texturesToDispose.push(roadTex.map, roadTex.roughnessMap, roadTex.bumpMap);
  const roadGeo = buildRoadRibbonGeometry(track);
  const roadMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: roadTex.map,
    roughnessMap: roadTex.roughnessMap,
    bumpMap: roadTex.bumpMap,
    bumpScale: spec.id === 'zigzag-drag' ? 0.1 : 0.16,
    roughness: spec.id === 'green-monsoon' ? 0.56 : 0.92,
    metalness: spec.id === 'green-monsoon' ? 0.16 : 0.02,
    envMapIntensity: spec.id === 'green-monsoon' ? 0.65 : 0.22,
  });
  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.receiveShadow = preset.shadows;
  group.add(roadMesh);

  // 3. Continuous flanking terrain skirts (valleys, sand dunes, or rainforest hills)
  const terrainTex = createTerrainTexture(spec.id, anisotropy);
  texturesToDispose.push(terrainTex);
  const terrainMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: terrainTex,
    roughness: spec.id === 'desert-drift' ? 0.97 : 0.94,
    metalness: 0.0,
    envMapIntensity: 0.18,
  });
  for (const side of [-1, 1] as const) {
    const tGeo = buildTerrainSideGeometry(track, side);
    const tMesh = new THREE.Mesh(tGeo, terrainMat);
    tMesh.receiveShadow = preset.shadows;
    group.add(tMesh);
  }

  // 4. Road edge delineator posts
  const curbPosts = buildCurbPosts(track);
  group.add(curbPosts);

  // 5. Start & Finish gantry arches
  const startArch = createArchGantry('START', spec.roadWidth, spec.accentColor, texturesToDispose);
  const s0 = samples[2];
  startArch.position.set(s0.x, s0.y, s0.z);
  startArch.rotation.y = Math.atan2(s0.tx, s0.tz);
  group.add(startArch);

  const finishArch = createArchGantry('FINISH', spec.roadWidth, '#ef4444', texturesToDispose);
  const sEnd = samples[samples.length - 3];
  finishArch.position.set(sEnd.x, sEnd.y, sEnd.z);
  finishArch.rotation.y = Math.atan2(sEnd.tx, sEnd.tz);
  group.add(finishArch);

  // 6. Map-specific props & vegetation (Desert Drift explicitly has ZERO trees!)
  const vegScale = preset.vegetationDensity;
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  if (spec.hasTrees) {
    const baseTreeCount = spec.id === 'green-monsoon' ? 920 : 680;
    const treeCount = Math.max(120, Math.floor(baseTreeCount * vegScale));

    // Composite instanced tree = tapered trunk + dual layered crown
    const trunkGeo = new THREE.CylinderGeometry(0.32, 0.52, 5.0, 6);
    trunkGeo.translate(0, 2.5, 0);
    const trunkMat = new THREE.MeshStandardMaterial({
      color: spec.id === 'green-monsoon' ? 0x3b2c1d : 0x4f3522,
      roughness: 0.94,
      envMapIntensity: 0.15,
    });

    const crownGeo =
      spec.id === 'green-monsoon'
        ? new THREE.DodecahedronGeometry(3.8, 0)
        : new THREE.ConeGeometry(3.4, 8.8, 7);
    crownGeo.translate(0, spec.id === 'green-monsoon' ? 6.2 : 6.4, 0);

    const upperCrownGeo =
      spec.id === 'green-monsoon'
        ? new THREE.DodecahedronGeometry(2.6, 0)
        : new THREE.ConeGeometry(2.3, 6.4, 7);
    upperCrownGeo.translate(0, spec.id === 'green-monsoon' ? 8.6 : 10.2, 0);

    const crownMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.88,
      metalness: 0.0,
      envMapIntensity: 0.15,
    });

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
    const crowns = new THREE.InstancedMesh(crownGeo, crownMat, treeCount);
    const upperCrowns = new THREE.InstancedMesh(upperCrownGeo, crownMat, treeCount);

    let placed = 0;
    let seed = spec.id === 'green-monsoon' ? 919 : 515;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    for (let i = 0; i < treeCount; i++) {
      const sampleIdx = Math.floor(rand() * samples.length);
      const s = samples[sampleIdx];
      const side = rand() < 0.5 ? -1 : 1;
      const dist = spec.roadWidth * 0.5 + 7.5 + rand() * 52;
      const wx = s.x + s.nx * side * dist;
      const wz = s.z + s.nz * side * dist;
      const wy = sampleTerrainHeight(track, s.y, dist, wx, wz);
      const sc = 0.82 + rand() * 0.82;

      dummy.position.set(wx, wy - 0.15, wz);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      dummy.scale.set(sc, sc * (0.9 + rand() * 0.4), sc);
      dummy.updateMatrix();
      trunks.setMatrixAt(placed, dummy.matrix);
      crowns.setMatrixAt(placed, dummy.matrix);
      upperCrowns.setMatrixAt(placed, dummy.matrix);

      if (spec.id === 'green-monsoon') {
        color.setHSL(0.32 + rand() * 0.06, 0.55 + rand() * 0.15, 0.19 + rand() * 0.13);
      } else {
        color.setHSL(0.29 + rand() * 0.07, 0.4 + rand() * 0.16, 0.2 + rand() * 0.14);
      }
      crowns.setColorAt(placed, color);
      upperCrowns.setColorAt(placed, color);
      placed++;
    }
    trunks.count = placed;
    crowns.count = placed;
    upperCrowns.count = placed;
    trunks.instanceMatrix.needsUpdate = true;
    crowns.instanceMatrix.needsUpdate = true;
    upperCrowns.instanceMatrix.needsUpdate = true;
    if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
    if (upperCrowns.instanceColor) upperCrowns.instanceColor.needsUpdate = true;
    trunks.computeBoundingSphere();
    crowns.computeBoundingSphere();
    upperCrowns.computeBoundingSphere();
    group.add(trunks);
    group.add(crowns);
    group.add(upperCrowns);
    foliageMeshes.push(crowns, upperCrowns);
  }

  // Natural boulders / desert sandstone outcrops (distant from driving path)
  const rockCount = Math.max(
    36,
    Math.floor((spec.id === 'desert-drift' ? 160 : 90) * vegScale)
  );
  const rockGeo = new THREE.DodecahedronGeometry(spec.id === 'desert-drift' ? 4.2 : 1.9, 0);
  const rockMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.94,
    metalness: 0.02,
  });
  const rocks = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
  let rSeed = 773;
  const rRand = () => {
    rSeed = (rSeed * 1664525 + 1013904223) >>> 0;
    return rSeed / 4294967296;
  };
  for (let i = 0; i < rockCount; i++) {
    const s = samples[Math.floor(rRand() * samples.length)];
    const side = rRand() < 0.5 ? -1 : 1;
    const dist =
      spec.roadWidth * 0.5 +
      (spec.id === 'desert-drift' ? 22 + rRand() * 64 : 11 + rRand() * 44);
    const wx = s.x + s.nx * side * dist;
    const wz = s.z + s.nz * side * dist;
    const wy = sampleTerrainHeight(track, s.y, dist, wx, wz);
    dummy.position.set(wx, wy + 0.5, wz);
    dummy.rotation.set(rRand() * 1.2, rRand() * Math.PI * 2, rRand() * 0.8);
    const sx = 0.8 + rRand() * 1.9;
    const sy = 0.7 + rRand() * (spec.id === 'desert-drift' ? 2.4 : 1.2);
    dummy.scale.set(sx, sy, 0.8 + rRand() * 1.6);
    dummy.updateMatrix();
    rocks.setMatrixAt(i, dummy.matrix);
    if (spec.id === 'desert-drift') {
      color.setHSL(0.08 + rRand() * 0.03, 0.42, 0.45 + rRand() * 0.16);
    } else {
      color.setHSL(0.0, 0.04, 0.34 + rRand() * 0.18);
    }
    rocks.setColorAt(i, color);
  }
  rocks.instanceMatrix.needsUpdate = true;
  if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true;
  rocks.computeBoundingSphere();
  group.add(rocks);

  // 7. Reflective mud puddles for Green Monsoon map
  if (spec.hasPuddles) {
    const puddleGeo = new THREE.CircleGeometry(3.2, 16);
    puddleGeo.rotateX(-Math.PI / 2);
    const puddleMat = new THREE.MeshStandardMaterial({
      color: 0x1d2b2b,
      roughness: 0.06,
      metalness: 0.85,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      if (!s.hasPuddle) continue;
      const offset = ((i % 3) - 1) * 3.1;
      const m = new THREE.Mesh(puddleGeo, puddleMat);
      m.position.set(s.x + s.nx * offset, s.y + 0.075, s.z + s.nz * offset);
      m.scale.set(1.2, 1, 1.85);
      group.add(m);
      puddleMeshes.push(m);
    }
  }

  // 8. Animated monsoon rain particle box around the car
  let rainPoints: THREE.Points | null = null;
  if (spec.hasRain) {
    const rainCount = Math.floor(650 * preset.rainDensity);
    const arr = new Float32Array(rainCount * 3);
    for (let i = 0; i < rainCount; i++) {
      arr[i * 3] = (Math.random() - 0.5) * 90;
      arr[i * 3 + 1] = Math.random() * 42;
      arr[i * 3 + 2] = (Math.random() - 0.5) * 90;
    }
    const rGeo = new THREE.BufferGeometry();
    rGeo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    const rMat = new THREE.PointsMaterial({
      color: 0xc8e4e0,
      size: 0.28,
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
    });
    rainPoints = new THREE.Points(rGeo, rMat);
    rainPoints.frustumCulled = false;
    group.add(rainPoints);
  }

  return {
    group,
    skyMesh,
    foliageMeshes,
    rainPoints,
    puddleMeshes,
    dispose: () => {
      texturesToDispose.forEach((t) => t.dispose());
      group.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh || (obj as THREE.Points).isPoints) {
          const m = obj as THREE.Mesh;
          m.geometry?.dispose();
          if (Array.isArray(m.material)) {
            m.material.forEach((mat) => mat.dispose());
          } else if (m.material) {
            m.material.dispose();
          }
        }
      });
    },
  };
}
