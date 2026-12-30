import * as THREE from 'three';
import type { MapId } from './types';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  opts: {
    srgb?: boolean;
    repeatX?: number;
    repeatY?: number;
    anisotropy?: number;
  } = {}
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  if (opts.repeatX !== undefined || opts.repeatY !== undefined) {
    tex.repeat.set(opts.repeatX ?? 1, opts.repeatY ?? 1);
  }
  tex.colorSpace = opts.srgb === false ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  tex.anisotropy = opts.anisotropy ?? 4;
  tex.needsUpdate = true;
  return tex;
}

export function createRoadTexture(
  mapId: MapId,
  anisotropy: number
): { map: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const [c, ctx] = makeCanvas(512, 512);
  const [rc, rctx] = makeCanvas(512, 512);
  const [bc, bctx] = makeCanvas(512, 512);

  if (mapId === 'zigzag-drag') {
    // Rich dark alpine asphalt
    ctx.fillStyle = '#191c22';
    ctx.fillRect(0, 0, 512, 512);
    rctx.fillStyle = '#d4d4d4';
    rctx.fillRect(0, 0, 512, 512);
    bctx.fillStyle = '#808080';
    bctx.fillRect(0, 0, 512, 512);

    // Subtle aggregate grit
    for (let i = 0; i < 6500; i++) {
      const x = Math.random() * 512;
      const y = Math.random() * 512;
      const s = 1 + Math.random() * 2;
      const shade = 28 + Math.floor(Math.random() * 28);
      ctx.fillStyle = `rgb(${shade},${shade + 2},${shade + 5})`;
      ctx.fillRect(x, y, s, s);
      const b = 100 + Math.floor(Math.random() * 60);
      bctx.fillStyle = `rgb(${b},${b},${b})`;
      bctx.fillRect(x, y, s, s);
    }

    // Tire wear strips in lanes
    ctx.fillStyle = 'rgba(15, 17, 20, 0.35)';
    ctx.fillRect(118, 0, 54, 512);
    ctx.fillRect(340, 0, 54, 512);
    rctx.fillStyle = '#8f8f8f';
    rctx.fillRect(118, 0, 54, 512);
    rctx.fillRect(340, 0, 54, 512);

    // Edge rumble curbs (amber/white alternating racing curbs)
    for (let y = 0; y < 512; y += 64) {
      const red = (y / 64) % 2 === 0;
      ctx.fillStyle = red ? '#d97706' : '#e2e8f0';
      ctx.fillRect(0, y, 22, 64);
      ctx.fillRect(490, y, 22, 64);
    }

    // White shoulder lines
    ctx.fillStyle = '#e5e7eb';
    ctx.fillRect(34, 0, 10, 512);
    ctx.fillRect(468, 0, 10, 512);

    // Dashed centerline
    ctx.fillStyle = '#f59e0b';
    for (let y = 16; y < 512; y += 96) {
      ctx.fillRect(250, y, 12, 54);
    }
  } else if (mapId === 'desert-drift') {
    // Dusty sandstone tarmac road
    ctx.fillStyle = '#8d6e4c';
    ctx.fillRect(0, 0, 512, 512);
    rctx.fillStyle = '#dcdcdc';
    rctx.fillRect(0, 0, 512, 512);
    bctx.fillStyle = '#808080';
    bctx.fillRect(0, 0, 512, 512);

    // Sand streaks & tire tracks
    for (let i = 0; i < 6500; i++) {
      const x = Math.random() * 512;
      const y = Math.random() * 512;
      const s = 1 + Math.random() * 3;
      const lum = Math.random() * 32 - 16;
      ctx.fillStyle = `rgb(${141 + lum},${110 + lum * 0.8},${76 + lum * 0.6})`;
      ctx.fillRect(x, y, s, s);
      const b = 95 + Math.floor(Math.random() * 75);
      bctx.fillStyle = `rgb(${b},${b},${b})`;
      bctx.fillRect(x, y, s, s);
    }

    // Soft sand encroachment at edges
    const gradL = ctx.createLinearGradient(0, 0, 92, 0);
    gradL.addColorStop(0, '#c89b63');
    gradL.addColorStop(1, 'rgba(200,155,99,0)');
    ctx.fillStyle = gradL;
    ctx.fillRect(0, 0, 92, 512);

    const gradR = ctx.createLinearGradient(512, 0, 420, 0);
    gradR.addColorStop(0, '#c89b63');
    gradR.addColorStop(1, 'rgba(200,155,99,0)');
    ctx.fillStyle = gradR;
    ctx.fillRect(420, 0, 92, 512);

    // Faint drift rubber marks
    ctx.fillStyle = 'rgba(58, 43, 30, 0.25)';
    ctx.fillRect(138, 0, 32, 512);
    ctx.fillRect(342, 0, 32, 512);

    // Desert chevron shoulder markers
    ctx.fillStyle = '#e6c592';
    for (let y = 0; y < 512; y += 64) {
      ctx.fillRect(42, y + 10, 8, 36);
      ctx.fillRect(462, y + 10, 8, 36);
    }
    ctx.fillStyle = 'rgba(255, 224, 178, 0.55)';
    for (let y = 18; y < 512; y += 104) {
      ctx.fillRect(252, y, 8, 44);
    }
  } else {
    // Green Monsoon wet mud & dirt trail
    ctx.fillStyle = '#4d3b2b';
    ctx.fillRect(0, 0, 512, 512);
    rctx.fillStyle = '#999999'; // wet sheen!
    rctx.fillRect(0, 0, 512, 512);
    bctx.fillStyle = '#808080';
    bctx.fillRect(0, 0, 512, 512);

    for (let i = 0; i < 7000; i++) {
      const x = Math.random() * 512;
      const y = Math.random() * 512;
      const s = 1 + Math.random() * 3.5;
      const lum = Math.random() * 28 - 14;
      ctx.fillStyle = `rgb(${77 + lum},${59 + lum * 0.8},${43 + lum * 0.6})`;
      ctx.fillRect(x, y, s, s);
      const b = 80 + Math.floor(Math.random() * 90);
      bctx.fillStyle = `rgb(${b},${b},${b})`;
      bctx.fillRect(x, y, s, s);
    }

    // Wet muddy tire ruts (glossy dark brown in roughnessMap)
    ctx.fillStyle = 'rgba(34, 24, 16, 0.52)';
    ctx.fillRect(102, 0, 74, 512);
    ctx.fillRect(336, 0, 74, 512);
    rctx.fillStyle = '#282828';
    rctx.fillRect(102, 0, 74, 512);
    rctx.fillRect(336, 0, 74, 512);

    // Subtle mossy grassy verges at road edges
    const mossL = ctx.createLinearGradient(0, 0, 66, 0);
    mossL.addColorStop(0, '#2e4d26');
    mossL.addColorStop(1, 'rgba(46,77,38,0)');
    ctx.fillStyle = mossL;
    ctx.fillRect(0, 0, 66, 512);

    const mossR = ctx.createLinearGradient(512, 0, 446, 0);
    mossR.addColorStop(0, '#2e4d26');
    mossR.addColorStop(1, 'rgba(46,77,38,0)');
    ctx.fillStyle = mossR;
    ctx.fillRect(446, 0, 66, 512);
  }

  return {
    map: finalizeTexture(c, { srgb: true, anisotropy }),
    roughnessMap: finalizeTexture(rc, { srgb: false, anisotropy }),
    bumpMap: finalizeTexture(bc, { srgb: false, anisotropy }),
  };
}

