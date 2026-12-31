import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type { BuiltCarRig } from './carBuilder';
import { createContactShadowTexture, createCrackedGlassTexture } from './textures';
import type { CarSpec, HdrReflectionSettings } from './types';

const loader = new GLTFLoader();
const gltfCache = new Map<string, Promise<GLTF>>();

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

function loadGltfCached(url: string): Promise<GLTF> {
  let promise = gltfCache.get(url);
  if (!promise) {
    promise = new Promise<GLTF>((resolve, reject) => {
      loader.load(url, resolve, undefined, (err) => {
        gltfCache.delete(url);
        reject(err);
      });
    });
    gltfCache.set(url, promise);
  }
  return promise;
}

/**
 * Re-pivots an Object3D subtree around its exact bounding-box center so
 * wheel rotation (spin around X) and steering (yaw around Y) pivot true.
 */
function repivotAroundCenter(
  obj: THREE.Object3D,
  parentForPivot: THREE.Object3D
): THREE.Group {
  parentForPivot.updateMatrixWorld(true);
  obj.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(obj);
  const centerWorld = box.getCenter(new THREE.Vector3());
  const centerLocal = parentForPivot.worldToLocal(centerWorld.clone());

  const pivot = new THREE.Group();
  pivot.position.copy(centerLocal);
  parentForPivot.add(pivot);

  // Move object into pivot keeping its exact visual world transform
  pivot.attach(obj);
  return pivot;
}

/**
 * Loads an uploaded GLB supercar model, normalizes scale/orientation/grounding,
 * repairs missing/default PBR materials, attaches working shadows/lights/flames,
 * and returns a BuiltCarRig compatible with RacingEngine.
 */
