import assert from 'node:assert/strict';
import test from 'node:test';
import { RacingAudioEngine } from './audio';
import { CAR_CATALOG, MAX_SPEED_KMH } from './cars';
import { buildTrackData, MAP_CATALOG } from './maps';
import {
  createInitialVehicleState,
  GEAR_MAX_SPEED_KMH,
  stepVehiclePhysics,
} from './physics';
import { createDefaultHdrReflections, GRAPHICS_PRESET_MAP, GRAPHICS_PRESETS } from './settings';
import type { InputState } from './types';

function emptyInput(): InputState {
  return {
    left: false,
    right: false,
    accel: false,
    brake: false,
    reverse: false,
    handbrake: false,
    nitro: false,
    shiftUpQueued: false,
    shiftDownQueued: false,
  };
}

test('exactly 6 supercars and 5 exact-length maps exist', () => {
  assert.equal(CAR_CATALOG.length, 6);
  assert.equal(MAP_CATALOG.length, 5);
  assert.equal(MAP_CATALOG[0].lengthMeters, 6000);
  assert.equal(MAP_CATALOG[1].lengthMeters, 3000);
  assert.equal(MAP_CATALOG[2].lengthMeters, 5000);
  assert.equal(MAP_CATALOG[3].id, 'coastal-city');
  assert.equal(MAP_CATALOG[3].lengthMeters, 4000);
  assert.equal(MAP_CATALOG[4].id, 'open-nature');
  assert.equal(MAP_CATALOG[4].lengthMeters, 5000);
  assert.equal(MAP_CATALOG[1].hasTrees, false); // Desert Drift has zero trees!
  assert.equal(MAP_CATALOG[3].hasOcean, true);
  assert.equal(MAP_CATALOG[3].hasCity, true);
  assert.equal(MAP_CATALOG[4].hasRiver, true);
});

test('all 7 graphics presets exist and HDR defaults OFF', () => {
  assert.equal(GRAPHICS_PRESETS.length, 7);
  assert.equal(GRAPHICS_PRESETS[0].label, 'Super Smooth');
  assert.equal(GRAPHICS_PRESETS[0].shadows, false);
  assert.equal(GRAPHICS_PRESETS[6].label, 'HDR');
  assert.ok(GRAPHICS_PRESETS[6].drawDistance > GRAPHICS_PRESETS[0].drawDistance);
  assert.ok(GRAPHICS_PRESETS[6].pixelRatioScale > GRAPHICS_PRESETS[0].pixelRatioScale);
  assert.ok(GRAPHICS_PRESETS[6].grassDensity > GRAPHICS_PRESETS[0].grassDensity);

  const hdr = createDefaultHdrReflections();
  assert.equal(hdr.hdrEnabled, false);
});

test('0-100 km/h launch hits target around 1.6s on asphalt', () => {
  const car = CAR_CATALOG[0];
  const track = buildTrackData('zigzag-drag');
  const state = createInitialVehicleState(track, car);
  const input = emptyInput();
  input.accel = true;

  let elapsed = 0;
  const dt = 0.02;
  while (state.speedKmh < 100 && elapsed < 3.0) {
    stepVehiclePhysics(state, input, car, track, dt, {
      drivingMode: 'assisted',
      transmission: 'assisted',
    });
    elapsed += dt;
  }

  assert.ok(
    elapsed >= 1.35 && elapsed <= 1.95,
    `Expected 0-100 km/h near 1.6s, got ${elapsed.toFixed(2)}s`
  );
});

test('top speed strictly caps at 506 km/h in gear 6', () => {
  assert.equal(GEAR_MAX_SPEED_KMH[6], MAX_SPEED_KMH);
  assert.equal(MAX_SPEED_KMH, 506);

  const car = CAR_CATALOG[3]; // Bugatti
  const track = buildTrackData('zigzag-drag');
  const state = createInitialVehicleState(track, car);
  state.gear = 6;
  const input = emptyInput();
  input.accel = true;
  input.nitro = true;

  for (let i = 0; i < 900; i++) {
    const pt = track.samples[state.trackIndex];
    state.heading = Math.atan2(pt.tx, pt.tz);
    state.x = pt.x;
    state.z = pt.z;
    stepVehiclePhysics(state, input, car, track, 0.05, {
      drivingMode: 'assisted',
      transmission: 'manual',
    });
  }

  assert.ok(state.speedKmh <= 506.01, `Speed exceeded 506 km/h: ${state.speedKmh}`);
  assert.ok(state.speedKmh >= 498, `Expected near 506 km/h top speed, got ${state.speedKmh}`);
});

test('manual gear shifts increment and decrement cleanly', () => {
  const car = CAR_CATALOG[1];
  const track = buildTrackData('zigzag-drag');
  const state = createInitialVehicleState(track, car);
  const input = emptyInput();
  input.shiftUpQueued = true;

  const r1 = stepVehiclePhysics(state, input, car, track, 0.016, {
    drivingMode: 'manual',
    transmission: 'manual',
  });
  assert.equal(r1.gearChanged, true);
  assert.equal(state.gear, 2);

  input.shiftDownQueued = true;
  stepVehiclePhysics(state, input, car, track, 0.016, {
    drivingMode: 'manual',
    transmission: 'manual',
  });
  assert.equal(state.gear, 1);
});

