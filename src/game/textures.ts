import * as THREE from 'three';
import type { MapId } from './types';

function makeCanvas(
  w: number,
  h: number,
  willReadFrequently = false
): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', willReadFrequently ? { willReadFrequently: true } : undefined)!;
  return [canvas, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  opts: {
    srgb?: boolean;
    repeatX?: number;
    repeatY?: number;
    anisotropy?: number;
    clamp?: boolean;
    mapping?: THREE.Mapping;
  } = {}
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = opts.clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.wrapT = opts.clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  if (opts.repeatX !== undefined || opts.repeatY !== undefined) {
    tex.repeat.set(opts.repeatX ?? 1, opts.repeatY ?? 1);
  }
  if (opts.mapping !== undefined) {
    tex.mapping = opts.mapping;
  }
  tex.colorSpace = opts.srgb === false ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  tex.anisotropy = opts.anisotropy ?? 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Fast tileable integer hash & 2D fractal value noise for photorealistic PBR maps.
 */
function hash2(x: number, y: number, period: number, seed: number): number {
  const px = ((x % period) + period) % period;
  const py = ((y % period) + period) % period;
  let n = (px * 374761393 + py * 668265263 + seed * 1442695041) | 0;
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function tileableValueNoise(u: number, v: number, freq: number, seed: number): number {
  const x = u * freq;
  const y = v * freq;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const n00 = hash2(x0, y0, freq, seed);
  const n10 = hash2(x0 + 1, y0, freq, seed);
  const n01 = hash2(x0, y0 + 1, freq, seed);
  const n11 = hash2(x0 + 1, y0 + 1, freq, seed);
  const nx0 = n00 + (n10 - n00) * sx;
  const nx1 = n01 + (n11 - n01) * sx;
  return nx0 + (nx1 - nx0) * sy;
}

function fbmTileable(u: number, v: number, baseFreq: number, octaves: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let freq = baseFreq;
  for (let i = 0; i < octaves; i++) {
    sum += tileableValueNoise(u, v, freq, seed + i * 31) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}

/**
 * Converts a grayscale height canvas into a true tangent-space RGB normal map canvas.
 */
function heightToNormalCanvas(heightCanvas: HTMLCanvasElement, strength = 2.4): HTMLCanvasElement {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const hctx = heightCanvas.getContext('2d', { willReadFrequently: true })!;
  const src = hctx.getImageData(0, 0, w, h).data;
  const [nc, nctx] = makeCanvas(w, h);
  const dst = nctx.createImageData(w, h);

  const sample = (x: number, y: number): number => {
    const px = ((x % w) + w) % w;
    const py = ((y % h) + h) % h;
    return src[(py * w + px) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1.0;
      const invLen = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);

      const idx = (y * w + x) * 4;
      dst.data[idx] = Math.max(0, Math.min(255, Math.round((-dx * invLen * 0.5 + 0.5) * 255)));
      dst.data[idx + 1] = Math.max(0, Math.min(255, Math.round((-dy * invLen * 0.5 + 0.5) * 255)));
      dst.data[idx + 2] = Math.max(0, Math.min(255, Math.round((dz * invLen * 0.5 + 0.5) * 255)));
      dst.data[idx + 3] = 255;
    }
  }
  nctx.putImageData(dst, 0, 0);
  return nc;
}

function buildAoCanvasFromHeight(heightCanvas: HTMLCanvasElement, intensity = 0.65): HTMLCanvasElement {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const hctx = heightCanvas.getContext('2d', { willReadFrequently: true })!;
  const src = hctx.getImageData(0, 0, w, h).data;
  const [ac, actx] = makeCanvas(w, h);
  const dst = actx.createImageData(w, h);
  for (let i = 0; i < w * h; i++) {
    const hv = src[i * 4] / 255;
    // Depressed crevices darken subtly for rich contact ambient occlusion
    const ao = Math.max(0.45, Math.min(1.0, 1.0 - (1.0 - hv) * intensity));
    const v = Math.round(ao * 255);
    dst.data[i * 4] = v;
    dst.data[i * 4 + 1] = v;
    dst.data[i * 4 + 2] = v;
    dst.data[i * 4 + 3] = 255;
  }
  actx.putImageData(dst, 0, 0);
  return ac;
}

export interface PbrTextureSet {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  aoMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
}

/**
 * Generates a realistic tileable procedural PBR road texture suite
 * (albedo + tangent-space normal + roughness + crevice AO + bump).
 */
export function createRoadTexture(
  mapId: MapId,
  anisotropy: number,
  size: 256 | 512 | 1024 = 512
): PbrTextureSet {
  const s = Math.min(512, size); // keep mobile memory crisp & fast
  const [c, ctx] = makeCanvas(s, s);
  const [rc, rctx] = makeCanvas(s, s);
  const [bc, bctx] = makeCanvas(s, s, true);

  const img = ctx.createImageData(s, s);
  const rImg = rctx.createImageData(s, s);
  const bImg = bctx.createImageData(s, s);

  for (let y = 0; y < s; y++) {
    const v = y / s;
    for (let x = 0; x < s; x++) {
      const u = x / s;
      const macro = fbmTileable(u, v, 6, 3, 17);
      const micro = fbmTileable(u, v, 24, 2, 53);
      const grit = hash2(x, y, s, 91);
      const idx = (y * s + x) * 4;

      // Distance from lane ruts (tire wear strips)
      const rutL = Math.exp(-Math.pow((u - 0.28) / 0.08, 2));
      const rutR = Math.exp(-Math.pow((u - 0.72) / 0.08, 2));
      const rut = Math.max(rutL, rutR);

      let rr = 40;
      let gg = 44;
      let bb = 50;
      let rough = 0.84;
      let hVal = 0.5;

      if (mapId === 'zigzag-drag' || mapId === 'coastal-city') {
        const base = mapId === 'coastal-city' ? 40 : 34;
        const agg = (micro - 0.5) * 26 + (grit - 0.5) * 14 + (macro - 0.5) * 18;
        const dampPatch = mapId === 'zigzag-drag' ? Math.max(0, macro - 0.6) * 0.8 : 0;
        const shade = Math.max(14, Math.min(110, base + agg - rut * 12 - dampPatch * 14));
        rr = shade;
        gg = shade + 2;
        bb = shade + (mapId === 'coastal-city' ? 7 : 4);
        rough = Math.max(0.28, Math.min(0.95, 0.82 - rut * 0.22 - dampPatch * 0.45 + (grit - 0.5) * 0.14));
        hVal = 0.5 + (micro - 0.5) * 0.35 + (grit - 0.5) * 0.25 - rut * 0.08;
      } else if (mapId === 'desert-drift') {
        const sand = 136 + (macro - 0.5) * 38 + (micro - 0.5) * 26 + (grit - 0.5) * 14;
        const edgeDust = Math.pow(Math.max(0, Math.abs(u - 0.5) * 2 - 0.58) / 0.42, 1.5);
        rr = sand + edgeDust * 42 - rut * 22;
        gg = sand * 0.78 + edgeDust * 34 - rut * 18;
        bb = sand * 0.54 + edgeDust * 22 - rut * 12;
        rough = Math.max(0.58, Math.min(0.98, 0.92 - rut * 0.18 + (grit - 0.5) * 0.08));
        hVal = 0.5 + (macro - 0.5) * 0.3 + (micro - 0.5) * 0.35 + (grit - 0.5) * 0.2;
      } else if (mapId === 'open-nature') {
        // Rich sunlit dirt country track with gravel pebbles & subtle damp ruts
        const dirt = 104 + (macro - 0.5) * 36 + (micro - 0.5) * 28 + (grit - 0.5) * 16;
        const verge = Math.pow(Math.max(0, Math.abs(u - 0.5) * 2 - 0.62) / 0.38, 1.4);
        const damp = Math.max(0, macro - 0.56) * rut;
        rr = dirt * (1 - verge) + 56 * verge - rut * 18 - damp * 22;
        gg = dirt * 0.79 * (1 - verge) + 92 * verge - rut * 15 - damp * 18;
        bb = dirt * 0.56 * (1 - verge) + 38 * verge - rut * 10 - damp * 14;
        rough = Math.max(0.22, Math.min(0.96, 0.88 - rut * 0.24 - damp * 0.5 + (grit - 0.5) * 0.1));
        hVal = 0.5 + (macro - 0.5) * 0.34 + (micro - 0.5) * 0.38 - rut * 0.12;
      } else {
        // Green Monsoon wet glistening dark mud & asphalt-like slick ruts
        const mud = 68 + (macro - 0.5) * 28 + (micro - 0.5) * 22 + (grit - 0.5) * 12;
        const wetSpot = Math.max(0, (macro - 0.48) * 1.8);
        const mossEdge = Math.pow(Math.max(0, Math.abs(u - 0.5) * 2 - 0.7) / 0.3, 1.3);
        rr = mud * (1 - mossEdge) + 34 * mossEdge - wetSpot * 18;
        gg = mud * 0.78 * (1 - mossEdge) + 64 * mossEdge - wetSpot * 15;
        bb = mud * 0.56 * (1 - mossEdge) + 30 * mossEdge - wetSpot * 10;
        rough = Math.max(0.09, Math.min(0.9, 0.65 - rut * 0.32 - wetSpot * 0.42));
        hVal = 0.5 + (macro - 0.5) * 0.35 + (micro - 0.5) * 0.3 - rut * 0.14;
      }

      img.data[idx] = Math.max(0, Math.min(255, Math.round(rr)));
      img.data[idx + 1] = Math.max(0, Math.min(255, Math.round(gg)));
      img.data[idx + 2] = Math.max(0, Math.min(255, Math.round(bb)));
      img.data[idx + 3] = 255;

      const rv = Math.max(0, Math.min(255, Math.round(rough * 255)));
      rImg.data[idx] = rv;
      rImg.data[idx + 1] = rv;
      rImg.data[idx + 2] = rv;
      rImg.data[idx + 3] = 255;

      const hv = Math.max(0, Math.min(255, Math.round(hVal * 255)));
      bImg.data[idx] = hv;
      bImg.data[idx + 1] = hv;
      bImg.data[idx + 2] = hv;
      bImg.data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  rctx.putImageData(rImg, 0, 0);
  bctx.putImageData(bImg, 0, 0);

  // Crisp road markings overlay
  if (mapId === 'zigzag-drag') {
    for (let y = 0; y < s; y += s / 8) {
      const amber = Math.round(y / (s / 8)) % 2 === 0;
      ctx.fillStyle = amber ? '#d97706' : '#d5dbe3';
      ctx.fillRect(0, y, s * 0.032, s / 8);
      ctx.fillRect(s * 0.968, y, s * 0.032, s / 8);
    }
    ctx.fillStyle = 'rgba(235, 238, 244, 0.85)';
    ctx.fillRect(s * 0.058, 0, s * 0.015, s);
    ctx.fillRect(s * 0.927, 0, s * 0.015, s);
    ctx.fillStyle = 'rgba(245, 178, 48, 0.9)';
    for (let y = s * 0.03; y < s; y += s * 0.19) {
      ctx.fillRect(s * 0.488, y, s * 0.024, s * 0.105);
    }
  } else if (mapId === 'coastal-city') {
    ctx.fillStyle = '#8b96a5';
    ctx.fillRect(0, 0, s * 0.026, s);
    ctx.fillRect(s * 0.974, 0, s * 0.026, s);
    ctx.fillStyle = 'rgba(241, 245, 249, 0.9)';
    ctx.fillRect(s * 0.046, 0, s * 0.013, s);
    ctx.fillRect(s * 0.941, 0, s * 0.013, s);
    ctx.fillStyle = 'rgba(241, 245, 249, 0.65)';
    for (let y = s * 0.025; y < s; y += s * 0.165) {
      ctx.fillRect(s * 0.27, y, s * 0.012, s * 0.082);
      ctx.fillRect(s * 0.718, y, s * 0.012, s * 0.082);
    }
    ctx.fillStyle = '#eab308';
    ctx.fillRect(s * 0.482, 0, s * 0.012, s);
    ctx.fillRect(s * 0.506, 0, s * 0.012, s);
  } else if (mapId === 'desert-drift') {
    ctx.fillStyle = 'rgba(255, 224, 178, 0.42)';
    for (let y = s * 0.04; y < s; y += s * 0.2) {
      ctx.fillRect(s * 0.492, y, s * 0.016, s * 0.085);
    }
  }

  const nc = heightToNormalCanvas(bc, mapId === 'desert-drift' || mapId === 'open-nature' ? 3.2 : 2.1);
  const ac = buildAoCanvasFromHeight(bc, 0.52);

  return {
    map: finalizeTexture(c, { srgb: true, anisotropy }),
    normalMap: finalizeTexture(nc, { srgb: false, anisotropy }),
    roughnessMap: finalizeTexture(rc, { srgb: false, anisotropy }),
    aoMap: finalizeTexture(ac, { srgb: false, anisotropy }),
    bumpMap: finalizeTexture(bc, { srgb: false, anisotropy }),
  };
}

/**
 * Generates realistic tileable terrain PBR sets with multi-octave fBM value noise,
 * normal maps, roughness variation, and subtle crevice ambient occlusion.
 */
export function createTerrainTexture(
  mapId: MapId,
  anisotropy: number,
  variant: 'main' | 'beach' | 'city-block' = 'main',
  size: 256 | 512 | 1024 = 256
): PbrTextureSet {
  const s = Math.min(512, size);
  const [c, ctx] = makeCanvas(s, s);
  const [rc, rctx] = makeCanvas(s, s);
  const [bc, bctx] = makeCanvas(s, s, true);

  const img = ctx.createImageData(s, s);
  const rImg = rctx.createImageData(s, s);
  const bImg = bctx.createImageData(s, s);

  for (let y = 0; y < s; y++) {
    const v = y / s;
    for (let x = 0; x < s; x++) {
      const u = x / s;
      const macro = fbmTileable(u, v, 5, 3, 29);
      const mid = fbmTileable(u, v, 14, 2, 71);
      const fine = hash2(x, y, s, 113);
      const idx = (y * s + x) * 4;

      let rr = 60;
      let gg = 92;
      let bb = 44;
      let rough = 0.9;
      let hVal = macro * 0.5 + mid * 0.35 + fine * 0.15;

      if (variant === 'beach') {
        const ripple = Math.sin(v * Math.PI * 16 + macro * 3.5) * 0.5 + 0.5;
        rr = 190 + ripple * 24 + (mid - 0.5) * 20;
        gg = 158 + ripple * 20 + (mid - 0.5) * 18;
        bb = 108 + ripple * 14 + (mid - 0.5) * 14;
        rough = 0.88 - ripple * 0.08 + (fine - 0.5) * 0.08;
        hVal = ripple * 0.45 + mid * 0.35 + fine * 0.2;
      } else if (variant === 'city-block') {
        // Architectural concrete plaza slabs with subtle weathering & joints
        const gx = Math.min(u % 0.25, 0.25 - (u % 0.25));
        const gy = Math.min(v % 0.25, 0.25 - (v % 0.25));
        const joint = gx < 0.009 || gy < 0.009 ? 0.62 : 1.0;
        const base = (88 + (macro - 0.5) * 22 + (mid - 0.5) * 16 + (fine - 0.5) * 10) * joint;
        rr = base;
        gg = base + 4;
        bb = base + 9;
        rough = joint < 1 ? 0.95 : 0.72 + (macro - 0.5) * 0.24;
        hVal = joint < 1 ? 0.18 : 0.65 + (mid - 0.5) * 0.2 + (fine - 0.5) * 0.12;
      } else if (mapId === 'desert-drift') {
        // Wind-rippled dunes & damp compacted patches (matches sand reference!)
        const ripple = Math.sin(v * Math.PI * 18 + macro * 4.2) * 0.5 + 0.5;
        const dampSand = Math.max(0, 0.45 - macro) * 1.4;
        rr = 204 + ripple * 26 - dampSand * 45 + (fine - 0.5) * 16;
        gg = 158 + ripple * 22 - dampSand * 38 + (fine - 0.5) * 14;
        bb = 104 + ripple * 16 - dampSand * 28 + (fine - 0.5) * 10;
        rough = Math.max(0.42, 0.94 - dampSand * 0.35 + (fine - 0.5) * 0.08);
        hVal = ripple * 0.5 + mid * 0.3 + fine * 0.2;
      } else if (mapId === 'open-nature') {
        // Sunlit golden-green countryside meadow with clover & subtle earthy soil breaks
        const soil = Math.max(0, (mid - 0.64) * 2.4) * Math.max(0, macro - 0.4);
        const sunPatch = Math.max(0, macro - 0.46) * 1.1;
        rr = (52 + sunPatch * 32 + (fine - 0.5) * 18) * (1 - soil) + 98 * soil;
        gg = (92 + sunPatch * 38 + (fine - 0.5) * 22) * (1 - soil) + 78 * soil;
        bb = (34 + sunPatch * 12 + (fine - 0.5) * 10) * (1 - soil) + 48 * soil;
        rough = 0.88 - soil * 0.12 + (fine - 0.5) * 0.08;
      } else if (mapId === 'zigzag-drag') {
        // Alpine meadow grass & cool rocky moss
        const rocky = Math.max(0, (macro - 0.68) * 2.6);
        rr = (54 + (mid - 0.5) * 22 + (fine - 0.5) * 14) * (1 - rocky) + 106 * rocky;
        gg = (88 + (mid - 0.5) * 26 + (fine - 0.5) * 16) * (1 - rocky) + 108 * rocky;
        bb = (44 + (mid - 0.5) * 14 + (fine - 0.5) * 10) * (1 - rocky) + 102 * rocky;
        rough = 0.9 - rocky * 0.1;
      } else if (mapId === 'coastal-city') {
        rr = 60 + (macro - 0.5) * 22 + (fine - 0.5) * 14;
        gg = 104 + (macro - 0.5) * 28 + (fine - 0.5) * 16;
        bb = 48 + (macro - 0.5) * 16 + (fine - 0.5) * 10;
        rough = 0.88;
      } else {
        // Green Monsoon rich wet emerald forest floor
        const wet = Math.max(0, macro - 0.52) * 1.4;
        rr = 32 + (mid - 0.5) * 18 - wet * 8;
        gg = 64 + (mid - 0.5) * 24 - wet * 10;
        bb = 30 + (mid - 0.5) * 14;
        rough = Math.max(0.28, 0.82 - wet * 0.44);
      }

      img.data[idx] = Math.max(0, Math.min(255, Math.round(rr)));
      img.data[idx + 1] = Math.max(0, Math.min(255, Math.round(gg)));
      img.data[idx + 2] = Math.max(0, Math.min(255, Math.round(bb)));
      img.data[idx + 3] = 255;

      const rv = Math.max(0, Math.min(255, Math.round(rough * 255)));
      rImg.data[idx] = rv;
      rImg.data[idx + 1] = rv;
      rImg.data[idx + 2] = rv;
      rImg.data[idx + 3] = 255;

      const hv = Math.max(0, Math.min(255, Math.round(hVal * 255)));
      bImg.data[idx] = hv;
      bImg.data[idx + 1] = hv;
      bImg.data[idx + 2] = hv;
      bImg.data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  rctx.putImageData(rImg, 0, 0);
  bctx.putImageData(bImg, 0, 0);

  const nc = heightToNormalCanvas(bc, variant === 'city-block' ? 2.8 : 3.1);
  const ac = buildAoCanvasFromHeight(bc, variant === 'city-block' ? 0.55 : 0.48);

  return {
    map: finalizeTexture(c, { srgb: true, anisotropy }),
    normalMap: finalizeTexture(nc, { srgb: false, anisotropy }),
    roughnessMap: finalizeTexture(rc, { srgb: false, anisotropy }),
    aoMap: finalizeTexture(ac, { srgb: false, anisotropy }),
    bumpMap: finalizeTexture(bc, { srgb: false, anisotropy }),
  };
}

/**
 * Generates a rich equirectangular HDRI sky panorama with volumetric-style cumulus clouds,
 * Rayleigh sky scattering, glowing golden sun disc, and distant silhouetted mountain peaks.
 * Used BOTH as the 3D sky dome AND baked through PMREMGenerator for true PBR environment reflections!
 */
export function createHdrSkyEquirectTexture(mapId: MapId): THREE.CanvasTexture {
  const w = 1024;
  const h = 512;
  const [c, ctx] = makeCanvas(w, h);

  const palettes: Record<
    MapId,
    { zenith: string; mid: string; horizon: string; ground: string; sun: string; cloudLit: string; cloudShade: string; peak: string }
  > = {
    'zigzag-drag': {
      zenith: '#164178',
      mid: '#427db5',
      horizon: '#e6d3b3',
      ground: '#263820',
      sun: '#fff2cf',
      cloudLit: '#fff9eb',
      cloudShade: '#8fa6bf',
      peak: '#3b4e63',
    },
    'desert-drift': {
      zenith: '#1f4f85',
      mid: '#6492be',
      horizon: '#f2c182',
      ground: '#8f643a',
      sun: '#ffe5ad',
      cloudLit: '#ffefd4',
      cloudShade: '#b89f87',
      peak: '#8f6743',
    },
    'green-monsoon': {
      zenith: '#1a2f36',
      mid: '#395a5c',
      horizon: '#78988c',
      ground: '#1d3221',
      sun: '#e0f4eb',
      cloudLit: '#cbdcd6',
      cloudShade: '#4a6260',
      peak: '#283f3b',
    },
    'coastal-city': {
      zenith: '#114485',
      mid: '#3881c4',
      horizon: '#cbe2f5',
      ground: '#1e4a6d',
      sun: '#fff4d6',
      cloudLit: '#ffffff',
      cloudShade: '#8bb0d1',
      peak: '#456888',
    },
    'open-nature': {
      // Crisp blue cumulus sky & warm horizon glow matching the reference photography!
      zenith: '#104480',
      mid: '#3b82c4',
      horizon: '#e8dec5',
      ground: '#24401b',
      sun: '#fff4cf',
      cloudLit: '#ffffff',
      cloudShade: '#8aa4bf',
      peak: '#3b5642',
    },
  };

  const p = palettes[mapId];
  const skyGrad = ctx.createLinearGradient(0, 0, 0, h);
  skyGrad.addColorStop(0, p.zenith);
  skyGrad.addColorStop(0.32, p.mid);
  skyGrad.addColorStop(0.49, p.horizon);
  skyGrad.addColorStop(0.55, p.ground);
  skyGrad.addColorStop(1, p.ground);
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, w, h);

  // Soft dramatic cumulus cloud bank across the upper hemisphere (visible at normal chase camera pitch!)
  const cloudRng = (i: number) => Math.sin(i * 91.7 + mapId.length * 13.3) * 0.5 + 0.5;
  for (let i = 0; i < 64; i++) {
    const cx = cloudRng(i) * w;
    const cy = h * (0.28 + cloudRng(i + 50) * 0.2);
    const rx = 38 + cloudRng(i + 100) * 92;
    const ry = 10 + cloudRng(i + 150) * 24;
    const shadeGrad = ctx.createRadialGradient(cx, cy + ry * 0.32, ry * 0.1, cx, cy, rx);
    shadeGrad.addColorStop(0, mapId === 'green-monsoon' ? 'rgba(65,88,85,0.62)' : 'rgba(108,136,168,0.42)');
    shadeGrad.addColorStop(1, 'rgba(108,136,168,0)');
    ctx.fillStyle = shadeGrad;
    ctx.beginPath();
    ctx.ellipse(cx, cy + ry * 0.22, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();

    const litGrad = ctx.createRadialGradient(cx - rx * 0.12, cy - ry * 0.22, ry * 0.08, cx, cy, rx * 0.88);
    litGrad.addColorStop(0, p.cloudLit);
    litGrad.addColorStop(0.55, mapId === 'green-monsoon' ? 'rgba(195,215,210,0.4)' : 'rgba(255,252,244,0.68)');
    litGrad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = litGrad;
    ctx.beginPath();
    ctx.ellipse(cx, cy - ry * 0.16, rx * 0.84, ry * 0.84, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Radiant golden sun glow (matches backlit country trees & alpine HDRI)
  const sunX = w * 0.62;
  const sunY = h * (mapId === 'open-nature' || mapId === 'zigzag-drag' ? 0.36 : 0.31);
  const sunHalo = ctx.createRadialGradient(sunX, sunY, 6, sunX, sunY, 210);
  sunHalo.addColorStop(0, p.sun);
  sunHalo.addColorStop(0.18, 'rgba(255,232,175,0.65)');
  sunHalo.addColorStop(0.55, 'rgba(255,205,135,0.18)');
  sunHalo.addColorStop(1, 'rgba(255,200,120,0)');
  ctx.fillStyle = sunHalo;
  ctx.beginPath();
  ctx.arc(sunX, sunY, 210, 0, Math.PI * 2);
  ctx.fill();

  // Subtle distant alpine/ridge mountain range silhouette around horizon
  if (mapId !== 'coastal-city') {
    ctx.fillStyle = p.peak;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.54);
    for (let x = 0; x <= w; x += 8) {
      const ang = (x / w) * Math.PI * 2;
      const ridge =
        Math.sin(ang * 3 + 0.4) * 18 +
        Math.sin(ang * 7 + 1.8) * 11 +
        Math.sin(ang * 13 + 3.1) * 6;
      const height = Math.max(0, 22 + ridge);
      ctx.lineTo(x, h * 0.525 - height);
    }
    ctx.lineTo(w, h * 0.56);
    ctx.lineTo(0, h * 0.56);
    ctx.closePath();
    ctx.globalAlpha = 0.48;
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  return finalizeTexture(c, {
    srgb: true,
    clamp: true,
    mapping: THREE.EquirectangularReflectionMapping,
    anisotropy: 4,
  });
}

/**
 * Photorealistic serrated broadleaf oak/branching tree leaf cluster alpha-cutout texture.
 * Echoes the backlit translucent foliage reference image.
 */
export function createLeafClusterTexture(
  variant: 'oak' | 'monsoon' | 'golden' = 'oak'
): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.clearRect(0, 0, 256, 256);

  const palettes = {
    oak: ['#1f4318', '#2d5c20', '#44792c', '#639a3a', '#7eb247'],
    golden: ['#2c4a19', '#456822', '#64852c', '#8fa538', '#b4bf48'],
    monsoon: ['#143319', '#1e4a22', '#2c632d', '#3e7f3a', '#559648'],
  }[variant];

  // Central branching dark twig stem
  ctx.strokeStyle = '#3d2c1e';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(128, 246);
  ctx.quadraticCurveTo(124, 150, 128, 42);
  ctx.stroke();

  const branches = [
    [128, 200, 56, 155],
    [128, 190, 198, 148],
    [126, 145, 42, 92],
    [128, 138, 212, 86],
    [128, 92, 74, 48],
    [128, 86, 184, 44],
  ];
  ctx.lineWidth = 2.6;
  for (const [x1, y1, x2, y2] of branches) {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }

  // Draw dense overlapping serrated leaves along every twig
  const drawLeaf = (cx: number, cy: number, ang: number, len: number, wid: number, col: string) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(ang);
    const grad = ctx.createLinearGradient(0, 0, 0, -len);
    grad.addColorStop(0, palettes[0]);
    grad.addColorStop(0.55, col);
    grad.addColorStop(1, palettes[4]);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(-wid, -len * 0.25, -wid * 0.9, -len * 0.78, 0, -len);
    ctx.bezierCurveTo(wid * 0.9, -len * 0.78, wid, -len * 0.25, 0, 0);
    ctx.closePath();
    ctx.fill();
    // Subtle sunlit midrib vein
    ctx.strokeStyle = 'rgba(185, 222, 118, 0.38)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, -3);
    ctx.lineTo(0, -len * 0.85);
    ctx.stroke();
    ctx.restore();
  };

  let seed = 421 + variant.length * 97;
  const rng = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let i = 0; i < 64; i++) {
    const r = Math.sqrt(rng());
    const a = rng() * Math.PI * 2;
    const lx = 128 + Math.cos(a) * r * 98;
    const ly = 118 + Math.sin(a) * r * 92;
    const col = palettes[1 + Math.floor(rng() * 3)];
    drawLeaf(lx, ly, (rng() - 0.5) * Math.PI * 1.9, 26 + rng() * 24, 10 + rng() * 9, col);
  }

  return finalizeTexture(c, { srgb: true, clamp: true });
}

/**
 * Generates modern skyscraper facade PBR textures (3 architectural styles).
 */
export function createSkyscraperTexture(
  style: 0 | 1 | 2,
  anisotropy: number
): { map: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture; emissiveMap: THREE.CanvasTexture } {
  const [c, ctx] = makeCanvas(256, 512);
  const [rc, rctx] = makeCanvas(256, 512);
  const [ec, ectx] = makeCanvas(256, 512);

  const frameColors = ['#283647', '#c5bfb3', '#1a2028'];
  const glassBase = ['#315880', '#3b5f74', '#1f354b'];
  const glassLit = ['#7ec8f2', '#9cd3e8', '#68a2d2'];
  const warmGlow = ['#ffe6ad', '#ffd894', '#fff0c4'];

  ctx.fillStyle = frameColors[style];
  ctx.fillRect(0, 0, 256, 512);
  rctx.fillStyle = '#cfcfcf';
  rctx.fillRect(0, 0, 256, 512);
  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, 256, 512);

  const cols = style === 1 ? 6 : 8;
  const rows = style === 1 ? 16 : 22;
  const cw = 256 / cols;
  const rh = 512 / rows;
  const padX = style === 1 ? 5 : 3;
  const padY = style === 1 ? 6 : 4;

  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      const x = col * cw + padX;
      const y = r * rh + padY;
      const w = cw - padX * 2;
      const h = rh - padY * 2;

      const litSeed = Math.sin(r * 13.3 + col * 7.1 + style * 5.7) * 0.5 + 0.5;
      const grad = ctx.createLinearGradient(x, y, x, y + h);
      grad.addColorStop(0, litSeed > 0.45 ? glassLit[style] : glassBase[style]);
      grad.addColorStop(1, '#172c42');
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, w, h);

      // Ultra-glossy glass pane in roughnessMap for realistic sky reflections
      rctx.fillStyle = '#121212';
      rctx.fillRect(x, y, w, h);

      if (litSeed > 0.78) {
        ectx.fillStyle = warmGlow[style];
        ectx.globalAlpha = 0.3 + (litSeed - 0.78) * 1.4;
        ectx.fillRect(x + 2, y + 2, w - 4, h - 4);
        ectx.globalAlpha = 1;
      }
    }
    if (r % 4 === 0) {
      ctx.fillStyle = style === 1 ? '#b2aca0' : '#1f2937';
      ctx.fillRect(0, r * rh, 256, 3);
    }
  }

  return {
    map: finalizeTexture(c, { srgb: true, anisotropy }),
    roughnessMap: finalizeTexture(rc, { srgb: false, anisotropy }),
    emissiveMap: finalizeTexture(ec, { srgb: true, anisotropy }),
  };
}

/**
 * Water ripple bump & normal maps for shimmering animated ocean & river surfaces.
 */
export function createWaterBumpTexture(anisotropy: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 256, 256);

  for (let y = 0; y < 256; y += 2) {
    for (let x = 0; x < 256; x += 2) {
      const w1 = Math.sin(x * 0.098 + y * 0.049) * 26;
      const w2 = Math.cos(x * 0.049 - y * 0.122) * 22;
      const w3 = Math.sin((x + y) * 0.196) * 12;
      const v = Math.max(0, Math.min(255, Math.round(128 + w1 + w2 + w3)));
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(x, y, 2, 2);
    }
  }
  return finalizeTexture(c, { srgb: false, repeatX: 6, repeatY: 60, anisotropy });
}