export function createTerrainTexture(mapId: MapId, anisotropy: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);

  if (mapId === 'zigzag-drag') {
    ctx.fillStyle = '#3f5f34';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 3600; i++) {
      const x = Math.random() * 256;
      const y = Math.random() * 256;
      const d = Math.random() * 26 - 13;
      ctx.fillStyle = `rgb(${63 + d},${95 + d * 1.1},${52 + d * 0.7})`;
      ctx.fillRect(x, y, 3, 3);
    }
  } else if (mapId === 'desert-drift') {
    ctx.fillStyle = '#cfa067';
    ctx.fillRect(0, 0, 256, 256);
    // Wind-rippled sand dunes
    for (let y = 0; y < 256; y += 8) {
      const wave = Math.sin(y * 0.14) * 14;
      ctx.fillStyle = `rgba(235, 198, 138, ${0.14 + Math.abs(wave) / 140})`;
      ctx.fillRect(0, y, 256, 4);
    }
    for (let i = 0; i < 2400; i++) {
      const x = Math.random() * 256;
      const y = Math.random() * 256;
      const d = Math.random() * 22 - 11;
      ctx.fillStyle = `rgb(${207 + d},${160 + d * 0.8},${103 + d * 0.6})`;
      ctx.fillRect(x, y, 2, 2);
    }
  } else {
    ctx.fillStyle = '#254825';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 4200; i++) {
      const x = Math.random() * 256;
      const y = Math.random() * 256;
      const d = Math.random() * 28 - 14;
      ctx.fillStyle = `rgb(${37 + d * 0.7},${72 + d * 1.15},${37 + d * 0.6})`;
      ctx.fillRect(x, y, 3, 3);
    }
  }

  return finalizeTexture(c, { srgb: true, anisotropy });
}

export function createFinishBannerTexture(label: string): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(2048, 256);
  ctx.fillStyle = '#0f1319';
  ctx.fillRect(0, 0, 2048, 256);

  // Checkered sides
  const sq = 32;
  for (let y = 0; y < 256; y += sq) {
    for (let x = 0; x < 256; x += sq) {
      const white = ((x / sq) + (y / sq)) % 2 === 0;
      ctx.fillStyle = white ? '#f8fafc' : '#11151c';
      ctx.fillRect(x, y, sq, sq);
      ctx.fillRect(2048 - 256 + x, y, sq, sq);
    }
  }

  // Amber racing band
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
  grad.addColorStop(0, 'rgba(0,0,0,0.72)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.38)');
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
  // Concentric fracture rings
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
  ctx.strokeStyle = 'rgba(255,255,255,0.05)';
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
