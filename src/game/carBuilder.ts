import * as THREE from 'three';
import { createContactShadowTexture, createCrackedGlassTexture } from './textures';
import type { CarSpec, DamageState } from './types';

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
  headlightSpotL: THREE.SpotLight | null;
  dispose: () => void;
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

/**
 * Low-slung sculpted LOWER chassis profile (beltline height only!) so the dark
 * glass cockpit greenhouse sits cleanly above it with unmistakable supercar proportions.
 */
function createLowerHullGeometry(spec: CarSpec): THREE.BufferGeometry {
  const s = new THREE.Shape();
  const hl = spec.length * 0.5;
  const belt = spec.height * 0.54;

  // Profile drawn in XY where +X = nose, +Y = up (rotated later so +Z = nose)
  s.moveTo(-hl, 0.22);
  s.lineTo(hl * 0.96, 0.2);
  s.lineTo(hl, 0.34);
  s.quadraticCurveTo(hl * 0.94, belt * 0.88, hl * 0.52, belt);
  s.lineTo(-hl * 0.62, belt + 0.04);
  s.lineTo(-hl, belt - 0.03);
  s.closePath();

  const width = spec.width * 0.86;
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: width,
    bevelEnabled: true,
    bevelThickness: 0.1,
    bevelSize: 0.06,
    bevelSegments: 3,
    curveSegments: 8,
  });
  geo.center();
  geo.rotateY(-Math.PI / 2);
  geo.computeBoundingBox();
  if (geo.boundingBox) {
    geo.translate(0, 0.22 - geo.boundingBox.min.y, 0);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Distinct upper cabin canopy silhouette per manufacturer (sits proudly above the lower hull).
 */
function createCabinGeometry(spec: CarSpec): THREE.BufferGeometry {
  const s = new THREE.Shape();
  const hl = spec.length * 0.5;
  const base = 0;
  const top = spec.height * 0.44;

  if (spec.id === 'lamborghini' || spec.id === 'koenigsegg') {
    // Aggressive teardrop hypercar canopy
    s.moveTo(-hl * 0.52, base);
    s.lineTo(hl * 0.36, base);
    s.lineTo(hl * 0.06, top);
    s.lineTo(-hl * 0.28, top * 0.95);
    s.closePath();
  } else if (spec.id === 'bugatti') {
    // Smooth rounded Chiron dome
    s.moveTo(-hl * 0.48, base);
    s.lineTo(hl * 0.34, base);
    s.quadraticCurveTo(hl * 0.16, top * 1.08, -hl * 0.14, top);
    s.quadraticCurveTo(-hl * 0.36, top * 0.92, -hl * 0.48, base);
    s.closePath();
  } else if (spec.id === 'bmw' || spec.id === 'dodge') {
    // Classic muscular GT / Viper coupe greenhouse
    s.moveTo(-hl * 0.5, base);
    s.lineTo(hl * 0.28, base);
    s.lineTo(hl * 0.04, top * 1.08);
    s.lineTo(-hl * 0.34, top * 1.04);
    s.closePath();
  } else {
    // Toyota GR Supra double-bubble rear fastback
    s.moveTo(-hl * 0.58, base);
    s.lineTo(hl * 0.26, base);
    s.lineTo(hl * 0.02, top * 1.04);
    s.lineTo(-hl * 0.32, top);
    s.closePath();
  }

  const width = spec.width * 0.66;
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: width,
    bevelEnabled: true,
    bevelThickness: 0.07,
    bevelSize: 0.04,
    bevelSegments: 2,
    curveSegments: 8,
  });
  geo.center();
  geo.rotateY(-Math.PI / 2);
  geo.computeBoundingBox();
  if (geo.boundingBox) {
    geo.translate(0, -geo.boundingBox.min.y, 0);
  }
  geo.computeVertexNormals();
  return geo;
}