/**
 * High-detail alpha-cutout 3D grass cluster sprite texture for curved instanced tufts.
 */
export function createGrassClusterTexture(warmth: 'meadow' | 'alpine' | 'monsoon' = 'meadow'): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(192, 192);
  ctx.clearRect(0, 0, 192, 192);

  const palettes = {
    meadow: ['#2c511a', '#427324', '#5e9234', '#86b84b'],
    alpine: ['#26471c', '#3b6428', '#517f36', '#74a24b'],
    monsoon: ['#183a19', '#255223', '#356d30', '#4d8a3f'],
  }[warmth];

  const bladeCount = 24;
  for (let i = 0; i < bladeCount; i++) {
    const t = i / (bladeCount - 1);
    const baseX = 18 + t * 156 + (Math.random() - 0.5) * 10;
    const tipX = baseX + (t - 0.5) * 64 + (Math.random() - 0.5) * 24;
    const height = 90 + Math.random() * 88;
    const baseW = 6 + Math.random() * 6;
    const colBase = palettes[Math.floor(Math.random() * 2)];
    const colTip = palettes[2 + Math.floor(Math.random() * 2)];

    const grad = ctx.createLinearGradient(baseX, 192, tipX, 192 - height);
    grad.addColorStop(0, colBase);
    grad.addColorStop(1, colTip);
    ctx.fillStyle = grad;

    ctx.beginPath();
    ctx.moveTo(baseX - baseW * 0.5, 192);
    ctx.quadraticCurveTo((baseX + tipX) * 0.5, 192 - height * 0.55, tipX, 192 - height);
    ctx.quadraticCurveTo((baseX + tipX) * 0.5 + baseW * 0.35, 192 - height * 0.52, baseX + baseW * 0.5, 192);
    ctx.closePath();
    ctx.fill();
  }

  return finalizeTexture(c, { srgb: true, clamp: true });
}

