import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getMultiplayerGridOffset,
  interpolatePeerTransform,
  isValidRoomCode,
  lerpAngle,
  normalizeRoomCode,
  parseLanServerUrl,
  sanitizeCarId,
  sanitizeMapId,
  sanitizePeerState,
  sanitizePlayerName,
} from './multiplayerProtocol';

test('room code normalization and validation accept valid LAN codes and reject invalid input', () => {
  assert.equal(normalizeRoomCode(' a7k2 '), 'A7K2');
  assert.equal(normalizeRoomCode('ab-c9!'), 'ABC9');
  assert.equal(isValidRoomCode('A7K2'), true);
  assert.equal(isValidRoomCode('A7'), false);
  assert.equal(isValidRoomCode(''), false);
});

test('player names, cars, maps, and peer telemetry sanitize safely against bad input', () => {
  assert.equal(sanitizePlayerName('  Alex <Driver>\n '), 'Alex Driver');
  assert.equal(sanitizePlayerName(''), 'Driver');
  assert.equal(sanitizeCarId('koenigsegg'), 'koenigsegg');
  assert.equal(sanitizeCarId('invalid_car'), 'lamborghini');
  assert.equal(sanitizeMapId('coastal-city'), 'coastal-city');
  assert.equal(sanitizeMapId('mars'), 'zigzag-drag');

  const clean = sanitizePeerState(
    {
      id: 'spoofed_other_id',
      name: 'Rival',
      carId: 'koenigsegg',
      x: 12.5,
      y: 2,
      z: 99,
      vx: Number.NaN,
      vz: 40,
      heading: 1.5,
      speedKmh: 9999,
      brakeLights: true,
    },
    'real_sender_123',
    'Fallback',
    'bmw',
    1000
  );
  assert.ok(clean);
  assert.equal(clean.id, 'real_sender_123');
  assert.equal(clean.carId, 'koenigsegg');
  assert.equal(clean.vx, 0);
  assert.equal(clean.speedKmh, 600);
  assert.equal(clean.brakeLights, true);
});

test('lerpAngle wraps cleanly across +/-PI without 360 degree snapping', () => {
  const result = lerpAngle(Math.PI - 0.1, -Math.PI + 0.1, 0.5);
  assert.ok(Math.abs(Math.abs(result) - Math.PI) < 0.02);
});

test('interpolatePeerTransform advances smoothly with dead-reckoning', () => {
  const next = interpolatePeerTransform(
    { x: 0, y: 0, z: 0, heading: 0, pitch: 0, roll: 0 },
    {
      id: 'p1',
      name: 'Rival',
      carId: 'lamborghini',
      x: 10,
      y: 1,
      z: 20,
      vx: 0,
      vz: 10,
      heading: 0.2,
      speedKmh: 90,
      updatedAt: 1000,
    },
    0.05,
    1100
  );
  assert.ok(next.x > 0 && next.x < 10);
  assert.ok(next.z > 0 && next.z < 22);
  assert.ok(next.heading > 0 && next.heading < 0.2);
});

test('multiplayer grid offsets separate players into non-overlapping lanes', () => {
  const p0 = getMultiplayerGridOffset(0, 4);
  const p1 = getMultiplayerGridOffset(1, 4);
  const p2 = getMultiplayerGridOffset(2, 4);
  assert.notEqual(p0.lateral, p1.lateral);
  assert.ok(p2.back > p0.back);
  assert.deepEqual(getMultiplayerGridOffset(0, 1), { lateral: 0, back: 0 });
});

test('parseLanServerUrl validates host IP addresses and blocks unsafe schemes', () => {
  const ip = parseLanServerUrl('192.168.43.1:3000');
  assert.equal(ip.ok, true);
  if (ip.ok) {
    assert.equal(ip.httpBase, 'http://192.168.43.1:3000');
    assert.equal(ip.wsUrl, 'ws://192.168.43.1:3000/ws/lan');
  }

  const bad = parseLanServerUrl('javascript:alert(1)');
  assert.equal(bad.ok, false);
});
