import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { sampleTerrainHeight, type TrackData } from './maps';
import {
  createBarkNormalMap,
  createBarkTexture,
  createFinishBannerTexture,
  createGrassClusterTexture,
  createHdrSkyEquirectTexture,
  createLeafClusterTexture,
  createRoadTexture,
  createRockNormalMap,
  createRockTexture,
  createSkyscraperTexture,
  createTerrainTexture,
  createWaterBumpTexture,
} from './textures';
import type { GraphicsPresetConfig, HdrReflectionSettings, WorldCollider } from './types';

export interface BuiltTrackScene {
  group: THREE.Group;
  skyMesh: THREE.Mesh;
  hdrSkyTexture: THREE.CanvasTexture | null;
  volumetricGroup: THREE.Group | null;
  foliageMeshes: THREE.InstancedMesh[];
  grassMeshes: THREE.InstancedMesh[];
  rainPoints: THREE.Points | null;
  puddleMeshes: THREE.Mesh[];
  waterMeshes: THREE.Mesh[];
  waterBumpTextures: THREE.CanvasTexture[];
  windUniforms: Array<{ value: number }>;
  colliders: WorldCollider[];
  dispose: () => void;
}

function createSkyDome(
  topHex: string,
  horizonHex: string,
  hasSun: boolean,
  hdrTex: THREE.CanvasTexture | null
): THREE.Mesh {
  const geo = new THREE.SphereGeometry(1200, hdrTex ? 40 : 24, hdrTex ? 24 : 14);
  if (hdrTex) {
    const mat = new THREE.MeshBasicMaterial({
      map: hdrTex,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    return mesh;
  }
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
        vec3 col = mix(horizonColor, topColor, pow(h, 0.56));
        if (hasSun > 0.5) {
          float sunDot = max(dot(normalize(vWorldPos), sunDir), 0.0);
          col += vec3(1.0, 0.9, 0.65) * pow(sunDot, 220.0) * 1.4;
          col += vec3(1.0, 0.76, 0.44) * pow(sunDot, 14.0) * 0.28;
        }
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return mesh;
}

/**
 * Volumetric sunbeam god-ray shafts breaking through canopies & clouds (High+ presets).
 */
function createVolumetricGodRays(sunColorHex: string, intensity: number): THREE.Group {
  const rays = new THREE.Group();
  const rayMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    fog: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
    uniforms: {
      uColor: { value: new THREE.Color(sunColorHex) },
      uIntensity: { value: intensity },
    },
    vertexShader: `
      varying vec2 vUv;
      varying float vEdge;
      void main() {
        vUv = uv;
        vec3 n = normalize(normalMatrix * normal);
        vec3 viewDir = normalize(-(modelViewMatrix * vec4(position, 1.0)).xyz);
        // Smooth silhouette falloff: ZERO opacity at cylinder edges, soft peak down the center!
        vEdge = pow(max(dot(n, viewDir), 0.0), 3.2);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uIntensity;
      varying vec2 vUv;
      varying float vEdge;
      void main() {
        float vert = smoothstep(0.0, 0.32, vUv.y) * smoothstep(1.0, 0.25, vUv.y);
        float alpha = vert * vEdge * uIntensity;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
  });

  const shafts = [
    { x: 14, z: 54, rTop: 2.0, rBot: 8.5, h: 46, rotZ: 0.42, rotX: 0.08 },
    { x: 24, z: 68, rTop: 2.4, rBot: 9.5, h: 52, rotZ: 0.38, rotX: 0.1 },
    { x: -18, z: 72, rTop: 2.2, rBot: 8.8, h: 48, rotZ: 0.45, rotX: 0.06 },
  ];
  for (const s of shafts) {
    const geo = new THREE.CylinderGeometry(s.rTop, s.rBot, s.h, 20, 1, true);
    const m = new THREE.Mesh(geo, rayMat);
    m.position.set(s.x, 19, s.z);
    m.rotation.set(s.rotX, 0.12, s.rotZ);
    m.frustumCulled = false;
    rays.add(m);
  }
  return rays;
}

/**
 * Multi-branch sculpted 3D trunk geometry (primary trunk + 4 forked limbs merged into 1 draw call!).
 */
function createBranchingTrunkGeometry(isBroadleaf: boolean): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const main = new THREE.CylinderGeometry(isBroadleaf ? 0.28 : 0.16, 0.56, isBroadleaf ? 5.8 : 9.4, 7);
  main.translate(0, isBroadleaf ? 2.9 : 4.7, 0);
  parts.push(main);

  if (isBroadleaf) {
    const limbSpecs = [
      { angY: 0.3, tilt: 0.58, len: 3.8, y: 4.1, r0: 0.22, r1: 0.09 },
      { angY: 1.9, tilt: 0.62, len: 3.5, y: 4.3, r0: 0.2, r1: 0.08 },
      { angY: 3.5, tilt: 0.55, len: 3.9, y: 3.9, r0: 0.23, r1: 0.09 },
      { angY: 5.0, tilt: 0.6, len: 3.3, y: 4.6, r0: 0.18, r1: 0.07 },
    ];
    for (const l of limbSpecs) {
      const b = new THREE.CylinderGeometry(l.r1, l.r0, l.len, 6);
      b.translate(0, l.len * 0.5, 0);
      b.rotateZ(l.tilt);
      b.rotateY(l.angY);
      b.translate(0, l.y, 0);
      parts.push(b);
    }
  }
  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return merged || main;
}

/**
 * Layered multi-angle 3D leaf-cluster bough canopy geometry (zero flat 2D billboard or lollipop ball!).
 */
function createLeafCanopyGeometry(isBroadleaf: boolean): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  if (isBroadleaf) {
    const clusters = [
      { x: 0, y: 7.4, z: 0, w: 6.2, h: 5.2, rx: -0.25, ry: 0.0 },
      { x: 0, y: 7.4, z: 0, w: 6.2, h: 5.2, rx: 0.25, ry: 1.05 },
      { x: 0, y: 7.4, z: 0, w: 6.2, h: 5.2, rx: -0.2, ry: 2.1 },
      { x: 2.1, y: 6.1, z: 1.2, w: 4.6, h: 3.8, rx: 0.52, ry: 0.6 },
      { x: -2.0, y: 6.0, z: -1.3, w: 4.6, h: 3.8, rx: 0.5, ry: 2.6 },
      { x: 0.4, y: 6.2, z: -2.1, w: 4.4, h: 3.6, rx: 0.48, ry: 1.5 },
      { x: 0, y: 9.2, z: 0, w: 4.8, h: 4.0, rx: 1.15, ry: 0.4 },
    ];
    for (const c of clusters) {
      const p = new THREE.PlaneGeometry(c.w, c.h);
      p.rotateX(c.rx);
      p.rotateY(c.ry);
      p.translate(c.x, c.y, c.z);
      parts.push(p);
    }
  } else {
    // Layered conifer/alpine pine tiered bough planes
    const tiers = [
      { y: 4.2, w: 5.8, h: 4.4 },
      { y: 6.5, w: 4.6, h: 4.0 },
      { y: 8.6, w: 3.2, h: 3.6 },
    ];
    for (const t of tiers) {
      for (let k = 0; k < 3; k++) {
        const p = new THREE.PlaneGeometry(t.w, t.h);
        p.rotateY((k * Math.PI) / 3);
        p.translate(0, t.y, 0);
        parts.push(p);
      }
    }
  }
  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return merged || new THREE.PlaneGeometry(4, 4);
}

function createArchGantry(
  label: string,
  roadWidth: number,
  accentHex: string,
  texturesToDispose: THREE.Texture[]
): THREE.Group {
  const g = new THREE.Group();
  const postX = roadWidth * 0.5 + 2.6;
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
    emissiveIntensity: 0.28,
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
  for (let d = 90; d >= 10; d -= 10) {
    prefix.push({
      ...first,
      x: first.x - first.tx * d,
      z: first.z - first.tz * d,
      s: -d,
      hasIntersection: false,
    });
  }
  const suffix = [];
  for (let d = 10; d <= 90; d += 10) {
    suffix.push({
      ...last,
      x: last.x + last.tx * d,
      z: last.z + last.tz * d,
      s: last.s + d,
      hasIntersection: false,
    });
  }
  return [...prefix, ...samples, ...suffix];
}

function buildRoadRibbonGeometry(track: TrackData): THREE.BufferGeometry {
  const { spec } = track;
  const ext = buildExtendedSamples(track);
  const half = spec.roadWidth * 0.5 + 1.0;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < ext.length; i++) {
    const s = ext[i];
    positions.push(s.x - s.nx * half, s.y + 0.04, s.z - s.nz * half);
    positions.push(s.x + s.nx * half, s.y + 0.04, s.z + s.nz * half);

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

function buildTerrainStripGeometry(
  track: TrackData,
  side: -1 | 1,
  distances: number[],
  uvScale = 32,
  yOffset = 0
): THREE.BufferGeometry {
  const ext = buildExtendedSamples(track);
  const steps = distances.length;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < ext.length; i++) {
    const s = ext[i];
    for (let j = 0; j < steps; j++) {
      const d = distances[j];
      const lateralSigned = side * d;
      const wx = s.x + s.nx * lateralSigned;
      const wz = s.z + s.nz * lateralSigned;
      const wy =
        j === 0 && d <= track.spec.roadWidth * 0.5 + 1.2
          ? s.y - 0.1 + yOffset
          : sampleTerrainHeight(track, s.y, lateralSigned, wx, wz) + yOffset;
      positions.push(wx, wy, wz);
      uvs.push(d / uvScale, s.s / uvScale);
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

/**
 * Builds a flat continuous water ribbon (ocean beside coastal-city OR river in open-nature).
 */
function buildWaterStripGeometry(
  track: TrackData,
  latStart: number,
  latEnd: number,
  yLevel: number | ((roadY: number) => number)
): THREE.BufferGeometry {
  const ext = buildExtendedSamples(track);
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < ext.length; i++) {
    const s = ext[i];
    const wy = typeof yLevel === 'function' ? yLevel(s.y) : yLevel;
    positions.push(s.x + s.nx * latStart, wy, s.z + s.nz * latStart);
    positions.push(s.x + s.nx * latEnd, wy, s.z + s.nz * latEnd);
    const v = s.s / 180;
    uvs.push(0, v);
    uvs.push(1, v);

    if (i < ext.length - 1) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      if (latEnd > latStart) {
        indices.push(a, c, b);
        indices.push(b, c, d);
      } else {
        indices.push(a, b, c);
        indices.push(b, d, c);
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

/**
 * Crossed-plane grass tuft geometry (2 intersecting vertical quads = lush volume from every angle with just 4 triangles!).
 */
function createCrossedGrassGeometry(): THREE.BufferGeometry {
  const positions = [
    // Plane 1 along X
    -0.55, 0, 0, 0.55, 0, 0, 0.55, 1.0, 0, -0.55, 1.0, 0,
    // Plane 2 along Z
    0, 0, -0.55, 0, 0, 0.55, 0, 1.0, 0.55, 0, 1.0, -0.55,
    // Plane 3 diagonal 45 deg for richer silhouette
    -0.4, 0, -0.4, 0.4, 0, 0.4, 0.4, 0.92, 0.4, -0.4, 0.92, -0.4,
  ];
  const uvs = [
    0, 0, 1, 0, 1, 1, 0, 1,
    0, 0, 1, 0, 1, 1, 0, 1,
    0, 0, 1, 0, 1, 1, 0, 1,
  ];
  const indices = [
    0, 1, 2, 0, 2, 3,
    4, 5, 6, 4, 6, 7,
    8, 9, 10, 8, 10, 11,
  ];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createPalmTreeCluster(
  track: TrackData,
  sideSamples: Array<{ x: number; y: number; z: number }>,
  shadows: boolean,
  colliders: WorldCollider[]
): THREE.Group {
  const palmGroup = new THREE.Group();
  const count = sideSamples.length;
  if (count === 0) return palmGroup;

  const trunkGeo = new THREE.CylinderGeometry(0.18, 0.34, 8.8, 6);
  trunkGeo.translate(0, 4.4, 0);
  const trunkMat = new THREE.MeshStandardMaterial({
    color: 0x7c6449,
    roughness: 0.92,
  });

  const frondGeo = new THREE.ConeGeometry(0.95, 4.6, 4);
  frondGeo.scale(1.0, 1.0, 0.22);
  frondGeo.translate(0, 2.3, 0);
  frondGeo.rotateX(Math.PI * 0.42);
  const frondMat = new THREE.MeshStandardMaterial({
    color: 0x3a7d34,
    roughness: 0.78,
    side: THREE.DoubleSide,
  });

  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, count);
  const frondsPerPalm = 6;
  const fronds = new THREE.InstancedMesh(frondGeo, frondMat, count * frondsPerPalm);
  trunks.castShadow = shadows;
  fronds.castShadow = shadows;

  const dummy = new THREE.Object3D();
  const frondDummy = new THREE.Object3D();
  const c = new THREE.Color();
  let fIdx = 0;

  for (let i = 0; i < count; i++) {
    const p = sideSamples[i];
    const leanX = (Math.sin(i * 1.9) * 0.09);
    const leanZ = (Math.cos(i * 2.3) * 0.07);
    const sc = 0.85 + (i % 5) * 0.08;

    dummy.position.set(p.x, p.y - 0.15, p.z);
    dummy.rotation.set(leanZ, i * 1.37, leanX);
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);

    const topX = p.x - Math.sin(leanX) * 8.6 * sc;
    const topZ = p.z + Math.sin(leanZ) * 8.6 * sc;
    const topY = p.y + 8.3 * sc;

    for (let f = 0; f < frondsPerPalm; f++) {
      frondDummy.position.set(topX, topY, topZ);
      frondDummy.rotation.set(0.18 + (f % 2) * 0.14, (f / frondsPerPalm) * Math.PI * 2 + i * 0.4, 0);
      frondDummy.scale.set(sc * 0.9, sc * (0.9 + (f % 2) * 0.15), sc);
      frondDummy.updateMatrix();
      fronds.setMatrixAt(fIdx, frondDummy.matrix);
      c.setHSL(0.28 + (f % 3) * 0.02, 0.56, 0.3 + (f % 2) * 0.08);
      fronds.setColorAt(fIdx, c);
      fIdx++;
    }

    colliders.push({ x: p.x, z: p.z, radius: 0.72, kind: 'tree' });
  }

  trunks.instanceMatrix.needsUpdate = true;
  fronds.instanceMatrix.needsUpdate = true;
  if (fronds.instanceColor) fronds.instanceColor.needsUpdate = true;
  trunks.computeBoundingSphere();
  fronds.computeBoundingSphere();
  palmGroup.add(trunks, fronds);
  void track;
  return palmGroup;
}

/**
 * Constructs the full 3D environment for a single selected map.
 * ZERO continuous road walls — players can freely drive off-road onto grass, dirt, sand, beach, & rivers!
 * Real collisions exist on solid environmental objects (trees, buildings, boulders, street lights).
 */
export function buildTrackScene(
  track: TrackData,
  preset: GraphicsPresetConfig,
  anisotropy: number,
  reflections?: Partial<HdrReflectionSettings>
): BuiltTrackScene {
  const group = new THREE.Group();
  const { spec, samples } = track;
  const texturesToDispose: THREE.Texture[] = [];
  const foliageMeshes: THREE.InstancedMesh[] = [];
  const grassMeshes: THREE.InstancedMesh[] = [];
  const puddleMeshes: THREE.Mesh[] = [];
  const waterMeshes: THREE.Mesh[] = [];
  const waterBumpTextures: THREE.CanvasTexture[] = [];
  const colliders: WorldCollider[] = [];

  const envBase = reflections?.envReflections === false ? 0.25 : 1.0;
  const useWaterRefl = reflections?.waterReflections !== false;
  const useGlassRefl = reflections?.glassReflections !== false;
  const windUniforms: Array<{ value: number }> = [];

  // 1. HDRI Equirectangular Sky Dome (High+) or lightweight gradient shader sky dome
  const hdrSkyTexture = preset.enableHdriSky ? createHdrSkyEquirectTexture(spec.id) : null;
  if (hdrSkyTexture) texturesToDispose.push(hdrSkyTexture);
  const skyMesh = createSkyDome(spec.skyTop, spec.skyHorizon, !spec.hasRain, hdrSkyTexture);
  group.add(skyMesh);

  // Subtle volumetric forest/sunbeam god rays (High+ presets only!)
  let volumetricGroup: THREE.Group | null = null;
  if (preset.enableVolumetricRays) {
    const rayIntensity = spec.id === 'open-nature' ? 0.16 : spec.id === 'green-monsoon' ? 0.12 : 0.09;
    volumetricGroup = createVolumetricGodRays(spec.sunColor, rayIntensity);
    group.add(volumetricGroup);
  }

  // 2. Road ribbon with full procedural PBR maps (normal, roughness, AO gated by preset!)
  const roadTex = createRoadTexture(spec.id, anisotropy, preset.textureSize);
  texturesToDispose.push(roadTex.map, roadTex.normalMap, roadTex.roughnessMap, roadTex.aoMap, roadTex.bumpMap);
  const roadGeo = buildRoadRibbonGeometry(track);
  roadGeo.setAttribute('uv2', roadGeo.attributes.uv);
  const roadNormalAmt = spec.id === 'coastal-city' || spec.id === 'zigzag-drag' ? 0.28 : 0.56;
  const roadMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: roadTex.map,
    normalMap: preset.enableNormalMaps ? roadTex.normalMap : null,
    normalScale: new THREE.Vector2(roadNormalAmt, roadNormalAmt),
    roughnessMap: preset.enableRoughnessMaps ? roadTex.roughnessMap : null,
    aoMap: preset.enableAo ? roadTex.aoMap : null,
    aoMapIntensity: 0.65,
    bumpMap: !preset.enableNormalMaps ? roadTex.bumpMap : null,
    bumpScale: spec.id === 'coastal-city' ? 0.04 : 0.1,
    roughness: spec.id === 'green-monsoon' ? 0.44 : 0.88,
    metalness: spec.id === 'green-monsoon' ? 0.18 : 0.04,
    envMapIntensity: (spec.id === 'green-monsoon' ? 0.92 : spec.id === 'coastal-city' ? 0.42 : 0.28) * envBase,
  });
  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.receiveShadow = preset.shadows;
  group.add(roadMesh);

  // 3. Terrain surfaces (with custom beach sand & city sidewalk paving on Coastal City!)
  const innerOffset = spec.roadWidth * 0.5 + 0.65;
  if (spec.id === 'coastal-city') {
    const cityTex = createTerrainTexture('coastal-city', anisotropy, 'city-block', preset.textureSize);
    const beachTex = createTerrainTexture('coastal-city', anisotropy, 'beach', preset.textureSize);
    texturesToDispose.push(
      cityTex.map, cityTex.normalMap, cityTex.roughnessMap, cityTex.aoMap, cityTex.bumpMap,
      beachTex.map, beachTex.normalMap, beachTex.roughnessMap, beachTex.aoMap, beachTex.bumpMap
    );

    // City side (-X): paved urban blocks + parks extending out
    const citySideGeo = buildTerrainStripGeometry(
      track,
      -1,
      [innerOffset, innerOffset + 12, innerOffset + 48, innerOffset + 115, innerOffset + 210],
      28
    );
    const citySideMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: cityTex.map,
      bumpMap: cityTex.bumpMap,
      bumpScale: 0.08,
      roughness: 0.88,
      envMapIntensity: 0.28 * envBase,
    });
    const citySide = new THREE.Mesh(citySideGeo, citySideMat);
    citySide.receiveShadow = preset.shadows;
    group.add(citySide);

    // Coastal promenade sidewalk strip on +X side
    const promGeo = buildTerrainStripGeometry(track, 1, [innerOffset, innerOffset + 11], 22);
    const promMesh = new THREE.Mesh(promGeo, citySideMat);
    promMesh.receiveShadow = preset.shadows;
    group.add(promMesh);

    // Golden beach sloping into the ocean on +X side
    const beachGeo = buildTerrainStripGeometry(
      track,
      1,
      [innerOffset + 11, innerOffset + 32, innerOffset + 58, innerOffset + 96],
      24
    );
    const beachMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: beachTex.map,
      bumpMap: beachTex.bumpMap,
      bumpScale: 0.1,
      roughness: 0.96,
      envMapIntensity: 0.18 * envBase,
    });
    const beachMesh = new THREE.Mesh(beachGeo, beachMat);
    beachMesh.receiveShadow = preset.shadows;
    group.add(beachMesh);

    // Vast rich blue shimmering ocean following coastal elevation clearly beside the boardwalk
    const oceanBump = createWaterBumpTexture(anisotropy);
    waterBumpTextures.push(oceanBump);
    texturesToDispose.push(oceanBump);
    const oceanGeo = buildWaterStripGeometry(track, innerOffset + 14, innerOffset + 480, (ry) => ry - 0.52);
    const oceanMat = new THREE.MeshPhysicalMaterial({
      color: 0x0066a8,
      emissive: 0x022c4a,
      emissiveIntensity: 0.42,
      metalness: 0.05,
      roughness: 0.34,
      clearcoat: useWaterRefl ? 0.18 : 0.0,
      clearcoatRoughness: 0.25,
      bumpMap: oceanBump,
      bumpScale: 0.22,
      transparent: false,
      envMapIntensity: (useWaterRefl ? 0.26 : 0.12) * envBase,
    });
    const oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
    group.add(oceanMesh);
    waterMeshes.push(oceanMesh);

    // Soft white surf foam edge where sandy beach meets ocean water
    const foamGeo = buildWaterStripGeometry(track, innerOffset + 20, innerOffset + 25.5, (ry) => ry - 0.46);
    const foamMat = new THREE.MeshBasicMaterial({
      color: 0xdff6ff,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    });
    group.add(new THREE.Mesh(foamGeo, foamMat));
  } else {
    const terrainTex = createTerrainTexture(spec.id, anisotropy, 'main', preset.textureSize);
    texturesToDispose.push(
      terrainTex.map, terrainTex.normalMap, terrainTex.roughnessMap, terrainTex.aoMap, terrainTex.bumpMap
    );
    const terrainMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: terrainTex.map,
      normalMap: preset.enableNormalMaps ? terrainTex.normalMap : null,
      normalScale: new THREE.Vector2(1.0, 1.0),
      roughnessMap: preset.enableRoughnessMaps ? terrainTex.roughnessMap : null,
      aoMap: preset.enableAo ? terrainTex.aoMap : null,
      aoMapIntensity: 0.62,
      bumpMap: !preset.enableNormalMaps ? terrainTex.bumpMap : null,
      bumpScale: spec.id === 'desert-drift' ? 0.14 : 0.18,
      roughness: spec.id === 'desert-drift' ? 0.94 : 0.9,
      metalness: 0.0,
      envMapIntensity: 0.22 * envBase,
    });
    for (const side of [-1, 1] as const) {
      const tGeo = buildTerrainStripGeometry(
        track,
        side,
        [innerOffset, innerOffset + 14, innerOffset + 38, innerOffset + 62, innerOffset + 115, innerOffset + 200],
        30
      );
      tGeo.setAttribute('uv2', tGeo.attributes.uv);
      const tMesh = new THREE.Mesh(tGeo, terrainMat);
      tMesh.receiveShadow = preset.shadows;
      group.add(tMesh);
    }

    // Open Nature sparkling winding river along the left valley (-46 to -68, drivable shallow crossing!)
    if (spec.hasRiver) {
      const riverBump = createWaterBumpTexture(anisotropy);
      riverBump.repeat.set(3, 40);
      waterBumpTextures.push(riverBump);
      texturesToDispose.push(riverBump);
      const riverGeo = buildWaterStripGeometry(track, -44, -70, (ry) => ry - 0.72);
      const riverMat = new THREE.MeshPhysicalMaterial({
        color: 0x1e7e99,
        metalness: useWaterRefl ? 0.28 : 0.08,
        roughness: useWaterRefl ? 0.14 : 0.4,
        clearcoat: useWaterRefl ? 0.8 : 0.0,
        bumpMap: riverBump,
        bumpScale: 0.15,
        transparent: true,
        opacity: 0.84,
        envMapIntensity: (useWaterRefl ? 1.45 : 0.28) * envBase,
      });
      const riverMesh = new THREE.Mesh(riverGeo, riverMat);
      group.add(riverMesh);
      waterMeshes.push(riverMesh);
    }
  }

  // 4. Start & Finish gantry arches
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

  const vegScale = preset.vegetationDensity;
  const grassScale = preset.grassDensity;
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  let seed =
    spec.id === 'coastal-city'
      ? 331
      : spec.id === 'open-nature'
        ? 823
        : spec.id === 'green-monsoon'
          ? 919
          : 515;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // 5. Realistic COASTAL SKYSCRAPER CITY architecture (buildings, intersections, parks, street lights, palms, parking)
  if (spec.hasCity) {
    const facadeTexes = [
      createSkyscraperTexture(0, anisotropy),
      createSkyscraperTexture(1, anisotropy),
      createSkyscraperTexture(2, anisotropy),
    ];
    facadeTexes.forEach((ft) => texturesToDispose.push(ft.map, ft.roughnessMap, ft.emissiveMap));

    const bldgMats = facadeTexes.map(
      (ft) =>
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: ft.map,
          roughnessMap: ft.roughnessMap,
          emissive: 0xffe4b3,
          emissiveMap: ft.emissiveMap,
          emissiveIntensity: 0.42,
          metalness: useGlassRefl ? 0.52 : 0.16,
          roughness: useGlassRefl ? 0.28 : 0.72,
          envMapIntensity: (useGlassRefl ? 1.35 : 0.28) * envBase,
        })
    );
    const roofMat = new THREE.MeshStandardMaterial({
      color: 0x3b424c,
      roughness: 0.85,
      metalness: 0.25,
    });
    const parkMat = new THREE.MeshStandardMaterial({
      color: 0x457336,
      roughness: 0.94,
    });
    const parkingMat = new THREE.MeshStandardMaterial({
      color: 0x2c323c,
      roughness: 0.88,
    });
    const crossRoadMat = new THREE.MeshStandardMaterial({
      color: 0x252b34,
      roughness: 0.86,
    });
    const poleMat = new THREE.MeshStandardMaterial({
      color: 0x475569,
      metalness: 0.78,
      roughness: 0.3,
    });
    const lampMat = new THREE.MeshStandardMaterial({
      color: 0xfff8df,
      emissive: 0xffe4a0,
      emissiveIntensity: 2.0,
    });

    const palmCoords: Array<{ x: number; y: number; z: number }> = [];
    const poleCoords: Array<{ x: number; y: number; z: number; yaw: number; side: number }> = [];

    for (let i = 6; i < samples.length - 6; i++) {
      const s = samples[i];
      const yaw = Math.atan2(s.tx, s.tz);

      // Cross-street intersections extending west into the city skyline
      if (s.hasIntersection) {
        const cross = new THREE.Mesh(new THREE.BoxGeometry(120, 0.12, 14), crossRoadMat);
        cross.position.set(s.x - s.nx * 62, s.y + 0.03, s.z - s.nz * 62);
        cross.rotation.y = yaw;
        group.add(cross);

        // White crosswalk stripes
        const stripeMat = new THREE.MeshBasicMaterial({ color: 0xf1f5f9 });
        for (let k = -2; k <= 2; k++) {
          const st = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 3.6), stripeMat);
          st.rotation.x = -Math.PI / 2;
          st.rotation.z = -yaw;
          st.position.set(s.x + s.tx * (k * 2.4) - s.nx * 12, s.y + 0.09, s.z + s.tz * (k * 2.4) - s.nz * 12);
          group.add(st);
        }
        continue;
      }

      // Coastal boulevard street lights (spaced cleanly every 40m)
      if (i % 4 === 0) {
        for (const side of [-1, 1]) {
          const dist = spec.roadWidth * 0.5 + 3.2;
          const px = s.x + s.nx * side * dist;
          const pz = s.z + s.nz * side * dist;
          poleCoords.push({ x: px, y: s.y, z: pz, yaw, side });
          colliders.push({ x: px, z: pz, radius: 0.45, kind: 'pole' });
        }
      }

      // Swaying palm trees along the ocean promenade & city parks
      if (i % 3 === 0) {
        const beachPalmDist = spec.roadWidth * 0.5 + 9 + rand() * 10;
        const pwx = s.x + s.nx * beachPalmDist;
        const pwz = s.z + s.nz * beachPalmDist;
        palmCoords.push({
          x: pwx,
          y: sampleTerrainHeight(track, s.y, beachPalmDist, pwx, pwz),
          z: pwz,
        });
      }

      // Skip building placement right next to intersections so cross streets stay open
      if (i % 26 < 3 || i % 26 > 23) continue;

      // Skyscraper blocks & parks between roads on the west side (-X)
      if (i % 6 === 0) {
        const slotRoll = rand();
        if (slotRoll < 0.2) {
          // City park lawn with palms
          const parkX = s.x - s.nx * 36;
          const parkZ = s.z - s.nz * 36;
          const park = new THREE.Mesh(new THREE.BoxGeometry(36, 0.14, 42), parkMat);
          park.position.set(parkX, s.y + 0.04, parkZ);
          park.rotation.y = yaw;
          park.receiveShadow = preset.shadows;
          group.add(park);
          palmCoords.push({ x: parkX + s.tx * 7, y: s.y, z: parkZ + s.tz * 7 });
          palmCoords.push({ x: parkX - s.tx * 9, y: s.y, z: parkZ - s.tz * 9 });
        } else if (slotRoll < 0.34) {
          // Urban asphalt parking area
          const pX = s.x - s.nx * 32;
          const pZ = s.z - s.nz * 32;
          const lot = new THREE.Mesh(new THREE.BoxGeometry(28, 0.12, 34), parkingMat);
          lot.position.set(pX, s.y + 0.04, pZ);
          lot.rotation.y = yaw;
          lot.receiveShadow = preset.shadows;
          group.add(lot);
        } else {
          // Front-row modern mid-rise or glass skyscraper
          const mat = bldgMats[Math.floor(rand() * bldgMats.length)];
          const bw = 18 + rand() * 14;
          const bd = 18 + rand() * 16;
          const bh = 28 + rand() * 68;
          const dist = spec.roadWidth * 0.5 + 21 + bw * 0.5 + rand() * 6;
          const bx = s.x - s.nx * dist;
          const bz = s.z - s.nz * dist;
          const tower = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), mat);
          tower.position.set(bx, s.y + bh * 0.5, bz);
          tower.rotation.y = yaw;
          tower.castShadow = preset.shadows;
          tower.receiveShadow = preset.shadows;
          group.add(tower);

          // Rooftop penthouse / architectural crown
          const cap = new THREE.Mesh(new THREE.BoxGeometry(bw * 0.62, 3.8 + rand() * 5, bd * 0.62), roofMat);
          cap.position.set(bx, s.y + bh + 1.9, bz);
          cap.rotation.y = yaw;
          group.add(cap);

          colliders.push({ x: bx, z: bz, radius: Math.max(bw, bd) * 0.52, kind: 'building' });
        }

        // Tall skyline background skyscraper row (second tier behind front row!)
        if (i % 6 === 0 && vegScale > 0.35) {
          const mat2 = bldgMats[Math.floor(rand() * bldgMats.length)];
          const bw2 = 22 + rand() * 18;
          const bd2 = 22 + rand() * 18;
          const bh2 = 58 + rand() * 105;
          const dist2 = spec.roadWidth * 0.5 + 72 + rand() * 34;
          const bx2 = s.x - s.nx * dist2;
          const bz2 = s.z - s.nz * dist2;
          const bgTower = new THREE.Mesh(new THREE.BoxGeometry(bw2, bh2, bd2), mat2);
          bgTower.position.set(bx2, s.y + bh2 * 0.5, bz2);
          bgTower.rotation.y = yaw;
          group.add(bgTower);
          colliders.push({ x: bx2, z: bz2, radius: Math.max(bw2, bd2) * 0.52, kind: 'building' });
        }
      }
    }

    // Batch street light poles & lamps via InstancedMesh for mobile speed
    if (poleCoords.length > 0) {
      const pGeo = new THREE.CylinderGeometry(0.1, 0.14, 7.2, 6);
      pGeo.translate(0, 3.6, 0);
      const armGeo = new THREE.BoxGeometry(2.0, 0.14, 0.14);
      const bulbGeo = new THREE.BoxGeometry(0.75, 0.12, 0.28);

      const poles = new THREE.InstancedMesh(pGeo, poleMat, poleCoords.length);
      const arms = new THREE.InstancedMesh(armGeo, poleMat, poleCoords.length);
      const bulbs = new THREE.InstancedMesh(bulbGeo, lampMat, poleCoords.length);

      poleCoords.forEach((p, idx) => {
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(0, p.yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        poles.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(p.x - Math.cos(p.yaw) * p.side * 0.9, p.y + 7.1, p.z + Math.sin(p.yaw) * p.side * 0.9);
        dummy.updateMatrix();
        arms.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(p.x - Math.cos(p.yaw) * p.side * 1.65, p.y + 7.0, p.z + Math.sin(p.yaw) * p.side * 1.65);
        dummy.updateMatrix();
        bulbs.setMatrixAt(idx, dummy.matrix);
      });
      poles.instanceMatrix.needsUpdate = true;
      arms.instanceMatrix.needsUpdate = true;
      bulbs.instanceMatrix.needsUpdate = true;
      group.add(poles, arms, bulbs);
    }

    // Instanced swaying palm trees
    group.add(createPalmTreeCluster(track, palmCoords, preset.shadows, colliders));
  }

  // 6. Trees & forest groves (Multi-branch 3D trunks + backlit SSS leaf-cluster canopies on High+!)
  if (spec.hasTrees && !spec.hasCity) {
    const barkTex = createBarkTexture(anisotropy);
    const barkNorm = preset.enableNormalMaps ? createBarkNormalMap(anisotropy) : null;
    texturesToDispose.push(barkTex);
    if (barkNorm) texturesToDispose.push(barkNorm);

    const isBroadleaf = spec.id === 'green-monsoon' || spec.id === 'open-nature';
    const baseTreeCount =
      spec.id === 'green-monsoon' ? 920 : spec.id === 'open-nature' ? 760 : 620;
    const treeCount = Math.max(120, Math.floor(baseTreeCount * vegScale));

    const trunkGeo = preset.enableDetailedTrees
      ? createBranchingTrunkGeometry(isBroadleaf)
      : (() => {
          const g = new THREE.CylinderGeometry(0.28, 0.5, 5.2, 7);
          g.translate(0, 2.6, 0);
          return g;
        })();

    const trunkMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: barkTex,
      normalMap: barkNorm,
      normalScale: new THREE.Vector2(1.1, 1.1),
      roughness: 0.94,
      envMapIntensity: 0.16 * envBase,
    });

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
    trunks.castShadow = preset.shadows;
    trunks.receiveShadow = preset.shadows;

    let crowns: THREE.InstancedMesh;
    let upperCrowns: THREE.InstancedMesh | null = null;

    if (preset.enableDetailedTrees) {
      const leafTex = createLeafClusterTexture(
        spec.id === 'green-monsoon' ? 'monsoon' : spec.id === 'open-nature' ? 'golden' : 'oak'
      );
      texturesToDispose.push(leafTex);

      const canopyGeo = createLeafCanopyGeometry(isBroadleaf);
      const canopyMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: leafTex,
        alphaTest: 0.42,
        side: THREE.DoubleSide,
        roughness: 0.78,
        metalness: 0.0,
        envMapIntensity: 0.22 * envBase,
      });

      // Subtle backlit subsurface scattering glow on leaves (High+ presets)
      if (preset.enableSubsurface) {
        canopyMat.onBeforeCompile = (shader) => {
          shader.fragmentShader = shader.fragmentShader.replace(
            '#include <emissivemap_fragment>',
            `#include <emissivemap_fragment>
             totalEmissiveRadiance += diffuseColor.rgb * vec3(0.18, 0.24, 0.06);`
          );
        };
      }

      crowns = new THREE.InstancedMesh(canopyGeo, canopyMat, treeCount);
      crowns.castShadow = preset.shadows;
      crowns.receiveShadow = preset.shadows;
    } else {
      const crownGeo = isBroadleaf
        ? new THREE.DodecahedronGeometry(3.8, 1)
        : new THREE.ConeGeometry(3.3, 8.6, 7);
      crownGeo.translate(0, 6.4, 0);

      const upperCrownGeo = isBroadleaf
        ? new THREE.DodecahedronGeometry(2.5, 1)
        : new THREE.ConeGeometry(2.2, 6.2, 7);
      upperCrownGeo.translate(0, isBroadleaf ? 8.8 : 10.2, 0);

      const crownMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.88,
        metalness: 0.0,
        envMapIntensity: 0.14 * envBase,
      });

      crowns = new THREE.InstancedMesh(crownGeo, crownMat, treeCount);
      upperCrowns = new THREE.InstancedMesh(upperCrownGeo, crownMat, treeCount);
      crowns.castShadow = preset.shadows;
      upperCrowns.castShadow = preset.shadows;
    }

    let placed = 0;
    for (let i = 0; i < treeCount; i++) {
      const sampleIdx = Math.floor(rand() * samples.length);
      const s = samples[sampleIdx];
      const side = rand() < 0.5 ? -1 : 1;

      // On Open Nature, cluster trees in natural groves & keep river channel clear!
      let dist = spec.roadWidth * 0.5 + 9 + rand() * 58;
      if (spec.id === 'open-nature') {
        const groveFactor = Math.sin(s.s * 0.015) * 0.5 + 0.5;
        dist = spec.roadWidth * 0.5 + 14 + groveFactor * 16 + rand() * 52;
        if (side < 0 && dist > 40 && dist < 74) dist = 78 + rand() * 24;
      }

      const lateralSigned = side * dist;
      const wx = s.x + s.nx * lateralSigned;
      const wz = s.z + s.nz * lateralSigned;
      const wy = sampleTerrainHeight(track, s.y, lateralSigned, wx, wz);
      const sc = 0.86 + rand() * 0.85;

      dummy.position.set(wx, wy - 0.18, wz);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      dummy.scale.set(sc, sc * (0.9 + rand() * 0.34), sc);
      dummy.updateMatrix();
      trunks.setMatrixAt(placed, dummy.matrix);
      crowns.setMatrixAt(placed, dummy.matrix);
      if (upperCrowns) upperCrowns.setMatrixAt(placed, dummy.matrix);

      if (preset.enableDetailedTrees) {
        // Keep texture hue true with subtle sunlit warm/cool variation
        color.setHSL(0.24 + rand() * 0.07, 0.25 + rand() * 0.16, 0.78 + rand() * 0.28);
      } else if (spec.id === 'green-monsoon') {
        color.setHSL(0.32 + rand() * 0.05, 0.56 + rand() * 0.14, 0.15 + rand() * 0.1);
      } else if (spec.id === 'open-nature') {
        color.setHSL(0.28 + rand() * 0.07, 0.52 + rand() * 0.16, 0.16 + rand() * 0.1);
      } else {
        color.setHSL(0.29 + rand() * 0.06, 0.44 + rand() * 0.14, 0.17 + rand() * 0.1);
      }
      crowns.setColorAt(placed, color);
      if (upperCrowns) upperCrowns.setColorAt(placed, color);

      if (dist < 62) {
        colliders.push({ x: wx, z: wz, radius: 0.9 * sc, kind: 'tree' });
      }
      placed++;
    }

    trunks.count = placed;
    crowns.count = placed;
    trunks.instanceMatrix.needsUpdate = true;
    crowns.instanceMatrix.needsUpdate = true;
    if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
    trunks.computeBoundingSphere();
    crowns.computeBoundingSphere();
    group.add(trunks, crowns);
    foliageMeshes.push(crowns);
    if (upperCrowns) {
      upperCrowns.count = placed;
      upperCrowns.instanceMatrix.needsUpdate = true;
      if (upperCrowns.instanceColor) upperCrowns.instanceColor.needsUpdate = true;
      upperCrowns.computeBoundingSphere();
      group.add(upperCrowns);
      foliageMeshes.push(upperCrowns);
    }
  }

  // 7. Realistic 3D Grass Tufts with Wind Sway Shader & Wild Bushes
  if (spec.hasGrass && grassScale > 0) {
    const warmth =
      spec.id === 'green-monsoon'
        ? 'monsoon'
        : spec.id === 'open-nature'
          ? 'meadow'
          : 'alpine';
    const grassTex = createGrassClusterTexture(warmth);
    texturesToDispose.push(grassTex);

    const grassGeo = createCrossedGrassGeometry();
    const grassMat = new THREE.MeshStandardMaterial({
      map: grassTex,
      alphaTest: 0.42,
      side: THREE.DoubleSide,
      roughness: 0.82,
      metalness: 0.0,
      envMapIntensity: 0.18 * envBase,
    });

    if (preset.enableWindGrass) {
      const uWindTime = { value: 0 };
      windUniforms.push(uWindTime);
      grassMat.onBeforeCompile = (shader) => {
        shader.uniforms.uWindTime = uWindTime;
        shader.vertexShader = `uniform float uWindTime;\n${shader.vertexShader}`;
        shader.vertexShader = shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           float swayFactor = uv.y * uv.y;
           transformed.x += sin(uWindTime * 2.2 + transformed.z * 3.0 + float(gl_InstanceID) * 0.37) * 0.14 * swayFactor;`
        );
      };
    }

    const baseGrassCount =
      spec.id === 'open-nature'
        ? 4600
        : spec.id === 'green-monsoon'
          ? 3600
          : spec.id === 'coastal-city'
            ? 900
            : 3200;
    const grassCount = Math.max(220, Math.floor(baseGrassCount * grassScale));
    const grassMesh = new THREE.InstancedMesh(grassGeo, grassMat, grassCount);

    let gPlaced = 0;
    for (let i = 0; i < grassCount; i++) {
      const s = samples[Math.floor(rand() * samples.length)];
      const side = spec.hasCity ? -1 : rand() < 0.5 ? -1 : 1;
      const maxSpread = spec.hasCity ? 44 : 62;
      // Concentrate rich foreground grass near the road shoulders for immediate visual depth!
      const dist =
        spec.roadWidth * 0.5 +
        (spec.hasCity ? 14 : 0.9) +
        Math.pow(rand(), 1.8) * maxSpread;
      const lateralSigned = side * dist;
      // Skip underwater river channel on Open Nature
      if (spec.hasRiver && lateralSigned < -45 && lateralSigned > -69) continue;

      const wx = s.x + s.nx * lateralSigned;
      const wz = s.z + s.nz * lateralSigned;
      const wy = sampleTerrainHeight(track, s.y, lateralSigned, wx, wz);

      const hScale = 1.15 + rand() * (spec.id === 'green-monsoon' ? 1.85 : 1.45);
      const wScale = 1.6 + rand() * 1.4;
      dummy.position.set(wx, wy - 0.12, wz);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      dummy.scale.set(wScale, hScale, wScale);
      dummy.updateMatrix();
      grassMesh.setMatrixAt(gPlaced, dummy.matrix);

      // Rich natural shade variation per tuft
      color.setHSL(0.25 + rand() * 0.08, 0.42 + rand() * 0.18, 0.48 + rand() * 0.28);
      grassMesh.setColorAt(gPlaced, color);
      gPlaced++;
    }

    grassMesh.count = gPlaced;
    grassMesh.instanceMatrix.needsUpdate = true;
    if (grassMesh.instanceColor) grassMesh.instanceColor.needsUpdate = true;
    grassMesh.computeBoundingSphere();
    group.add(grassMesh);
    grassMeshes.push(grassMesh);

    // Wild bushes & shrubs flanking open terrain and nature trails
    const bushCount = Math.max(40, Math.floor((spec.id === 'open-nature' ? 420 : spec.id === 'coastal-city' ? 90 : 260) * vegScale));
    const bushGeo = new THREE.DodecahedronGeometry(1.15, 0);
    const bushMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.92,
      envMapIntensity: 0.14 * envBase,
    });
    const bushes = new THREE.InstancedMesh(bushGeo, bushMat, bushCount);
    let bPlaced = 0;
    for (let i = 0; i < bushCount; i++) {
      const s = samples[Math.floor(rand() * samples.length)];
      const side = spec.hasCity ? -1 : rand() < 0.5 ? -1 : 1;
      const dist = spec.roadWidth * 0.5 + (spec.hasCity ? 18 : 6.5) + rand() * 48;
      const lateralSigned = side * dist;
      if (spec.hasRiver && lateralSigned < -44 && lateralSigned > -70) continue;
      const wx = s.x + s.nx * lateralSigned;
      const wz = s.z + s.nz * lateralSigned;
      const wy = sampleTerrainHeight(track, s.y, lateralSigned, wx, wz);
      const sc = 0.65 + rand() * 1.1;
      dummy.position.set(wx, wy + sc * 0.35, wz);
      dummy.rotation.set(rand() * 0.4, rand() * Math.PI * 2, rand() * 0.4);
      dummy.scale.set(sc * 1.25, sc * 0.72, sc * 1.15);
      dummy.updateMatrix();
      bushes.setMatrixAt(bPlaced, dummy.matrix);
      color.setHSL(0.27 + rand() * 0.08, 0.45 + rand() * 0.18, 0.21 + rand() * 0.14);
      bushes.setColorAt(bPlaced, color);
      bPlaced++;
    }
    bushes.count = bPlaced;
    bushes.instanceMatrix.needsUpdate = true;
    if (bushes.instanceColor) bushes.instanceColor.needsUpdate = true;
    bushes.computeBoundingSphere();
    group.add(bushes);
    foliageMeshes.push(bushes);
  }

  // 8. Natural boulders / desert sandstone outcrops (with real physical collisions!)
  if (!spec.hasCity) {
    const rockTex = createRockTexture(spec.id === 'desert-drift', anisotropy);
    const rockNorm = preset.enableNormalMaps ? createRockNormalMap(anisotropy) : null;
    texturesToDispose.push(rockTex);
    if (rockNorm) texturesToDispose.push(rockNorm);

    const rockCount = Math.max(
      36,
      Math.floor((spec.id === 'desert-drift' ? 180 : spec.id === 'open-nature' ? 160 : 95) * vegScale)
    );
    const rockGeo = new THREE.DodecahedronGeometry(spec.id === 'desert-drift' ? 4.0 : 2.1, 1);
    const rockMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: rockTex,
      normalMap: rockNorm,
      normalScale: new THREE.Vector2(1.2, 1.2),
      roughness: 0.92,
      metalness: 0.02,
      envMapIntensity: 0.16 * envBase,
    });
    const rocks = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
    rocks.castShadow = preset.shadows;
    rocks.receiveShadow = preset.shadows;

    for (let i = 0; i < rockCount; i++) {
      const s = samples[Math.floor(rand() * samples.length)];
      const side = rand() < 0.5 ? -1 : 1;
      const dist =
        spec.roadWidth * 0.5 +
        (spec.id === 'desert-drift' ? 20 + rand() * 72 : 12 + rand() * 52);
      const lateralSigned = side * dist;
      const wx = s.x + s.nx * lateralSigned;
      const wz = s.z + s.nz * lateralSigned;
      const wy = sampleTerrainHeight(track, s.y, lateralSigned, wx, wz);
      const sx = 0.8 + rand() * 1.9;
      const sy = 0.65 + rand() * (spec.id === 'desert-drift' ? 2.2 : 1.15);
      const sz = 0.8 + rand() * 1.6;
      dummy.position.set(wx, wy + sy * 0.3, wz);
      dummy.rotation.set(rand() * 1.2, rand() * Math.PI * 2, rand() * 0.8);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      rocks.setMatrixAt(i, dummy.matrix);
      if (spec.id === 'desert-drift') {
        color.setHSL(0.08 + rand() * 0.03, 0.42, 0.55 + rand() * 0.2);
      } else {
        color.setHSL(0.0, 0.04, 0.42 + rand() * 0.24);
      }
      rocks.setColorAt(i, color);

      if (dist < 76) {
        colliders.push({
          x: wx,
          z: wz,
          radius: (spec.id === 'desert-drift' ? 3.2 : 1.85) * Math.max(sx, sz) * 0.68,
          kind: 'rock',
        });
      }
    }
    rocks.instanceMatrix.needsUpdate = true;
    if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true;
    rocks.computeBoundingSphere();
    group.add(rocks);
  }

  // 9. Reflective mud puddles for Green Monsoon & Open Nature
  if (spec.hasPuddles) {
    const puddleGeo = new THREE.CircleGeometry(3.0, 16);
    puddleGeo.rotateX(-Math.PI / 2);
    const puddleMat = new THREE.MeshStandardMaterial({
      color: 0x1d3133,
      roughness: useWaterRefl ? 0.05 : 0.3,
      metalness: useWaterRefl ? 0.85 : 0.2,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      envMapIntensity: (useWaterRefl ? 1.5 : 0.3) * envBase,
    });
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      if (!s.hasPuddle) continue;
      const offset = ((i % 3) - 1) * (spec.roadWidth * 0.22);
      const m = new THREE.Mesh(puddleGeo, puddleMat);
      m.position.set(s.x + s.nx * offset, s.y + 0.075, s.z + s.nz * offset);
      m.scale.set(1.15, 1, 1.8);
      group.add(m);
      puddleMeshes.push(m);
    }
  }

  // 10. Animated monsoon rain particle box around the car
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
    hdrSkyTexture,
    volumetricGroup,
    foliageMeshes,
    grassMeshes,
    rainPoints,
    puddleMeshes,
    waterMeshes,
    waterBumpTextures,
    windUniforms,
    colliders,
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