export async function loadGlbCarModel(
  spec: CarSpec,
  options: {
    isSoftwareGl?: boolean;
    includeHeadlightSpot?: boolean;
    reflections?: Partial<HdrReflectionSettings>;
  } = {}
): Promise<BuiltCarRig> {
  if (!spec.glbUrl) {
    throw new Error(`No GLB URL configured for car: ${spec.id}`);
  }

  const gltf = await loadGltfCached(spec.glbUrl);
  const modelClone = gltf.scene.clone(true);

  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const useCarRefl = options.reflections?.carBodyReflections !== false;
  const useGlassRefl = options.reflections?.glassReflections !== false;
  const envBase = options.reflections?.envReflections === false ? 0.28 : 1.0;

  // Shared controllable light & glass/paint handles expected by RacingEngine
  const paintMaterial = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(spec.primaryColor),
    metalness: 0.72,
    roughness: 0.22,
    clearcoat: useCarRefl ? 1.0 : 0.2,
    clearcoatRoughness: useCarRefl ? 0.06 : 0.25,
    reflectivity: useCarRefl ? 0.95 : 0.35,
    envMapIntensity: useCarRefl ? 1.15 * envBase : 0.35,
  });

  const glassMaterial = new THREE.MeshPhysicalMaterial({
    color: 0x0a131f,
    metalness: 0.25,
    roughness: 0.04,
    transparent: true,
    opacity: 0.42,
    clearcoat: useGlassRefl ? 1.0 : 0.1,
    clearcoatRoughness: 0.03,
    reflectivity: useGlassRefl ? 0.98 : 0.3,
    envMapIntensity: useGlassRefl ? 1.45 * envBase : 0.35,
    depthWrite: false,
  });

  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xf4f9ff,
    emissiveIntensity: 2.2,
    roughness: 0.08,
    metalness: 0.1,
  });

  const brakeLightMat = new THREE.MeshStandardMaterial({
    color: 0x991b1b,
    emissive: 0xef4444,
    emissiveIntensity: 0.75,
    roughness: 0.16,
    metalness: 0.15,
  });

  const reverseLightMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    emissive: 0xffffff,
    emissiveIntensity: 0.0,
    roughness: 0.14,
  });

  const clonedMaterialsToDispose: THREE.Material[] = [
    paintMaterial,
    glassMaterial,
    headlightMat,
    brakeLightMat,
    reverseLightMat,
  ];
  const materialUpgradeCache = new Map<string, THREE.Material>();

  const upgradeMaterial = (srcMat: THREE.Material, meshName: string): THREE.Material => {
    const key = `${srcMat.uuid}_${/head_light|reverse_light|tail_light/i.test(meshName) ? meshName : 'std'}`;
    const existing = materialUpgradeCache.get(key);
    if (existing) return existing;

    const mName = (srcMat.name || '').toLowerCase();
    const oName = meshName.toLowerCase();
    const std = srcMat as THREE.MeshStandardMaterial;

    let out: THREE.Material;

    // 1. Repair explicitly missing texture material in Koenigsegg Agera GLB
    if (mName.includes('missing_text')) {
      out = new THREE.MeshStandardMaterial({
        color: 0x161b24,
        metalness: 0.65,
        roughness: 0.28,
        envMapIntensity: 0.9 * envBase,
      });
    }
    // 2. Dynamic glowing headlights (both GLBs)
    else if (
      oName.includes('head_light') ||
      (spec.id === 'lamborghini' && mName === 'material.008')
    ) {
      out = headlightMat;
    }
    // 3. Dynamic glowing brake/taillights
    else if (
      oName.includes('tail_light') ||
      (spec.id === 'lamborghini' && mName === 'material.009')
    ) {
      out = brakeLightMat;
    }
    // 4. Reverse light
    else if (oName.includes('reverse_light')) {
      out = reverseLightMat;
    }
    // 5. Clear / tinted automotive glass
    else if (
      mName.includes('glsass') ||
      mName.includes('glass_texture') ||
      (spec.id === 'lamborghini' && mName === 'material.004')
    ) {
      const glassClone = glassMaterial.clone();
      if (mName.includes('red_glass')) {
        glassClone.color.setHex(0x8a0c14);
        glassClone.opacity = 0.62;
      } else if (std.map) {
        glassClone.map = std.map;
        glassClone.opacity = 0.58;
      }
      out = glassClone;
    }
    // 6. Red taillight glass lens
    else if (mName.includes('red_glass')) {
      out = new THREE.MeshPhysicalMaterial({
        color: 0x991118,
        emissive: 0x55060a,
        emissiveIntensity: 0.6,
        metalness: 0.2,
        roughness: 0.08,
        transparent: true,
        opacity: 0.72,
        clearcoat: 1.0,
        envMapIntensity: 1.2 * envBase,
      });
    }
    // 7. Glossy carpaint with clearcoat reflection (preserving embedded base maps!)
    else if (
      mName.includes('carpaint') ||
      (spec.id === 'lamborghini' && (mName === 'material.003' || mName === 'material.012' || mName === 'material.029'))
    ) {
      const phys = new THREE.MeshPhysicalMaterial({
        color: std.map ? 0xffffff : std.color?.clone() || new THREE.Color(spec.primaryColor),
        map: std.map || null,
        normalMap: std.normalMap || null,
        roughnessMap: std.roughnessMap || null,
        metalnessMap: std.metalnessMap || null,
        metalness: spec.id === 'lamborghini' ? 0.58 : 0.45,
        roughness: 0.19,
        clearcoat: useCarRefl ? 1.0 : 0.25,
        clearcoatRoughness: useCarRefl ? 0.06 : 0.25,
        reflectivity: useCarRefl ? 0.96 : 0.35,
        envMapIntensity: useCarRefl ? 1.25 * envBase : 0.38,
      });
      // For Countach white/uncolored body parts keep crisp pearlescent tone that retains highlight detail
      if (spec.id === 'lamborghini' && !std.map && mName === 'material.012') {
        phys.color.setHex(0xe5e9f0);
      }
      out = phys;
    }
    // 8. Tires / rubber trim (realistic matte vulcanized rubber)
    else if (
      mName.includes('rubber') ||
      (spec.id === 'lamborghini' && (mName === 'material.011' || mName === 'material.020'))
    ) {
      const rub = std.clone();
      rub.roughness = 0.88;
      rub.metalness = 0.06;
      if (rub.color.r < 0.02 && rub.color.g < 0.02 && rub.color.b < 0.02) {
        rub.color.setHex(0x16181d);
      }
      out = rub;
    }
    // 9. Mirrors & chrome
    else if (mName.includes('chrome') || mName.includes('mirror')) {
      const chr = std.clone();
      chr.metalness = 0.96;
      chr.roughness = 0.08;
      chr.envMapIntensity = 1.45 * envBase;
      out = chr;
    }
    // 10. All other embedded textured materials (carbon, wheels, interior, logos, grilles)
    else {
      const cloned = std.clone();
      if (cloned.map) {
        cloned.map.anisotropy = 4;
      }
      cloned.envMapIntensity = Math.max(0.55, (std.envMapIntensity || 0.8) * envBase);
      if (mName.includes('wheel')) {
        cloned.metalness = Math.max(0.6, cloned.metalness || 0.6);
        cloned.roughness = Math.min(0.32, cloned.roughness || 0.25);
      }
      out = cloned;
    }

    if (
      out !== headlightMat &&
      out !== brakeLightMat &&
      out !== reverseLightMat &&
      out !== paintMaterial &&
      out !== glassMaterial
    ) {
      clonedMaterialsToDispose.push(out);
    }
    materialUpgradeCache.set(key, out);
    return out;
  };

  // Orient nose cleanly along +Z (away from chase camera toward START):
  // Lamborghini Countach binary faces -Z (needs Math.PI); Koenigsegg Agera faces +Z (needs 0).
  const orientWrap = new THREE.Group();
  orientWrap.rotation.y = spec.id === 'koenigsegg' ? 0 : Math.PI;
  orientWrap.add(modelClone);
  bodyGroup.add(orientWrap);

  // Measure raw bounds and normalize uniformly to spec.length, centered at X=0, Z=0, grounded Y=0
  orientWrap.updateMatrixWorld(true);
  const rawBox = new THREE.Box3().setFromObject(orientWrap);
  const rawSize = rawBox.getSize(new THREE.Vector3());
  const rawLen = Math.max(0.01, rawSize.z);
  const scaleFactor = spec.length / rawLen;
  orientWrap.scale.setScalar(scaleFactor);
  orientWrap.updateMatrixWorld(true);

  const scaledBox = new THREE.Box3().setFromObject(orientWrap);
  const scaledCenter = scaledBox.getCenter(new THREE.Vector3());
  orientWrap.position.set(-scaledCenter.x, -scaledBox.min.y, -scaledCenter.z);
  bodyGroup.updateMatrixWorld(true);

  // Enhance all materials and enable real shadow casting/receiving on opaque meshes
  const wheelCandidates: { lf?: THREE.Object3D; rf?: THREE.Object3D; lr?: THREE.Object3D; rr?: THREE.Object3D } = {};
  let steeringNode: THREE.Object3D | null = null;

  modelClone.traverse((obj) => {
    const nm = obj.name || '';
    if (nm === 'Wheel1A_LF') wheelCandidates.lf = obj;
    else if (nm === 'Wheel1A_RF') wheelCandidates.rf = obj;
    else if (nm === 'Wheel1A_LR') wheelCandidates.lr = obj;
    else if (nm === 'Wheel1A_RR') wheelCandidates.rr = obj;
    else if (nm.includes('steering_wheel') && !steeringNode && obj.children.length > 0) {
      steeringNode = obj;
    }

    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      if (Array.isArray(mesh.material)) {
        mesh.material = mesh.material.map((m) => upgradeMaterial(m, nm));
      } else if (mesh.material) {
        mesh.material = upgradeMaterial(mesh.material, nm);
      }

      const primaryMat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      const isTransparent = Boolean(primaryMat && primaryMat.transparent);
      mesh.castShadow = !isTransparent;
      mesh.receiveShadow = !isTransparent;
    }
  });

  // Wire working wheels & steering pivots for Koenigsegg Agera (real named Wheel1A_* nodes!)
  const frontWheelPivots: THREE.Group[] = [];
  const wheelMeshes: THREE.Group[] = [];
  const setupWheel = (node: THREE.Object3D | undefined, isFront: boolean) => {
    if (!node) return;
    if (isFront) {
      const steerPivot = repivotAroundCenter(node, bodyGroup);
      const spinPivot = new THREE.Group();
      steerPivot.add(spinPivot);
      spinPivot.attach(node);
      frontWheelPivots.push(steerPivot);
      wheelMeshes.push(spinPivot);
    } else {
      const spinPivot = repivotAroundCenter(node, bodyGroup);
      wheelMeshes.push(spinPivot);
    }
  };
  setupWheel(wheelCandidates.lf, true);
  setupWheel(wheelCandidates.rf, true);
  setupWheel(wheelCandidates.lr, false);
  setupWheel(wheelCandidates.rr, false);

  const steeringWheelMesh = new THREE.Group();
  if (steeringNode) {
    // Keep lightweight virtual handle if steering group is embedded deeply
    steeringWheelMesh.position.set(0, 0, 0);
  }

  // Final grounded bounds for accurate contact shadow, flames & headlight spotlight
  const finalBox = new THREE.Box3().setFromObject(bodyGroup);
  const finalSize = finalBox.getSize(new THREE.Vector3());
  const hw = finalSize.x * 0.5;
  const hl = finalSize.z * 0.5;

  // Grounded contact shadow disc (polygonOffset keeps it visibly planted above road ribbon on every preset)
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(finalSize.x * 1.48, finalSize.z * 1.28),
    new THREE.MeshBasicMaterial({
      map: getContactShadowTex(),
      transparent: true,
      depthWrite: false,
      opacity: 0.88,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    })
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.048;
  root.add(shadowPlane);

  // Subtle windshield crack overlay for collision progression
  const crackOverlay = new THREE.Mesh(
    new THREE.PlaneGeometry(finalSize.x * 0.52, 0.56),
    new THREE.MeshBasicMaterial({
      map: getCrackTex(),
      transparent: true,
      opacity: 0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    })
  );
  crackOverlay.position.set(0, finalSize.y * 0.72, hl * 0.25);
  crackOverlay.rotation.x = -1.02;
  bodyGroup.add(crackOverlay);

  // Exhaust flame cones positioned cleanly at rear diffuser
  const exhaustFlames: THREE.Mesh[] = [];
  const flameMat = new THREE.MeshBasicMaterial({
    color: spec.id === 'lamborghini' ? 0x60a5fa : 0xf97316,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  for (const ex of [-0.22, 0.22]) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.52, 8), flameMat.clone());
    cone.rotation.x = -Math.PI / 2;
    cone.position.set(ex, 0.34, -hl - 0.16);
    bodyGroup.add(cone);
    exhaustFlames.push(cone);
    clonedMaterialsToDispose.push(cone.material as THREE.Material);
  }

  // Headlight spotlight beam in race mode
  let headlightSpotL: THREE.SpotLight | null = null;
  if (options.includeHeadlightSpot && !options.isSoftwareGl) {
    headlightSpotL = new THREE.SpotLight(0xf8fbff, 3.2, 58, Math.PI / 5, 0.55, 1.4);
    headlightSpotL.position.set(0, 0.65, hl * 0.94);
    headlightSpotL.target.position.set(0, 0.1, finalSize.z + 18);
    bodyGroup.add(headlightSpotL);
    bodyGroup.add(headlightSpotL.target);
  }

  // Dummy damage deform anchors kept inside bodyGroup
  const frontBumperGroup = new THREE.Group();
  const bonnetGroup = new THREE.Group();
  frontBumperGroup.position.set(0, 0.25, hl * 0.85);
  bonnetGroup.position.set(0, 0.65, hl * 0.45);
  bodyGroup.add(frontBumperGroup);
  bodyGroup.add(bonnetGroup);

  const frontPanelMarks: THREE.Mesh[] = [];
  const markMat = new THREE.MeshStandardMaterial({
    color: 0x161618,
    roughness: 0.96,
    metalness: 0.08,
    transparent: true,
    opacity: 0,
  });
  for (const sx of [-1, 1]) {
    const mark = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.14, 0.44), markMat);
    mark.position.set(sx * (hw * 0.96), 0.42, hl * 0.5);
    bodyGroup.add(mark);
    frontPanelMarks.push(mark);
  }
  clonedMaterialsToDispose.push(markMat);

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
      // Dispose per-instance cloned materials & helper geometries, keep cached GLTF geometries/textures alive!
      clonedMaterialsToDispose.forEach((m) => m.dispose());
      shadowPlane.geometry.dispose();
      (shadowPlane.material as THREE.Material).dispose();
      crackOverlay.geometry.dispose();
      (crackOverlay.material as THREE.Material).dispose();
      exhaustFlames.forEach((f) => f.geometry.dispose());
      frontPanelMarks.forEach((m) => m.geometry.dispose());
    },
  };
}
