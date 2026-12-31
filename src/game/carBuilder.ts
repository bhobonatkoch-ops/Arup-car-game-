import * as THREE from 'three';
import { createContactShadowTexture, createCrackedGlassTexture } from './textures';
import type { CarSpec, DamageState, HdrReflectionSettings } from './types';

export interface BuiltCarRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  frontWheelPivots: THREE.Group[];
  wheelMeshes: THREE.Group[];
  steeringWheelMesh: THREE.Group;
  headlightMat: THREE.MeshStandardMaterial;
  brakeLightMat: THREE.MeshStandardMaterial;
  reverseLightMat: THREE.MeshStandardMaterial;
  exhaustFlames: THREE.Mesh[];
  frontBumperGroup: THREE.Group;
  bonnetGroup: THREE.Group;
  frontPanelMarks: THREE.Mesh[];
  crackOverlay: THREE.Mesh;
  paintMaterial: THREE.MeshPhysicalMaterial;
  glassMaterial: THREE.MeshPhysicalMaterial;
  headlightSpotL: THREE.SpotLight | null;
  dispose: () => void;
}

interface BodyStation {
  z: number; // -1 = rear, +1 = nose (normalized by half-length)
  halfW: number; // width fraction of halfWidth
  floorY: number; // bottom clearance
  midY: number; // widest fender crease height
  deckY: number; // shoulder / hood / rear deck height
  crownY: number; // centerline height (allows sculpted hood valley or dome)
  flare: number; // extra roundness outward at mid-section
}

let sharedContactShadowTex: THREE.CanvasTexture | null = null;
let sharedCrackTex: THREE.CanvasTexture | null = null;

function getContactShadowTex(): THREE.CanvasTexture {
  if (!sharedContactShadowTex) sharedContactShadowTex = createContactShadowTexture();
  return sharedContactShadowTex;
}

function getCrackTex(): THREE.CanvasTexture {
  if (!sharedCrackTex) sharedCrackTex = createCrackedGlassTexture();
  return sharedCrackTex;
}

function lerpStations(stations: BodyStation[], zNorm: number): BodyStation {
  if (zNorm <= stations[0].z) return stations[0];
  const last = stations[stations.length - 1];
  if (zNorm >= last.z) return last;
  for (let i = 0; i < stations.length - 1; i++) {
    const a = stations[i];
    const b = stations[i + 1];
    if (zNorm >= a.z && zNorm <= b.z) {
      const t = (zNorm - a.z) / Math.max(0.0001, b.z - a.z);
      const s = t * t * (3 - 2 * t); // smoothstep for organic automotive curves
      return {
        z: zNorm,
        halfW: a.halfW + (b.halfW - a.halfW) * s,
        floorY: a.floorY + (b.floorY - a.floorY) * s,
        midY: a.midY + (b.midY - a.midY) * s,
        deckY: a.deckY + (b.deckY - a.deckY) * s,
        crownY: a.crownY + (b.crownY - a.crownY) * s,
        flare: a.flare + (b.flare - a.flare) * s,
      };
    }
  }
  return last;
}

/**
 * Generates a closed, smoothly lofted supercar chassis BufferGeometry from
 * manufacturer-specific cross-section stations. Eliminates flat box/slab sides!
 */