export function createBarkTexture(anisotropy: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 256);
  ctx.fillStyle = '#473322';
  ctx.fillRect(0, 0, 128, 256);
  for (let i = 0; i < 220; i++) {
    const x = Math.random() * 128;
    const w = 1.5 + Math.random() * 5.5;
    const shade = 38 + Math.floor(Math.random() * 44);
    ctx.fillStyle = `rgb(${shade + 14},${shade + 2},${shade - 10})`;
    ctx.fillRect(x, 0, w, 256);
  }
  return finalizeTexture(c, { srgb: true, repeatX: 2, repeatY: 2, anisotropy });
}

export function createBarkNormalMap(anisotropy: number): THREE.CanvasTexture {
  const [bc, bctx] = makeCanvas(128, 256, true);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, 128, 256);
  for (let i = 0; i < 220; i++) {
    const x = Math.random() * 128;
    const w = 2 + Math.random() * 5;
    const v = 50 + Math.floor(Math.random() * 165);
    bctx.fillStyle = `rgb(${v},${v},${v})`;
    bctx.fillRect(x, 0, w, 256);
  }
  const nc = heightToNormalCanvas(bc, 2.8);
  return finalizeTexture(nc, { srgb: false, repeatX: 2, repeatY: 2, anisotropy });
}

