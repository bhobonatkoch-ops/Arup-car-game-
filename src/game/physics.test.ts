import assert from 'node:assert/strict';
import test from 'node:test';
import { CAR_CATALOG, MAX_SPEED_KMH } from './cars';
import { buildTrackData, MAP_CATALOG } from './maps';
import {
  createInitialVehicleState,
  GEAR_MAX_SPEED_KMH,
  stepVehiclePhysics,
} from './physics';
import { GRAPHICS_PRESETS } from './settings';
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

test('exactly 6 supercars and 3 exact-length maps exist', () => {
  assert.equal(CAR_CATALOG.length, 6);
  assert.equal(MAP_CATALOG.length, 3);
  assert.equal(MAP_CATALOG[0].lengthMeters, 6000);
  assert.equal(MAP_CATALOG[1].lengthMeters, 3000);
  assert.equal(MAP_CATALOG[2].lengthMeters, 5000);
  assert.equal(MAP_CATALOG[1].hasTrees, false); // Desert Drift has zero trees!
});

test('all 7 graphics presets exist with escalating quality settings', () => {
  assert.equal(GRAPHICS_PRESETS.length, 7);
  assert.equal(GRAPHICS_PRESETS[0].label, 'Super Smooth');
  assert.equal(GRAPHICS_PRESETS[0].shadows, false);
  assert.equal(GRAPHICS_PRESETS[6].label, 'HDR');
  assert.ok(GRAPHICS_PRESETS[6].drawDistance > GRAPHICS_PRESETS[0].drawDistance);
  assert.ok(GRAPHICS_PRESETS[6].pixelRatioScale > GRAPHICS_PRESETS[0].pixelRatioScale);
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

test('barrier collision triggers visual damage progression', () => {
  const car = CAR_CATALOG[5]; // Dodge
  const track = buildTrackData('desert-drift');
  const state = createInitialVehicleState(track, car);
  // Move car beyond road boundary heading sideways into the wall
  state.x = 30;
  state.vx = 25;
  state.vz = 15;
  state.heading = Math.PI / 2;

  const res = stepVehiclePhysics(state, emptyInput(), car, track, 0.03, {
    drivingMode: 'manual',
    transmission: 'manual',
  });
  assert.equal(res.collided, true);
  assert.ok(state.damage.frontBumper > 0);
  assert.ok(state.damage.bonnet > 0);
  assert.ok(state.damage.total > 0);
});

test('surface traction differs across asphalt, desert sand, and mud', () => {
  const asphalt = buildTrackData('zigzag-drag');
  const desert = buildTrackData('desert-drift');
  const monsoon = buildTrackData('green-monsoon');

  assert.equal(asphalt.spec.surface, 'asphalt');
  assert.equal(desert.spec.surface, 'desert-sand');
  assert.equal(monsoon.spec.surface, 'mud');
});