function buildWheel(
  spec: CarSpec,
  rimMat: THREE.Material,
  tireMat: THREE.Material,
  caliperMat: THREE.Material
): THREE.Group {
  const r = spec.wheelRadius;
  const w = 0.34;
  const group = new THREE.Group();

  const tireGeo = new THREE.CylinderGeometry(r, r, w, 24);
  tireGeo.rotateZ(Math.PI / 2);
  const tire = new THREE.Mesh(tireGeo, tireMat);
  tire.castShadow = true;
  group.add(tire);

  const rimGeo = new THREE.CylinderGeometry(r * 0.72, r * 0.72, w + 0.015, 18);
  rimGeo.rotateZ(Math.PI / 2);
  const rim = new THREE.Mesh(rimGeo, rimMat);
  group.add(rim);

  const innerGeo = new THREE.CylinderGeometry(r * 0.6, r * 0.6, w + 0.025, 16);
  innerGeo.rotateZ(Math.PI / 2);
  const inner = new THREE.Mesh(
    innerGeo,
    new THREE.MeshStandardMaterial({ color: 0x101318, roughness: 0.65, metalness: 0.35 })
  );
  group.add(inner);

  const calGeo = new THREE.BoxGeometry(0.18, r * 0.44, r * 0.3);
  const cal = new THREE.Mesh(calGeo, caliperMat);
  cal.position.set(0.05, r * 0.14, r * 0.22);
  group.add(cal);

  const spokeCount =
    spec.wheelStyle === 'y-spoke'
      ? 5
      : spec.wheelStyle === 'mesh'
        ? 8
        : spec.wheelStyle === 'five-spoke'
          ? 5
          : spec.wheelStyle === 'aero-disc'
            ? 6
            : spec.wheelStyle === 'carbon-blade'
              ? 4
              : 6;

  const spokeGeo = new THREE.BoxGeometry(
    w + 0.04,
    r * 1.12,
    spec.wheelStyle === 'aero-disc' ? 0.09 : 0.048
  );
  for (let i = 0; i < spokeCount; i++) {
    const spoke = new THREE.Mesh(spokeGeo, rimMat);
    spoke.rotation.x = (i / spokeCount) * Math.PI * 2;
    group.add(spoke);
  }

  const nutGeo = new THREE.CylinderGeometry(0.068, 0.068, w + 0.055, 8);
  nutGeo.rotateZ(Math.PI / 2);
  const nut = new THREE.Mesh(nutGeo, caliperMat);
  group.add(nut);

  return group;
}