export function createRockTexture(isDesert: boolean, anisotropy: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  const img = ctx.createImageData(256, 256);
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      const n = fbmTileable(x / 256, y / 256, 6, 3, 67);
      const d = (n - 0.5) * 64;
      const idx = (y * 256 + x) * 4;
      if (isDesert) {
        img.data[idx] = Math.max(0, Math.min(255, Math.round(182 + d)));
        img.data[idx + 1] = Math.max(0, Math.min(255, Math.round(128 + d * 0.8)));
        img.data[idx + 2] = Math.max(0, Math.min(255, Math.round(82 + d * 0.6)));
      } else {
        img.data[idx] = Math.max(0, Math.min(255, Math.round(108 + d)));
        img.data[idx + 1] = Math.max(0, Math.min(255, Math.round(110 + d)));
        img.data[idx + 2] = Math.max(0, Math.min(255, Math.round(104 + d)));
      }
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return finalizeTexture(c, { srgb: true, anisotropy });
}

export function createRockNormalMap(anisotropy: number): THREE.CanvasTexture {
  const [bc, bctx] = makeCanvas(128, 128, true);
  const img = bctx.createImageData(128, 128);
  for (let y = 0; y < 128; y++) {
    for (let x = 0; x < 128; x++) {
      const v = Math.round(fbmTileable(x / 128, y / 128, 6, 3, 83) * 255);
      const idx = (y * 128 + x) * 4;
      img.data[idx] = v;
      img.data[idx + 1] = v;
      img.data[idx + 2] = v;
      img.data[idx + 3] = 255;
    }
  }
  bctx.putImageData(img, 0, 0);
  return finalizeTexture(heightToNormalCanvas(bc, 3.2), { srgb: false, anisotropy });
}