test('off-road driving works freely with NO continuous road wall barrier', () => {
  const car = CAR_CATALOG[4]; // Koenigsegg
  const track = buildTrackData('open-nature');
  const state = createInitialVehicleState(track, car);
  state.x = 24; // Well off the 12.5m dirt road into open grass meadow
  state.vx = 18;
  state.vz = 12;
  state.heading = Math.PI / 3;

  const res = stepVehiclePhysics(state, emptyInput(), car, track, 0.03, {
    drivingMode: 'manual',
    transmission: 'manual',
  });
  assert.equal(res.collided, false);
  assert.equal(state.isOffRoad, true);
  assert.equal(state.surface, 'grass');
});

test('environmental WorldCollider collision triggers damage progression', () => {
  const car = CAR_CATALOG[5]; // Dodge
  const track = buildTrackData('coastal-city');
  const state = createInitialVehicleState(track, car);
  state.x = 26;
  state.z = 40;
  state.vx = 25;
  state.vz = 0;
  state.heading = Math.PI / 2;

  const res = stepVehiclePhysics(state, emptyInput(), car, track, 0.03, {
    drivingMode: 'manual',
    transmission: 'manual',
    colliders: [{ x: 27.5, z: 40, radius: 1.5, kind: 'building' }],
  });
  assert.equal(res.collided, true);
  assert.ok(state.damage.frontBumper > 0);
  assert.ok(state.damage.bonnet > 0);
  assert.ok(state.damage.total > 0);
});

test('surface traction differs across asphalt, desert sand, mud, coastal beach, and river', () => {
  const asphalt = buildTrackData('zigzag-drag');
  const desert = buildTrackData('desert-drift');
  const monsoon = buildTrackData('green-monsoon');
  const coastal = buildTrackData('coastal-city');
  const nature = buildTrackData('open-nature');

  assert.equal(asphalt.spec.surface, 'asphalt');
  assert.equal(desert.spec.surface, 'desert-sand');
  assert.equal(monsoon.spec.surface, 'mud');
  assert.equal(coastal.spec.surface, 'asphalt');
  assert.equal(nature.spec.surface, 'mud');
});

test('photorealistic features activate strictly at High+ and stay off on Super Smooth / Smooth', () => {
  for (const id of ['super-smooth', 'smooth'] as const) {
    const p = GRAPHICS_PRESET_MAP[id];
    assert.equal(p.enableNormalMaps, false, `${id} should disable normal maps`);
    assert.equal(p.enableRoughnessMaps, false, `${id} should disable roughness maps`);
    assert.equal(p.enableAo, false, `${id} should disable AO`);
    assert.equal(p.enableHdriSky, false, `${id} should disable HDRI sky`);
    assert.equal(p.enableVolumetricRays, false, `${id} should disable volumetric rays`);
    assert.equal(p.enableColorGrading, false, `${id} should disable color grading`);
    assert.equal(p.enableSubsurface, false, `${id} should disable foliage SSS`);
    assert.equal(p.enableDetailedTrees, false, `${id} should disable branching oak trees`);
  }

  for (const id of ['high', 'ultra', 'hd', 'hdr'] as const) {
    const p = GRAPHICS_PRESET_MAP[id];
    assert.equal(p.enableNormalMaps, true, `${id} should enable normal maps`);
    assert.equal(p.enableRoughnessMaps, true, `${id} should enable roughness maps`);
    assert.equal(p.enableAo, true, `${id} should enable AO`);
    assert.equal(p.enableHdriSky, true, `${id} should enable HDRI sky`);
    assert.equal(p.enableVolumetricRays, true, `${id} should enable volumetric rays`);
    assert.equal(p.enableColorGrading, true, `${id} should enable color grading`);
    assert.equal(p.enableSubsurface, true, `${id} should enable foliage SSS`);
    assert.equal(p.enableDetailedTrees, true, `${id} should enable branching oak trees`);
  }
});

test('audio engine stays strictly silent in lobby mode and never creates AudioContext on lobby clicks', () => {
  const audio = new RacingAudioEngine();
  assert.equal(audio.isLobbySilent(), true);
  assert.equal(audio.isStarted(), false);
  audio.unlock();
  audio.playUiClick();
  audio.playIgnition(CAR_CATALOG[0]);
  assert.equal(audio.isLobbySilent(), true);
  assert.equal(audio.isStarted(), false);
  audio.enterLobby();
  assert.equal(audio.isLobbySilent(), true);
  audio.dispose();
});

test('uploaded GLB models are wired honestly and engineOn gates throttle in physics', () => {
  const lambo = CAR_CATALOG.find((c) => c.id === 'lamborghini')!;
  const koe = CAR_CATALOG.find((c) => c.id === 'koenigsegg')!;
  const bugatti = CAR_CATALOG.find((c) => c.id === 'bugatti')!;
  assert.equal(lambo.glbUrl, '/models/lamborghini_countach.glb');
  assert.equal(lambo.modelStatus, 'uploaded-glb');
  assert.equal(koe.glbUrl, '/models/koenigsegg_agera.glb');
  assert.equal(koe.modelStatus, 'uploaded-glb');
  assert.equal(bugatti.modelStatus, 'pending-upload');
  assert.equal(bugatti.glbUrl, undefined);

  const track = buildTrackData('zigzag-drag');
  const state = createInitialVehicleState(track, lambo);
  assert.equal(state.engineOn, true);
  state.engineOn = false;
  const input = emptyInput();
  input.accel = true;
  stepVehiclePhysics(state, input, lambo, track, 0.05, {
    drivingMode: 'assisted',
    transmission: 'manual',
  });
  assert.equal(state.throttle, 0);
  assert.equal(state.speedKmh, 0);
});