export function buildSupercarModel(
  spec: CarSpec,
  options: { isSoftwareGl?: boolean; includeHeadlightSpot?: boolean } = {}
): BuiltCarRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const hl = spec.length * 0.5;
  const hw = spec.width * 0.5;
  const beltY = spec.height * 0.56;

  const paintMaterial = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(spec.primaryColor),
    metalness: 0.72,
    roughness: 0.22,
    clearcoat: 1.0,
    clearcoatRoughness: 0.07,
    envMapIntensity: 1.15,
  });

  const secondaryMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(spec.secondaryColor),
    metalness: 0.38,
    roughness: 0.52,
  });

  const carbonMat = new THREE.MeshStandardMaterial({
    color: 0x13161b,
    metalness: 0.45,
    roughness: 0.36,
  });

  const accentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(spec.accentColor),
    metalness: 0.65,
    roughness: 0.28,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0c131c,
    metalness: 0.42,
    roughness: 0.05,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    envMapIntensity: 1.6,
  });

  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x121417,
    roughness: 0.92,
    metalness: 0.05,
  });

  const rimMat = new THREE.MeshStandardMaterial({
    color: spec.id === 'koenigsegg' ? 0x333942 : 0xdbe4ee,
    metalness: 0.92,
    roughness: 0.16,
  });

  const caliperMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(spec.caliperColor),
    metalness: 0.55,
    roughness: 0.3,
  });

  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xeaf4ff,
    emissiveIntensity: 2.2,
    roughness: 0.1,
  });

  const drlMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    emissive: 0xffe8b5,
    emissiveIntensity: 1.6,
    roughness: 0.1,
  });

  const brakeLightMat = new THREE.MeshStandardMaterial({
    color: 0x991b1b,
    emissive: 0xef4444,
    emissiveIntensity: 1.15,
    roughness: 0.18,
  });

  const reverseLightMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    emissive: 0xffffff,
    emissiveIntensity: 0.0,
    roughness: 0.15,
  });

  // 1. Sculpted LOWER body chassis (stops cleanly at beltline!)
  const hullGeo = createLowerHullGeometry(spec);
  const hullMesh = new THREE.Mesh(hullGeo, paintMaterial);
  hullMesh.castShadow = true;
  hullMesh.receiveShadow = true;
  bodyGroup.add(hullMesh);

  // 2. Dark carbon lower side skirts & ground aero skirt
  const skirtGeo = new THREE.BoxGeometry(spec.width * 1.02, 0.1, spec.length * 0.8);
  const skirts = new THREE.Mesh(skirtGeo, carbonMat);
  skirts.position.set(0, 0.22, 0);
  bodyGroup.add(skirts);

  // Side aero intake ducts (gives instant hypercar depth!)
  for (const sx of [-1, 1]) {
    const intake = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 0.24, 1.05),
      carbonMat
    );
    intake.position.set(sx * (hw * 0.94), 0.44, -0.25);
    bodyGroup.add(intake);

    // Subtle colored aero blade
    const blade = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.05, 0.72),
      spec.id === 'bugatti' ? accentMat : secondaryMat
    );
    blade.position.set(sx * (hw * 0.96), 0.31, -0.18);
    bodyGroup.add(blade);
  }

  // 3. Flared sculpted wheel-arch haunches + dark wheel well contrast
  const archGeo = new THREE.BoxGeometry(0.24, 0.38, 0.98);
  const wellGeo = new THREE.CylinderGeometry(spec.wheelRadius + 0.06, spec.wheelRadius + 0.06, 0.4, 16);
  wellGeo.rotateZ(Math.PI / 2);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const arch = new THREE.Mesh(archGeo, paintMaterial);
      arch.position.set(
        sx * (hw * 0.86),
        spec.wheelRadius + 0.24,
        sz * (spec.wheelBase * 0.5)
      );
      arch.castShadow = true;
      bodyGroup.add(arch);

      const well = new THREE.Mesh(wellGeo, carbonMat);
      well.position.set(
        sx * (hw * 0.79),
        spec.wheelRadius + 0.03,
        sz * (spec.wheelBase * 0.5)
      );
      bodyGroup.add(well);
    }
  }

  // 4. PROUD DARK GLASS COCKPIT CANOPY (sits above lower hull so glass gleams unmistakably!)
  const cabinGeo = createCabinGeometry(spec);
  const cabin = new THREE.Mesh(cabinGeo, glassMat);
  cabin.position.set(0, beltY + 0.06, -spec.length * 0.05);
  cabin.castShadow = true;
  bodyGroup.add(cabin);

  // Painted roof cap panel atop the glass greenhouse
  const roofCap = new THREE.Mesh(
    new THREE.BoxGeometry(spec.width * 0.56, 0.05, spec.length * 0.2),
    spec.id === 'koenigsegg' || spec.id === 'lamborghini' ? carbonMat : paintMaterial
  );
  roofCap.position.set(0, spec.height * 0.98, -spec.length * 0.09);
  bodyGroup.add(roofCap);

  // Rear engine deck louver slats
  for (let i = 0; i < 4; i++) {
    const slat = new THREE.Mesh(
      new THREE.BoxGeometry(spec.width * 0.46, 0.04, 0.14),
      carbonMat
    );
    slat.position.set(0, beltY + 0.14 - i * 0.02, -hl * 0.44 - i * 0.2);
    slat.rotation.x = -0.14;
    bodyGroup.add(slat);
  }

  // Cracked windshield damage overlay placed directly in front of cabin glass
  const windGeo = new THREE.PlaneGeometry(spec.width * 0.62, 0.64);
  const crackMat = new THREE.MeshBasicMaterial({
    map: getCrackTex(),
    transparent: true,
    opacity: 0,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const crackOverlay = new THREE.Mesh(windGeo, crackMat);
  crackOverlay.position.set(0, beltY + 0.27, spec.length * 0.14);
  crackOverlay.rotation.x = -1.04;
  bodyGroup.add(crackOverlay);

  // 5. Interior steering wheel (rotates with steering angle)
  const steeringWheelMesh = new THREE.Group();
  steeringWheelMesh.add(new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.022, 8, 16), carbonMat));
  steeringWheelMesh.position.set(-0.32, beltY + 0.14, spec.length * 0.06);
  steeringWheelMesh.rotation.x = -0.35;
  bodyGroup.add(steeringWheelMesh);

  // 6. Bonnet / Hood group (lifts/deforms on frontal collisions)
  const bonnetGroup = new THREE.Group();
  bonnetGroup.position.set(0, beltY + 0.03, spec.length * 0.19);
  const bonnetMesh = new THREE.Mesh(
    new THREE.BoxGeometry(spec.width * 0.64, 0.05, spec.length * 0.26),
    paintMaterial
  );
  bonnetMesh.position.set(0, -0.02, spec.length * 0.12);
  bonnetMesh.rotation.x = 0.13;
  bonnetGroup.add(bonnetMesh);

  if (spec.id === 'dodge') {
    const scoop = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.14, 0.66), carbonMat);
    scoop.position.set(0, 0.07, spec.length * 0.11);
    bonnetGroup.add(scoop);
  }
  if (spec.id === 'dodge' || spec.id === 'toyota' || spec.id === 'lamborghini') {
    const stripe = new THREE.Mesh(
      new THREE.BoxGeometry(spec.id === 'lamborghini' ? 0.14 : 0.28, 0.058, spec.length * 0.26),
      spec.id === 'lamborghini' ? carbonMat : spec.id === 'dodge' ? carbonMat : accentMat
    );
    stripe.position.set(0, -0.015, spec.length * 0.12);
    stripe.rotation.x = 0.13;
    bonnetGroup.add(stripe);
  }
  bodyGroup.add(bonnetGroup);

  // 7. Front bumper, protruding carbon splitter & air intake grilles
  const frontBumperGroup = new THREE.Group();
  frontBumperGroup.position.set(0, 0.3, hl + 0.02);
  const splitter = new THREE.Mesh(
    new THREE.BoxGeometry(spec.width * 1.0, 0.06, 0.36),
    carbonMat
  );
  splitter.position.set(0, -0.1, 0.06);
  frontBumperGroup.add(splitter);

  const frontIntake = new THREE.Mesh(
    new THREE.BoxGeometry(spec.width * 0.78, 0.18, 0.14),
    carbonMat
  );
  frontIntake.position.set(0, 0.02, 0.03);
  frontBumperGroup.add(frontIntake);

  if (spec.id === 'bmw') {
    for (const sx of [-1, 1]) {
      const kidney = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.2, 0.08), rimMat);
      kidney.position.set(sx * 0.22, 0.08, 0.07);
      frontBumperGroup.add(kidney);
    }
  } else if (spec.id === 'bugatti') {
    const horseshoe = new THREE.Mesh(
      new THREE.TorusGeometry(0.21, 0.04, 8, 18, Math.PI),
      rimMat
    );
    horseshoe.position.set(0, -0.02, 0.08);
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
    const mark = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.2, 0.62), markMat);
    mark.position.set(sx * (hw * 0.98), 0.44, spec.length * 0.3);
    bodyGroup.add(mark);
    frontPanelMarks.push(mark);
  }

  // 8. Sharp EXPOSED Headlights (clearly visible on front nose!)
  for (const sx of [-1, 1]) {
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.09, 0.28), carbonMat);
    housing.position.set(sx * (hw * 0.66), 0.5, hl * 0.88);
    housing.rotation.y = sx * -0.18;
    housing.rotation.x = 0.2;
    bodyGroup.add(housing);

    const lens = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.06, 0.12), headlightMat);
    lens.position.set(sx * (hw * 0.66), 0.51, hl * 0.96);
    lens.rotation.y = sx * -0.18;
    bodyGroup.add(lens);

    const drl = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.025, 0.14), drlMat);
    drl.position.set(sx * (hw * 0.66), 0.47, hl * 0.97);
    drl.rotation.y = sx * -0.18;
    bodyGroup.add(drl);
  }

  // 9. EXPOSED Rear Fascia: dark rear grille, glowing brake taillights, reverse lights & diffuser
  const rearFascia = new THREE.Mesh(
    new THREE.BoxGeometry(spec.width * 0.92, 0.36, 0.12),
    carbonMat
  );
  rearFascia.position.set(0, 0.46, -hl - 0.04);
  bodyGroup.add(rearFascia);

  if (spec.id === 'bugatti' || spec.id === 'koenigsegg') {
    const tailBar = new THREE.Mesh(
      new THREE.BoxGeometry(spec.width * 0.84, 0.075, 0.08),
      brakeLightMat
    );
    tailBar.position.set(0, 0.56, -hl - 0.085);
    bodyGroup.add(tailBar);
  } else {
    for (const sx of [-1, 1]) {
      const tl = new THREE.Mesh(
        new THREE.BoxGeometry(0.48, 0.095, 0.08),
        brakeLightMat
      );
      tl.position.set(sx * (hw * 0.62), 0.55, -hl - 0.085);
      bodyGroup.add(tl);
    }
  }

  for (const sx of [-1, 1]) {
    const rev = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.045, 0.08),
      reverseLightMat
    );
    rev.position.set(sx * 0.24, 0.43, -hl - 0.088);
    bodyGroup.add(rev);
  }

  // Rear diffuser fins
  for (let i = -2; i <= 2; i++) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.18, 0.18), carbonMat);
    fin.position.set(i * 0.28, 0.26, -hl - 0.07);
    bodyGroup.add(fin);
  }

  // Side mirrors
  for (const sx of [-1, 1]) {
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.09, 0.16), paintMaterial);
    mirror.position.set(sx * (hw * 0.96), beltY + 0.1, spec.length * 0.12);
    bodyGroup.add(mirror);
  }

  // Quad exhaust pipes & flame cones
  const exhaustFlames: THREE.Mesh[] = [];
  const exhaustXs =
    spec.id === 'lamborghini' || spec.id === 'bugatti'
      ? [-0.28, -0.1, 0.1, 0.28]
      : [-0.56, -0.4, 0.4, 0.56];
  const flameMat = new THREE.MeshBasicMaterial({
    color: spec.id === 'lamborghini' ? 0x60a5fa : 0xf97316,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  for (const ex of exhaustXs) {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.065, 0.18, 12), rimMat);
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(ex, 0.34, -hl - 0.1);
    bodyGroup.add(pipe);

    const innerPipe = new THREE.Mesh(
      new THREE.CylinderGeometry(0.044, 0.044, 0.2, 10),
      carbonMat
    );
    innerPipe.rotation.x = Math.PI / 2;
    innerPipe.position.set(ex, 0.34, -hl - 0.105);
    bodyGroup.add(innerPipe);

    if (Math.abs(ex) > 0.2 || ex === -0.1) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.6, 8), flameMat.clone());
      cone.rotation.x = -Math.PI / 2;
      cone.position.set(ex, 0.34, -hl - 0.38);
      bodyGroup.add(cone);
      exhaustFlames.push(cone);
    }
  }

  // Exposed rear GT wing mounted on twin struts
  if (spec.id === 'koenigsegg' || spec.id === 'lamborghini' || spec.id === 'dodge' || spec.id === 'toyota') {
    const wingY = spec.id === 'koenigsegg' ? spec.height + 0.04 : beltY + 0.42;
    const wing = new THREE.Mesh(
      new THREE.BoxGeometry(spec.width * 1.0, 0.045, 0.36),
      carbonMat
    );
    wing.position.set(0, wingY, -hl + 0.06);
    wing.rotation.x = 0.14;
    wing.castShadow = true;
    bodyGroup.add(wing);

    for (const sx of [-1, 1]) {
      const endplate = new THREE.Mesh(
        new THREE.BoxGeometry(0.04, 0.18, 0.4),
        paintMaterial
      );
      endplate.position.set(sx * (hw * 1.0), wingY - 0.02, -hl + 0.06);
      bodyGroup.add(endplate);

      const strut = new THREE.Mesh(
        new THREE.BoxGeometry(0.06, wingY - beltY + 0.05, 0.16),
        carbonMat
      );
      strut.position.set(sx * 0.46, beltY + (wingY - beltY) * 0.5, -hl + 0.12);
      bodyGroup.add(strut);
    }

    if (spec.id === 'koenigsegg') {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.38, 0.8), paintMaterial);
      fin.position.set(0, beltY + 0.36, -hl * 0.56);
      bodyGroup.add(fin);
    }
  }

  // 10. Four working wheels with front steering pivots
  const frontWheelPivots: THREE.Group[] = [];
  const wheelMeshes: THREE.Group[] = [];
  const trackHalf = hw * 0.94;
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

  // 11. Grounded contact shadow disc
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(spec.width * 1.48, spec.length * 1.28),
    new THREE.MeshBasicMaterial({
      map: getContactShadowTex(),
      transparent: true,
      depthWrite: false,
      opacity: 0.78,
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