function buildLoftedGeometry(
  stations: BodyStation[],
  halfLen: number,
  halfWid: number,
  slicesZ: number,
  ringSegs: number,
  closeEnds = true
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const minZ = stations[0].z;
  const maxZ = stations[stations.length - 1].z;

  // For each longitudinal station, sample a smooth closed cross-section around the perimeter
  for (let iz = 0; iz <= slicesZ; iz++) {
    const tz = iz / slicesZ;
    const zNorm = minZ + (maxZ - minZ) * tz;
    const st = lerpStations(stations, zNorm);
    const z = zNorm * halfLen;

    for (let ir = 0; ir <= ringSegs; ir++) {
      const a = (ir / ringSegs) * Math.PI * 2;
      // Parameterize smoothly around the body:
      // cos = top(+1) / bottom(-1), sin = right(+1) / left(-1)
      const sy = Math.cos(a);
      const sx = Math.sin(a);

      // Automotive cross-section shaping: flatter bottom floor, voluptuous curved fenders, sculpted top deck
      const sidePower = sy >= 0 ? 0.62 : 0.68;
      const xMag = Math.pow(Math.abs(sx), sidePower);
      const midBulge = Math.sin(Math.max(0, Math.min(1, (sy + 0.35) / 1.25)) * Math.PI) * st.flare;
      const tumblehome = sy > 0.45 ? (sy - 0.45) * 0.06 : 0;
      const x = Math.sign(sx) * (st.halfW + midBulge - tumblehome) * xMag * halfWid;

      let y: number;
      if (sy >= 0) {
        // Upper surface blends smoothly from mid crease -> full sculpted fender shoulder -> crown
        const edgeBlend = Math.pow(Math.abs(sx), 1.4);
        const targetTop = st.crownY + (st.deckY - st.crownY) * edgeBlend;
        const tUp = Math.pow(sy, 0.42);
        y = st.midY + (targetTop - st.midY) * tUp;
      } else {
        // Lower rocker curve tucks smoothly under to the flat aerodynamic undertray
        const tDown = Math.pow(-sy, 0.65);
        y = st.midY + (st.floorY - st.midY) * tDown;
      }

      positions.push(x, y, z);
      uvs.push(ir / ringSegs, tz);
    }
  }

  const stride = ringSegs + 1;
  for (let iz = 0; iz < slicesZ; iz++) {
    for (let ir = 0; ir < ringSegs; ir++) {
      const a = iz * stride + ir;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  if (closeEnds) {
    // Rear cap
    const rSt = stations[0];
    const rCenterIdx = positions.length / 3;
    positions.push(0, (rSt.floorY + rSt.crownY) * 0.5, rSt.z * halfLen);
    uvs.push(0.5, 0.5);
    for (let ir = 0; ir < ringSegs; ir++) {
      indices.push(rCenterIdx, ir, ir + 1);
    }

    // Front nose cap
    const fSt = stations[stations.length - 1];
    const fCenterIdx = positions.length / 3;
    positions.push(0, (fSt.floorY + fSt.crownY) * 0.5, fSt.z * halfLen);
    uvs.push(0.5, 0.5);
    const lastRing = slicesZ * stride;
    for (let ir = 0; ir < ringSegs; ir++) {
      indices.push(fCenterIdx, lastRing + ir + 1, lastRing + ir);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function getBodyStations(spec: CarSpec): BodyStation[] {
  const b = spec.height * 0.56;
  if (spec.id === 'lamborghini') {
    // Razor-low aggressive Italian V12 wedge with sculpted haunches
    return [
      { z: -1.0, halfW: 0.94, floorY: 0.2, midY: 0.5, deckY: b * 1.18, crownY: b * 1.1, flare: 0.04 },
      { z: -0.78, halfW: 1.07, floorY: 0.16, midY: 0.56, deckY: b * 1.28, crownY: b * 1.16, flare: 0.1 },
      { z: -0.52, halfW: 1.07, floorY: 0.15, midY: 0.56, deckY: b * 1.26, crownY: b * 1.18, flare: 0.08 },
      { z: -0.18, halfW: 0.98, floorY: 0.16, midY: 0.54, deckY: b * 1.18, crownY: b * 1.1, flare: 0.03 },
      { z: 0.22, halfW: 1.01, floorY: 0.16, midY: 0.54, deckY: b * 1.18, crownY: b * 1.0, flare: 0.06 },
      { z: 0.56, halfW: 1.07, floorY: 0.17, midY: 0.56, deckY: b * 1.22, crownY: b * 0.95, flare: 0.09 },
      { z: 0.86, halfW: 0.94, floorY: 0.17, midY: 0.42, deckY: 0.62, crownY: 0.52, flare: 0.04 },
      { z: 1.0, halfW: 0.74, floorY: 0.18, midY: 0.32, deckY: 0.43, crownY: 0.38, flare: 0.0 },
    ];
  }
  if (spec.id === 'bugatti') {
    // Voluptuous sweeping C-line rounded French hypercar
    return [
      { z: -1.0, halfW: 0.88, floorY: 0.22, midY: 0.5, deckY: b * 1.1, crownY: b * 1.08, flare: 0.06 },
      { z: -0.72, halfW: 1.0, floorY: 0.17, midY: 0.54, deckY: b * 1.24, crownY: b * 1.2, flare: 0.12 },
      { z: -0.35, halfW: 1.01, floorY: 0.16, midY: 0.54, deckY: b * 1.22, crownY: b * 1.16, flare: 0.11 },
      { z: 0.05, halfW: 0.95, floorY: 0.16, midY: 0.52, deckY: b * 1.14, crownY: b * 1.06, flare: 0.06 },
      { z: 0.42, halfW: 0.96, floorY: 0.16, midY: 0.5, deckY: b * 1.12, crownY: b * 0.98, flare: 0.08 },
      { z: 0.76, halfW: 0.94, floorY: 0.17, midY: 0.46, deckY: b * 0.92, crownY: b * 0.86, flare: 0.08 },
      { z: 0.96, halfW: 0.8, floorY: 0.18, midY: 0.38, deckY: 0.56, crownY: 0.55, flare: 0.04 },
      { z: 1.0, halfW: 0.66, floorY: 0.19, midY: 0.34, deckY: 0.46, crownY: 0.45, flare: 0.0 },
    ];
  }
  if (spec.id === 'koenigsegg') {
    // Sleek teardrop low-drag Nordic speedtail hypercar
    return [
      { z: -1.0, halfW: 0.82, floorY: 0.22, midY: 0.5, deckY: b * 1.12, crownY: b * 1.18, flare: 0.04 },
      { z: -0.74, halfW: 0.98, floorY: 0.16, midY: 0.52, deckY: b * 1.22, crownY: b * 1.26, flare: 0.1 },
      { z: -0.4, halfW: 1.02, floorY: 0.15, midY: 0.5, deckY: b * 1.2, crownY: b * 1.18, flare: 0.09 },
      { z: -0.05, halfW: 0.91, floorY: 0.15, midY: 0.48, deckY: b * 1.08, crownY: b * 1.02, flare: 0.03 },
      { z: 0.35, halfW: 0.94, floorY: 0.15, midY: 0.47, deckY: b * 1.08, crownY: b * 0.94, flare: 0.06 },
      { z: 0.68, halfW: 0.95, floorY: 0.16, midY: 0.44, deckY: b * 0.96, crownY: b * 0.82, flare: 0.08 },
      { z: 0.92, halfW: 0.82, floorY: 0.17, midY: 0.36, deckY: 0.54, crownY: 0.48, flare: 0.04 },
      { z: 1.0, halfW: 0.62, floorY: 0.18, midY: 0.31, deckY: 0.41, crownY: 0.39, flare: 0.0 },
    ];
  }
  if (spec.id === 'toyota') {
    // Sculpted long-nose Japanese coupe with bold rear haunches
    return [
      { z: -1.0, halfW: 0.86, floorY: 0.22, midY: 0.5, deckY: b * 1.06, crownY: b * 1.14, flare: 0.06 },
      { z: -0.7, halfW: 1.0, floorY: 0.17, midY: 0.54, deckY: b * 1.2, crownY: b * 1.14, flare: 0.13 },
      { z: -0.35, halfW: 0.97, floorY: 0.17, midY: 0.52, deckY: b * 1.12, crownY: b * 1.06, flare: 0.07 },
      { z: 0.08, halfW: 0.93, floorY: 0.17, midY: 0.52, deckY: b * 1.08, crownY: b * 1.08, flare: 0.05 },
      { z: 0.48, halfW: 0.96, floorY: 0.17, midY: 0.52, deckY: b * 1.12, crownY: b * 1.04, flare: 0.08 },
      { z: 0.78, halfW: 0.92, floorY: 0.18, midY: 0.48, deckY: b * 0.98, crownY: b * 0.92, flare: 0.06 },
      { z: 0.95, halfW: 0.82, floorY: 0.19, midY: 0.39, deckY: 0.58, crownY: 0.56, flare: 0.03 },
      { z: 1.0, halfW: 0.68, floorY: 0.2, midY: 0.35, deckY: 0.47, crownY: 0.46, flare: 0.0 },
    ];
  }
  if (spec.id === 'bmw') {
    // Wide muscular German GT grand tourer with crisp rounded nose
    return [
      { z: -1.0, halfW: 0.9, floorY: 0.22, midY: 0.54, deckY: b * 1.08, crownY: b * 1.12, flare: 0.06 },
      { z: -0.7, halfW: 1.0, floorY: 0.18, midY: 0.56, deckY: b * 1.18, crownY: b * 1.14, flare: 0.1 },
      { z: -0.25, halfW: 0.96, floorY: 0.18, midY: 0.55, deckY: b * 1.14, crownY: b * 1.1, flare: 0.06 },
      { z: 0.18, halfW: 0.95, floorY: 0.18, midY: 0.54, deckY: b * 1.14, crownY: b * 1.16, flare: 0.06 },
      { z: 0.56, halfW: 0.98, floorY: 0.18, midY: 0.54, deckY: b * 1.16, crownY: b * 1.12, flare: 0.08 },
      { z: 0.84, halfW: 0.92, floorY: 0.19, midY: 0.5, deckY: b * 1.02, crownY: b * 1.02, flare: 0.05 },
      { z: 1.0, halfW: 0.78, floorY: 0.2, midY: 0.42, deckY: 0.62, crownY: 0.6, flare: 0.02 },
    ];
  }
  // Dodge widebody muscle coupe (bold long hood + flared fenders)
  return [
    { z: -1.0, halfW: 0.92, floorY: 0.22, midY: 0.56, deckY: b * 1.12, crownY: b * 1.14, flare: 0.06 },
    { z: -0.68, halfW: 1.02, floorY: 0.18, midY: 0.58, deckY: b * 1.2, crownY: b * 1.14, flare: 0.11 },
    { z: -0.2, halfW: 0.97, floorY: 0.18, midY: 0.56, deckY: b * 1.16, crownY: b * 1.12, flare: 0.06 },
    { z: 0.25, halfW: 0.98, floorY: 0.18, midY: 0.56, deckY: b * 1.18, crownY: b * 1.22, flare: 0.07 },
    { z: 0.62, halfW: 1.01, floorY: 0.18, midY: 0.55, deckY: b * 1.16, crownY: b * 1.16, flare: 0.1 },
    { z: 0.88, halfW: 0.92, floorY: 0.19, midY: 0.5, deckY: b * 0.98, crownY: b * 0.98, flare: 0.05 },
    { z: 1.0, halfW: 0.78, floorY: 0.2, midY: 0.43, deckY: 0.64, crownY: 0.63, flare: 0.02 },
  ];
}

function getCabinStations(spec: CarSpec): BodyStation[] {
  const base = spec.height * 0.58;
  const top = spec.height * 1.0;

  if (spec.id === 'lamborghini' || spec.id === 'koenigsegg') {
    // Low aggressive teardrop fighter-jet canopy
    return [
      { z: -0.56, halfW: 0.5, floorY: base, midY: base + 0.04, deckY: base + 0.14, crownY: base + 0.17, flare: 0.03 },
      { z: -0.32, halfW: 0.64, floorY: base, midY: base + 0.12, deckY: top * 0.94, crownY: top * 0.98, flare: 0.04 },
      { z: -0.02, halfW: 0.68, floorY: base, midY: base + 0.14, deckY: top * 0.98, crownY: top * 1.02, flare: 0.05 },
      { z: 0.22, halfW: 0.66, floorY: base, midY: base + 0.08, deckY: base + 0.26, crownY: base + 0.29, flare: 0.03 },
      { z: 0.4, halfW: 0.62, floorY: base - 0.03, midY: base + 0.01, deckY: base + 0.04, crownY: base + 0.06, flare: 0.01 },
    ];
  }
  if (spec.id === 'bugatti') {
    // Swept domed Chiron cockpit
    return [
      { z: -0.46, halfW: 0.56, floorY: base, midY: base + 0.08, deckY: top * 0.88, crownY: top * 0.92, flare: 0.05 },
      { z: -0.18, halfW: 0.69, floorY: base, midY: base + 0.16, deckY: top * 1.0, crownY: top * 1.04, flare: 0.06 },
      { z: 0.12, halfW: 0.7, floorY: base, midY: base + 0.12, deckY: top * 0.92, crownY: top * 0.96, flare: 0.05 },
      { z: 0.34, halfW: 0.64, floorY: base - 0.02, midY: base + 0.02, deckY: base + 0.08, crownY: base + 0.1, flare: 0.02 },
    ];
  }
  if (spec.id === 'toyota') {
    // Fastback coupe with sleek sloping rear glass
    return [
      { z: -0.64, halfW: 0.56, floorY: base, midY: base + 0.03, deckY: base + 0.1, crownY: base + 0.12, flare: 0.03 },
      { z: -0.34, halfW: 0.68, floorY: base, midY: base + 0.14, deckY: top * 0.95, crownY: top * 0.99, flare: 0.04 },
      { z: 0.0, halfW: 0.7, floorY: base, midY: base + 0.16, deckY: top * 0.99, crownY: top * 1.03, flare: 0.04 },
      { z: 0.24, halfW: 0.66, floorY: base - 0.02, midY: base + 0.04, deckY: base + 0.14, crownY: base + 0.16, flare: 0.02 },
    ];
  }
  // BMW & Dodge classic sculpted GT greenhouse
  return [
    { z: -0.56, halfW: 0.6, floorY: base, midY: base + 0.06, deckY: base + 0.16, crownY: base + 0.18, flare: 0.03 },
    { z: -0.32, halfW: 0.71, floorY: base, midY: base + 0.18, deckY: top * 0.99, crownY: top * 1.03, flare: 0.04 },
    { z: 0.04, halfW: 0.72, floorY: base, midY: base + 0.18, deckY: top * 1.0, crownY: top * 1.04, flare: 0.04 },
    { z: 0.28, halfW: 0.68, floorY: base - 0.02, midY: base + 0.04, deckY: base + 0.12, crownY: base + 0.14, flare: 0.02 },
  ];
}

function buildWheel(
  spec: CarSpec,
  rimMat: THREE.Material,
  tireMat: THREE.Material,
  caliperMat: THREE.Material
): THREE.Group {
  const r = spec.wheelRadius;
  const w = 0.35;
  const group = new THREE.Group();

  // Rounded torus sidewall + cylindrical tread for realistic tire shoulders
  const tireGeo = new THREE.CylinderGeometry(r, r, w * 0.84, 28);
  tireGeo.rotateZ(Math.PI / 2);
  const tire = new THREE.Mesh(tireGeo, tireMat);
  tire.castShadow = true;
  group.add(tire);

  const sidewallGeo = new THREE.TorusGeometry(r * 0.84, r * 0.16, 10, 28);
  sidewallGeo.rotateY(Math.PI / 2);
  for (const sx of [-1, 1]) {
    const sw = new THREE.Mesh(sidewallGeo, tireMat);
    sw.position.x = sx * (w * 0.36);
    group.add(sw);
  }

  // Outer alloy lip ring (realistic low-profile tire sidewall!)
  const lipGeo = new THREE.TorusGeometry(r * 0.62, 0.022, 10, 28);
  lipGeo.rotateY(Math.PI / 2);
  const lip = new THREE.Mesh(lipGeo, rimMat);
  lip.position.x = w * 0.39;
  group.add(lip);

  // Dark inner barrel & ventilated brake rotor disc
  const barrelGeo = new THREE.CylinderGeometry(r * 0.61, r * 0.61, w * 0.78, 22);
  barrelGeo.rotateZ(Math.PI / 2);
  group.add(
    new THREE.Mesh(
      barrelGeo,
      new THREE.MeshStandardMaterial({ color: 0x0d1015, roughness: 0.55, metalness: 0.45 })
    )
  );

  const rotorGeo = new THREE.CylinderGeometry(r * 0.48, r * 0.48, 0.05, 22);
  rotorGeo.rotateZ(Math.PI / 2);
  const rotor = new THREE.Mesh(
    rotorGeo,
    new THREE.MeshStandardMaterial({ color: 0x8b949e, metalness: 0.88, roughness: 0.32 })
  );
  rotor.position.x = w * 0.18;
  group.add(rotor);

  // Performance brake caliper
  const calGeo = new THREE.BoxGeometry(0.11, r * 0.36, r * 0.24);
  const cal = new THREE.Mesh(calGeo, caliperMat);
  cal.position.set(w * 0.22, r * 0.1, r * 0.2);
  group.add(cal);

  // Sculpted spoke pattern unique per manufacturer
  const spokeCount =
    spec.wheelStyle === 'y-spoke'
      ? 10
      : spec.wheelStyle === 'mesh'
        ? 12
        : spec.wheelStyle === 'five-spoke'
          ? 5
          : spec.wheelStyle === 'aero-disc'
            ? 8
            : spec.wheelStyle === 'carbon-blade'
              ? 6
              : 7;

  const spokeGeo = new THREE.BoxGeometry(
    0.042,
    r * 0.56,
    spec.wheelStyle === 'aero-disc' ? 0.068 : 0.032
  );
  for (let i = 0; i < spokeCount; i++) {
    const angle = (i / spokeCount) * Math.PI * 2;
    const tilt =
      spec.wheelStyle === 'y-spoke' ? (i % 2 === 0 ? 0.22 : -0.22) : spec.wheelStyle === 'carbon-blade' ? 0.18 : 0;
    const pivot = new THREE.Group();
    pivot.rotation.x = angle;
    const spoke = new THREE.Mesh(spokeGeo, rimMat);
    spoke.position.set(w * 0.35, r * 0.3, 0);
    spoke.rotation.x = tilt;
    pivot.add(spoke);
    group.add(pivot);
  }

  // Center lock nut / emblem cap
  const nutGeo = new THREE.CylinderGeometry(0.068, 0.072, 0.09, 12);
  nutGeo.rotateZ(Math.PI / 2);
  const nut = new THREE.Mesh(nutGeo, caliperMat);
  nut.position.x = w * 0.35;
  group.add(nut);

  return group;
}

export function buildSupercarModel(
  spec: CarSpec,
  options: {
    isSoftwareGl?: boolean;
    includeHeadlightSpot?: boolean;
    reflections?: Partial<HdrReflectionSettings>;
  } = {}
): BuiltCarRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const hl = spec.length * 0.5;
  const hw = spec.width * 0.5;
  const beltY = spec.height * 0.58;

  const useCarRefl = options.reflections?.carBodyReflections !== false;
  const useGlassRefl = options.reflections?.glassReflections !== false;
  const envBase = options.reflections?.envReflections === false ? 0.25 : 1.0;

  const paintMaterial = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(spec.primaryColor),
    metalness: 0.62,
    roughness: 0.24,
    clearcoat: useCarRefl ? 0.95 : 0.2,
    clearcoatRoughness: useCarRefl ? 0.08 : 0.28,
    reflectivity: useCarRefl ? 0.9 : 0.35,
    envMapIntensity: useCarRefl ? 0.92 * envBase : 0.32,
  });

  const secondaryMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(spec.secondaryColor),
    metalness: 0.45,
    roughness: 0.44,
    envMapIntensity: 0.7 * envBase,
  });

  const carbonMat = new THREE.MeshStandardMaterial({
    color: 0x13161b,
    metalness: 0.48,
    roughness: 0.32,
    envMapIntensity: 0.8 * envBase,
  });

  const accentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(spec.accentColor),
    metalness: 0.7,
    roughness: 0.24,
  });

  const glassMaterial = new THREE.MeshPhysicalMaterial({
    color: 0x0a131f,
    metalness: 0.35,
    roughness: 0.05,
    clearcoat: useGlassRefl ? 1.0 : 0.1,
    clearcoatRoughness: 0.04,
    reflectivity: useGlassRefl ? 0.95 : 0.3,
    envMapIntensity: useGlassRefl ? 1.25 * envBase : 0.32,
  });

  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x14161a,
    roughness: 0.92,
    metalness: 0.04,
  });

  const rimMat = new THREE.MeshStandardMaterial({
    color: spec.id === 'koenigsegg' ? 0x2f3640 : 0x9aa4b2,
    metalness: 0.9,
    roughness: 0.2,
    envMapIntensity: 0.95 * envBase,
  });

  const caliperMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(spec.caliperColor),
    metalness: 0.6,
    roughness: 0.26,
  });

  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xeef6ff,
    emissiveIntensity: 2.35,
    roughness: 0.08,
  });

  const drlMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    emissive: 0xffe8b5,
    emissiveIntensity: 1.65,
    roughness: 0.08,
  });

  const brakeLightMat = new THREE.MeshStandardMaterial({
    color: 0x991b1b,
    emissive: 0xef4444,
    emissiveIntensity: 1.25,
    roughness: 0.16,
  });

  const reverseLightMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    emissive: 0xffffff,
    emissiveIntensity: 0.0,
    roughness: 0.14,
  });

  // 1. Smoothly lofted sculpted supercar body chassis (ZERO box/slab silhouette!)
  const hullGeo = buildLoftedGeometry(
    getBodyStations(spec),
    hl,
    hw,
    options.isSoftwareGl ? 22 : 30,
    options.isSoftwareGl ? 20 : 28,
    true
  );
  const hullMesh = new THREE.Mesh(hullGeo, paintMaterial);
  hullMesh.castShadow = true;
  hullMesh.receiveShadow = true;
  bodyGroup.add(hullMesh);

  // 2. Sculpted carbon aerodynamic side skirts
  for (const sx of [-1, 1]) {
    const skirtGeo = new THREE.BoxGeometry(0.18, 0.075, spec.length * 0.56);
    const skirt = new THREE.Mesh(skirtGeo, carbonMat);
    skirt.position.set(sx * (hw * 0.94), 0.18, -0.02);
    bodyGroup.add(skirt);

    // Side air intake scoop & colored aero blade
    const scoop = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 0.22, 0.88),
      carbonMat
    );
    scoop.position.set(sx * (hw * 0.92), 0.44, -0.26);
    scoop.rotation.y = sx * 0.06;
    bodyGroup.add(scoop);

    const blade = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.045, 0.7),
      spec.id === 'bugatti' ? accentMat : secondaryMat
    );
    blade.position.set(sx * (hw * 0.95), 0.3, -0.18);
    bodyGroup.add(blade);
  }

  // Recessed inner dark wheel well backing (strictly inside body shell)
  const wellGeo = new THREE.CylinderGeometry(spec.wheelRadius * 0.8, spec.wheelRadius * 0.8, 0.18, 16);
  wellGeo.rotateZ(Math.PI / 2);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const well = new THREE.Mesh(wellGeo, carbonMat);
      well.position.set(
        sx * (hw * 0.65),
        spec.wheelRadius * 0.88,
        sz * (spec.wheelBase * 0.5)
      );
      bodyGroup.add(well);
    }
  }

  // 3. Smoothly lofted curved glass cockpit greenhouse (no floating saucer cap!)
  const cabinGeo = buildLoftedGeometry(
    getCabinStations(spec),
    hl,
    hw,
    options.isSoftwareGl ? 14 : 18,
    options.isSoftwareGl ? 18 : 24,
    true
  );
  const cabinMesh = new THREE.Mesh(cabinGeo, glassMaterial);
  cabinMesh.castShadow = true;
  bodyGroup.add(cabinMesh);

  // Rear engine deck carbon louver slats for mid-engine hypercars
  if (spec.id === 'lamborghini' || spec.id === 'bugatti' || spec.id === 'koenigsegg') {
    for (let i = 0; i < 4; i++) {
      const slat = new THREE.Mesh(
        new THREE.BoxGeometry(spec.width * (0.44 - i * 0.02), 0.03, 0.12),
        carbonMat
      );
      slat.position.set(0, beltY + 0.16 - i * 0.03, -hl * 0.44 - i * 0.19);
      slat.rotation.x = -0.14;
      bodyGroup.add(slat);
    }
  }

  // Cracked windshield damage overlay
  const windGeo = new THREE.PlaneGeometry(spec.width * 0.58, 0.6);
  const crackMat = new THREE.MeshBasicMaterial({
    map: getCrackTex(),
    transparent: true,
    opacity: 0,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const crackOverlay = new THREE.Mesh(windGeo, crackMat);
  crackOverlay.position.set(0, beltY + 0.24, spec.length * 0.13);
  crackOverlay.rotation.x = -1.04;
  bodyGroup.add(crackOverlay);

  // Interior steering wheel visible through curved glass
  const steeringWheelMesh = new THREE.Group();
  steeringWheelMesh.add(new THREE.Mesh(new THREE.TorusGeometry(0.125, 0.02, 8, 16), carbonMat));
  steeringWheelMesh.position.set(-0.32, beltY + 0.12, spec.length * 0.05);
  steeringWheelMesh.rotation.x = -0.35;
  bodyGroup.add(steeringWheelMesh);

  // 4. Sculpted Bonnet / Hood accent group (lifts/deforms on frontal impact)
  const bonnetGroup = new THREE.Group();
  bonnetGroup.position.set(0, beltY - 0.04, spec.length * 0.22);

  if (spec.id === 'dodge') {
    const scoop = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.11, 0.68), carbonMat);
    scoop.position.set(0, 0.07, spec.length * 0.08);
    scoop.rotation.x = 0.08;
    bonnetGroup.add(scoop);
  }
  bodyGroup.add(bonnetGroup);

  // 5. Front aerodynamic splitter, sculpted grille & brand-signature fascia
  const frontBumperGroup = new THREE.Group();
  frontBumperGroup.position.set(0, 0.23, hl * 0.87);

  const splitterGeo = new THREE.BoxGeometry(spec.width * 0.76, 0.036, 0.2);
  const splitter = new THREE.Mesh(splitterGeo, carbonMat);
  splitter.position.set(0, -0.05, 0.04);
  frontBumperGroup.add(splitter);

  const intake = new THREE.Mesh(new THREE.BoxGeometry(spec.width * 0.58, 0.1, 0.12), carbonMat);
  intake.position.set(0, 0.02, 0.05);
  frontBumperGroup.add(intake);

  if (spec.id === 'bmw') {
    for (const sx of [-1, 1]) {
      const kidney = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.022, 8, 16), rimMat);
      kidney.scale.set(1.15, 0.88, 1);
      kidney.position.set(sx * 0.22, 0.11, 0.12);
      frontBumperGroup.add(kidney);
    }
  } else if (spec.id === 'bugatti') {
    const horseshoe = new THREE.Mesh(
      new THREE.TorusGeometry(0.2, 0.036, 10, 20, Math.PI),
      rimMat
    );
    horseshoe.position.set(0, -0.02, 0.12);
    frontBumperGroup.add(horseshoe);
  }
  bodyGroup.add(frontBumperGroup);

  // Front damage scuff marks
  const frontPanelMarks: THREE.Mesh[] = [];
  const markMat = new THREE.MeshStandardMaterial({
    color: 0x161618,
    roughness: 0.96,
    metalness: 0.08,
    transparent: true,
    opacity: 0,
  });
  for (const sx of [-1, 1]) {
    const mark = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.18, 0.56), markMat);
    mark.position.set(sx * (hw * 0.96), 0.42, spec.length * 0.28);
    bodyGroup.add(mark);
    frontPanelMarks.push(mark);
  }

  // 6. Sleek flush swept LED headlights & signature DRL blades positioned visibly on top of nose slope
  for (const sx of [-1, 1]) {
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.036, 0.28), carbonMat);
    housing.position.set(sx * (hw * 0.55), 0.542, hl * 0.818);
    housing.rotation.y = sx * -0.26;
    housing.rotation.x = 0.36;
    bodyGroup.add(housing);

    const lens = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.032, 0.25), headlightMat);
    lens.position.set(sx * (hw * 0.55), 0.55, hl * 0.822);
    lens.rotation.y = sx * -0.26;
    lens.rotation.x = 0.36;
    bodyGroup.add(lens);

    const drl = new THREE.Mesh(new THREE.BoxGeometry(0.33, 0.018, 0.26), drlMat);
    drl.position.set(sx * (hw * 0.55), 0.534, hl * 0.832);
    drl.rotation.y = sx * -0.26;
    drl.rotation.x = 0.36;
    bodyGroup.add(drl);
  }

  // 7. Sculpted rear fascia, glowing lightbars/taillights, reverse lights & diffuser
  const rearFascia = new THREE.Mesh(new THREE.BoxGeometry(spec.width * 0.8, 0.32, 0.14), carbonMat);
  rearFascia.position.set(0, 0.42, -hl * 0.97);
  bodyGroup.add(rearFascia);

  if (spec.id === 'bugatti' || spec.id === 'koenigsegg' || spec.id === 'dodge') {
    const tailBar = new THREE.Mesh(new THREE.BoxGeometry(spec.width * 0.78, 0.068, 0.075), brakeLightMat);
    tailBar.position.set(0, 0.52, -hl * 1.0);
    bodyGroup.add(tailBar);
  } else {
    for (const sx of [-1, 1]) {
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.078, 0.075), brakeLightMat);
      tl.position.set(sx * (hw * 0.58), 0.52, -hl * 1.0);
      tl.rotation.y = sx * 0.14;
      bodyGroup.add(tl);
    }
  }

  for (const sx of [-1, 1]) {
    const rev = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.04, 0.08), reverseLightMat);
    rev.position.set(sx * 0.22, 0.41, -hl * 1.0);
    bodyGroup.add(rev);
  }

  // Rear diffuser fins
  for (let i = -2; i <= 2; i++) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.17, 0.2), carbonMat);
    fin.position.set(i * 0.25, 0.24, -hl * 0.98);
    bodyGroup.add(fin);
  }

  // Aerodynamic side mirrors on slender stalks
  for (const sx of [-1, 1]) {
    const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.032, 0.055), carbonMat);
    stalk.position.set(sx * (hw * 0.88), beltY + 0.05, spec.length * 0.13);
    stalk.rotation.z = sx * 0.28;
    bodyGroup.add(stalk);

    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), paintMaterial);
    cap.scale.set(1.2, 0.58, 0.95);
    cap.position.set(sx * (hw * 0.98), beltY + 0.1, spec.length * 0.13);
    bodyGroup.add(cap);
  }

  // Quad exhaust tips + flame cones
  const exhaustFlames: THREE.Mesh[] = [];
  const exhaustXs =
    spec.id === 'lamborghini' || spec.id === 'bugatti'
      ? [-0.26, -0.09, 0.09, 0.26]
      : [-0.52, -0.36, 0.36, 0.52];
  const flameMat = new THREE.MeshBasicMaterial({
    color: spec.id === 'lamborghini' ? 0x60a5fa : 0xf97316,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  for (const ex of exhaustXs) {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.062, 0.18, 12), rimMat);
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(ex, 0.33, -hl - 0.02);
    bodyGroup.add(pipe);

    const innerPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.2, 10), carbonMat);
    innerPipe.rotation.x = Math.PI / 2;
    innerPipe.position.set(ex, 0.33, -hl - 0.025);
    bodyGroup.add(innerPipe);

    if (Math.abs(ex) > 0.2 || ex === -0.09) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.56, 8), flameMat.clone());
      cone.rotation.x = -Math.PI / 2;
      cone.position.set(ex, 0.33, -hl - 0.3);
      bodyGroup.add(cone);
      exhaustFlames.push(cone);
    }
  }

  // Sculpted active GT wing / swan-neck spoiler
  if (spec.id === 'koenigsegg' || spec.id === 'lamborghini' || spec.id === 'dodge' || spec.id === 'toyota') {
    const wingY = spec.id === 'koenigsegg' ? spec.height + 0.02 : beltY + 0.4;
    const wing = new THREE.Mesh(new THREE.BoxGeometry(spec.width * 0.96, 0.04, 0.34), carbonMat);
    wing.position.set(0, wingY, -hl + 0.1);
    wing.rotation.x = 0.14;
    wing.castShadow = true;
    bodyGroup.add(wing);

    for (const sx of [-1, 1]) {
      const endplate = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.17, 0.38), paintMaterial);
      endplate.position.set(sx * (hw * 0.96), wingY - 0.02, -hl + 0.1);
      bodyGroup.add(endplate);

      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.052, wingY - beltY + 0.06, 0.14), carbonMat);
      strut.position.set(sx * 0.44, beltY + (wingY - beltY) * 0.5, -hl + 0.16);
      bodyGroup.add(strut);
    }

    if (spec.id === 'koenigsegg') {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.36, 0.78), paintMaterial);
      fin.position.set(0, beltY + 0.36, -hl * 0.56);
      bodyGroup.add(fin);
    }
  }

  // 8. Working wheels with steering pivots
  const frontWheelPivots: THREE.Group[] = [];
  const wheelMeshes: THREE.Group[] = [];
  const trackHalf = hw * 0.92;
  const frontZ = spec.wheelBase * 0.5;
  const rearZ = -spec.wheelBase * 0.5;

  const positions = [
    { x: -trackHalf, z: frontZ, isFront: true },
    { x: trackHalf, z: frontZ, isFront: true },
    { x: -trackHalf, z: rearZ, isFront: false },
    { x: trackHalf, z: rearZ, isFront: false },
  ];

  for (const pos of positions) {
    const wheel = buildWheel(spec, rimMat, tireMat, caliperMat);
    if (pos.isFront) {
      const pivot = new THREE.Group();
      pivot.position.set(pos.x, spec.wheelRadius, pos.z);
      pivot.add(wheel);
      root.add(pivot);
      frontWheelPivots.push(pivot);
    } else {
      wheel.position.set(pos.x, spec.wheelRadius, pos.z);
      root.add(wheel);
    }
    wheelMeshes.push(wheel);
  }

  // 9. Grounded contact shadow disc
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(spec.width * 1.48, spec.length * 1.28),
    new THREE.MeshBasicMaterial({
      map: getContactShadowTex(),
      transparent: true,
      depthWrite: false,
      opacity: 0.76,
    })
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.03;
  root.add(shadowPlane);

  let headlightSpotL: THREE.SpotLight | null = null;
  if (options.includeHeadlightSpot && !options.isSoftwareGl) {
    headlightSpotL = new THREE.SpotLight(0xf8fbff, 3.0, 55, Math.PI / 5, 0.55, 1.4);
    headlightSpotL.position.set(0, 0.65, hl * 0.95);
    headlightSpotL.target.position.set(0, 0.1, spec.length + 18);
    bodyGroup.add(headlightSpotL);
    bodyGroup.add(headlightSpotL.target);
  }

  return {
    root,
    bodyGroup,
    frontWheelPivots,
    wheelMeshes,
    steeringWheelMesh,
    headlightMat,
    brakeLightMat,
    reverseLightMat,
    exhaustFlames,
    frontBumperGroup,
    bonnetGroup,
    frontPanelMarks,
    crackOverlay,
    paintMaterial,
    glassMaterial,
    headlightSpotL,
    dispose: () => {
      root.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry.dispose();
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

export function applyCarDamageVisuals(rig: BuiltCarRig, damage: DamageState): void {
  rig.frontBumperGroup.rotation.z = damage.frontBumper * 0.095;
  rig.frontBumperGroup.rotation.x = damage.frontBumper * 0.12;
  if (rig.frontBumperGroup.userData.baseZ === undefined) {
    rig.frontBumperGroup.userData.baseZ = rig.frontBumperGroup.position.z;
  }
  rig.frontBumperGroup.position.z =
    rig.frontBumperGroup.userData.baseZ - damage.frontBumper * 0.11;

  rig.bonnetGroup.rotation.x = -damage.bonnet * 0.22;
  for (const mark of rig.frontPanelMarks) {
    (mark.material as THREE.MeshStandardMaterial).opacity = damage.frontPanels * 0.85;
  }

  const crackMat = rig.crackOverlay.material as THREE.MeshBasicMaterial;
  crackMat.opacity =
    damage.windows > 0.22 ? Math.min(0.95, (damage.windows - 0.18) * 1.25) : 0;
}