export function createFinishBannerTexture(label: string): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(2048, 256);
  ctx.fillStyle = '#0f1319';
  ctx.fillRect(0, 0, 2048, 256);

  const sq = 32;
  for (let y = 0; y < 256; y += sq) {
    for (let x = 0; x < 256; x += sq) {
      const white = (x / sq + y / sq) % 2 === 0;
      ctx.fillStyle = white ? '#f8fafc' : '#11151c';
      ctx.fillRect(x, y, sq, sq);
      ctx.fillRect(2048 - 256 + x, y, sq, sq);
    }
  }

  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(256, 0, 1536, 18);
  ctx.fillRect(256, 238, 1536, 18);

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 124px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 1024, 132);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  const grad = ctx.createRadialGradient(128, 128, 28, 128, 128, 120);
  grad.addColorStop(0, 'rgba(0,0,0,0.78)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.42)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

export function createCrackedGlassTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 128);
  ctx.clearRect(0, 0, 256, 128);
  ctx.strokeStyle = 'rgba(240, 248, 255, 0.9)';
  ctx.lineWidth = 2;

  const cx = 128;
  const cy = 68;
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + (Math.random() - 0.5) * 0.25;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    let rx = cx;
    let ry = cy;
    for (let s = 1; s <= 4; s++) {
      rx += Math.cos(a) * (16 + Math.random() * 14) + (Math.random() - 0.5) * 8;
      ry += Math.sin(a) * (10 + Math.random() * 9) + (Math.random() - 0.5) * 6;
      ctx.lineTo(rx, ry);
    }
    ctx.stroke();
  }
  for (const r of [14, 28, 44]) {
    ctx.beginPath();
    for (let i = 0; i <= 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const px = cx + Math.cos(a) * (r + (Math.random() - 0.5) * 5);
      const py = cy + Math.sin(a) * (r * 0.65 + (Math.random() - 0.5) * 4);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createSoftParticleTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(64, 64);
  const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255,255,255,0.9)');
  grad.addColorStop(0.5, 'rgba(255,255,255,0.45)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

export function createShowroomFloorTexture(anisotropy: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#151921';
  ctx.fillRect(0, 0, 512, 512);
  ctx.strokeStyle = 'rgba(255,255,255,0.055)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 512; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
    ctx.stroke();
  }
  return finalizeTexture(c, { srgb: true, repeatX: 10, repeatY: 10, anisotropy });
}
