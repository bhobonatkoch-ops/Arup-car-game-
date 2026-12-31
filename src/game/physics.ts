import { MAX_SPEED_KMH } from './cars';
import { queryTrackAt, sampleTerrainHeight, type TrackData } from './maps';
import type {
  CarSpec,
  DrivingMode,
  InputState,
  SurfaceType,
  TransmissionMode,
  VehiclePhysicsState,
  WorldCollider,
} from './types';

export const GEAR_MAX_SPEED_KMH = [0, 108, 178, 256, 342, 428, MAX_SPEED_KMH];
export const REVERSE_MAX_SPEED_KMH = 92;

export const SURFACE_TRACTION: Record<SurfaceType, { grip: number; drag: number }> = {
  asphalt: { grip: 1.0, drag: 0.0 },
  concrete: { grip: 0.94, drag: 0.004 },
  'desert-sand': { grip: 0.72, drag: 0.018 },
  sand: { grip: 0.68, drag: 0.024 },
  grass: { grip: 0.76, drag: 0.02 },
  mud: { grip: 0.64, drag: 0.028 },
  puddle: { grip: 0.52, drag: 0.04 },
  water: { grip: 0.44, drag: 0.075 },
  offroad: { grip: 0.62, drag: 0.028 },
};

export interface PhysicsStepResult {
  collided: boolean;
  collisionSeverity: number;
  glassJustBroke: boolean;
  gearChanged: boolean;
  finished: boolean;
  driftBanked: number;
}

export function createInitialVehicleState(
  track: TrackData,
  car: CarSpec
): VehiclePhysicsState {
  const start = track.samples[0];
  const heading = Math.atan2(start.tx, start.tz);

  return {
    x: start.x,
    y: start.y,
    z: start.z,
    vx: 0,
    vz: 0,
    speedMs: 0,
    speedKmh: 0,
    displaySpeedKmh: 0,
    heading,
    angularVelocity: 0,
    steerAngle: 0,
    visualSteer: 0,
    gear: 1,
    rpm: car.idleRpm,
    shiftTimer: 0,
    throttle: 0,
    brake: 0,
    handbrake: 0,
    nitro: 100,
    nitroActive: false,
    isDrifting: false,
    driftAngle: 0,
    driftScore: 0,
    driftCombo: 1,
    driftBankTimer: 0,
    activeDriftPoints: 0,
    wheelSpin: 0,
    suspensionBounce: 0,
    suspensionVelocity: 0,
    bodyPitch: 0,
    bodyRoll: 0,
    distanceTraveled: 0,
    trackProgress: 0,
    lateralOffset: 0,
    trackIndex: 0,
    surface: track.spec.surface,
    isOffRoad: false,
    isBrakingLights: false,
    isReversingLights: false,
    damage: {
      frontBumper: 0,
      bonnet: 0,
      frontPanels: 0,
      windows: 0,
      total: 0,
      glassBrokenPlayed: false,
    },
    collisionImpulse: 0,
    collisionCooldown: 0,
    startupTimer: 1.65,
    exhaustFlare: 0,
    engineOn: true,
  };
}

export function computeTargetAccelMs2(speedKmh: number, gear: number): number {
  if (gear <= 0) return 0;
  const gMax = GEAR_MAX_SPEED_KMH[gear] ?? MAX_SPEED_KMH;
  const ratio = Math.min(1, Math.max(0, speedKmh / gMax));
  const launchBoost = speedKmh < 105 ? 1.0 : Math.max(0.56, 1 - (speedKmh - 105) / 880);
  const gearFactor = 1.02 - (gear - 1) * 0.045;
  const redlineTaper = ratio > 0.96 ? Math.max(0.32, 1 - (ratio - 0.96) / 0.08) : 1.0;
  return 17.75 * launchBoost * gearFactor * redlineTaper;
}

function registerCollision(
  state: VehiclePhysicsState,
  car: CarSpec,
  severity: number,
  result: PhysicsStepResult
): void {
  const liveSpeedKmh = Math.hypot(state.vx, state.vz) * 3.6;
  if (state.collisionCooldown > 0 || Math.max(state.speedKmh, liveSpeedKmh) < 16) return;
  state.collisionCooldown = 0.28;
  state.collisionImpulse = Math.max(state.collisionImpulse, severity);
  result.collided = true;
  result.collisionSeverity = severity;

  const dmgAdd = severity * 0.28 * (1 / Math.max(0.85, car.handling.massFactor * 0.9));
  state.damage.frontBumper = Math.min(1, state.damage.frontBumper + dmgAdd * 1.35);
  state.damage.bonnet = Math.min(1, state.damage.bonnet + dmgAdd * 0.95);
  state.damage.frontPanels = Math.min(1, state.damage.frontPanels + dmgAdd * 1.05);
  state.damage.windows = Math.min(1, state.damage.windows + dmgAdd * 0.85);
  state.damage.total = Math.min(
    1,
    (state.damage.frontBumper +
      state.damage.bonnet +
      state.damage.frontPanels +
      state.damage.windows) *
      0.25
  );

  if (state.damage.windows > 0.58 && !state.damage.glassBrokenPlayed) {
    state.damage.glassBrokenPlayed = true;
    result.glassJustBroke = true;
  }

  if (severity > 0.35) {
    state.activeDriftPoints = 0;
    state.driftCombo = 1;
    state.driftBankTimer = 0;
  }
}

export function stepVehiclePhysics(
  state: VehiclePhysicsState,
  input: InputState,
  car: CarSpec,
  track: TrackData,
  dtRaw: number,
  options: {
    drivingMode: DrivingMode;
    transmission: TransmissionMode;
    colliders?: WorldCollider[];
  }
): PhysicsStepResult {
  const dt = Math.min(0.05, Math.max(0.001, dtRaw));
  const result: PhysicsStepResult = {
    collided: false,
    collisionSeverity: 0,
    glassJustBroke: false,
    gearChanged: false,
    finished: false,
    driftBanked: 0,
  };

  if (state.startupTimer > 0) state.startupTimer = Math.max(0, state.startupTimer - dt);
  if (state.collisionCooldown > 0) state.collisionCooldown = Math.max(0, state.collisionCooldown - dt);
  if (state.shiftTimer > 0) state.shiftTimer = Math.max(0, state.shiftTimer - dt);
  state.collisionImpulse = Math.max(0, state.collisionImpulse - dt * 3.5);
  state.exhaustFlare = Math.max(0, state.exhaustFlare - dt * 4.5);

  // Manual gear shifts
  if (input.shiftUpQueued) {
    input.shiftUpQueued = false;
    if (state.gear < 6) {
      state.gear += 1;
      state.shiftTimer = 0.09;
      state.exhaustFlare = 1.0;
      result.gearChanged = true;
    }
  }
  if (input.shiftDownQueued) {
    input.shiftDownQueued = false;
    if (state.gear > -1) {
      state.gear -= 1;
      state.shiftTimer = 0.09;
      state.exhaustFlare = 0.85;
      result.gearChanged = true;
    }
  }

  if (input.reverse && state.speedKmh < 6 && state.gear >= 0) {
    state.gear = -1;
    result.gearChanged = true;
  } else if (input.accel && state.gear === -1 && state.speedKmh < 12) {
    state.gear = 1;
    result.gearChanged = true;
  } else if (input.accel && state.gear === 0) {
    state.gear = 1;
    result.gearChanged = true;
  }

  const surfaceProps = SURFACE_TRACTION[state.surface] || SURFACE_TRACTION.asphalt;
  const fwdX = Math.sin(state.heading);
  const fwdZ = Math.cos(state.heading);
  const rightX = Math.cos(state.heading);
  const rightZ = -Math.sin(state.heading);

  let forwardVel = state.vx * fwdX + state.vz * fwdZ;
  let lateralVel = state.vx * rightX + state.vz * rightZ;

  const targetThrottle = state.engineOn && (input.accel || (input.reverse && state.gear === -1)) ? 1 : 0;
  const targetBrake = input.brake || (input.reverse && forwardVel > 2) ? 1 : 0;
  state.throttle += (targetThrottle - state.throttle) * Math.min(1, dt * 12);
  state.brake += (targetBrake - state.brake) * Math.min(1, dt * 14);
  state.handbrake = input.handbrake ? 1 : 0;

  const canNitro = input.nitro && state.nitro > 1 && state.throttle > 0.2 && state.gear > 0;
  state.nitroActive = canNitro;
  if (canNitro) {
    state.nitro = Math.max(0, state.nitro - dt * 28);
    state.exhaustFlare = Math.max(state.exhaustFlare, 0.8);
  } else {
    state.nitro = Math.min(100, state.nitro + dt * (state.isDrifting ? 14 : 3.2));
  }

  const speedAbsKmh = Math.abs(forwardVel) * 3.6;
  let longitudinalAccel = 0;

  if (state.shiftTimer <= 0.01) {
    if (state.gear > 0 && state.throttle > 0 && !input.reverse) {
      const gMaxKmh = GEAR_MAX_SPEED_KMH[state.gear] ?? MAX_SPEED_KMH;
      if (speedAbsKmh < gMaxKmh) {
        longitudinalAccel += computeTargetAccelMs2(speedAbsKmh, state.gear) * state.throttle;
        if (state.nitroActive) longitudinalAccel *= 1.38;
      } else {
        longitudinalAccel -= 4.2;
      }
    } else if (state.gear === -1 && (input.reverse || input.accel)) {
      if (speedAbsKmh < REVERSE_MAX_SPEED_KMH) {
        longitudinalAccel -= 11.5 * Math.max(state.throttle, input.reverse ? 1 : 0);
      }
    }
  }

  if (state.throttle < 0.05 && Math.abs(forwardVel) > 0.1) {
    longitudinalAccel -= Math.sign(forwardVel) * (1.85 + Math.abs(forwardVel) * 0.032);
  }

  if (state.brake > 0.05) {
    if (Math.abs(forwardVel) > 0.4) {
      longitudinalAccel -=
        Math.sign(forwardVel) * 24.5 * state.brake * Math.min(1.15, surfaceProps.grip + 0.15);
    } else if (input.brake && !input.reverse) {
      forwardVel *= 0.8;
    }
  }

  if (state.handbrake > 0 && Math.abs(forwardVel) > 0.5) {
    longitudinalAccel -= Math.sign(forwardVel) * 11.0;
  }

  const aeroDrag =
    0.00015 * forwardVel * Math.abs(forwardVel) + surfaceProps.drag * forwardVel * 2.2;
  longitudinalAccel -= aeroDrag;
  forwardVel += longitudinalAccel * dt;

  const maxMs = MAX_SPEED_KMH / 3.6;
  const maxRevMs = REVERSE_MAX_SPEED_KMH / 3.6;
  forwardVel = Math.max(-maxRevMs, Math.min(maxMs, forwardVel));

  if (options.transmission === 'assisted' && state.gear > 0) {
    const gMax = GEAR_MAX_SPEED_KMH[state.gear] ?? MAX_SPEED_KMH;
    const prevMax = state.gear > 1 ? GEAR_MAX_SPEED_KMH[state.gear - 1] : 0;
    const kmh = Math.max(0, forwardVel * 3.6);
    if (kmh > gMax * 0.94 && state.gear < 6 && state.shiftTimer <= 0) {
      state.gear += 1;
      state.shiftTimer = 0.075;
      state.exhaustFlare = 0.75;
      result.gearChanged = true;
    } else if (kmh < prevMax * 0.72 && state.gear > 1 && state.shiftTimer <= 0) {
      state.gear -= 1;
      state.shiftTimer = 0.075;
      result.gearChanged = true;
    }
  }

  const steerInput = (input.left ? 1 : 0) - (input.right ? 1 : 0);
  const steerLerp = steerInput !== 0 ? 7.8 * car.handling.steerResponse : 11.5;
  state.visualSteer += (steerInput - state.visualSteer) * Math.min(1, dt * steerLerp);

  const speedFactor = Math.min(1, Math.abs(forwardVel) / 14);
  const highSpeedSteerDamp =
    1 / (1 + Math.max(0, speedAbsKmh - 95) * (0.0085 / car.handling.aeroStability));
  state.steerAngle = state.visualSteer * (0.56 * highSpeedSteerDamp);

  const dirSign = forwardVel >= -0.2 ? 1 : -1;
  const driftSteerBoost = state.handbrake > 0 ? 1.52 : state.isDrifting ? 1.24 : 1.0;
  const assistStabilize = options.drivingMode === 'assisted' ? 0.92 : 1.0;
  const targetAngVel =
    state.visualSteer *
    2.25 *
    car.handling.steerResponse *
    highSpeedSteerDamp *
    speedFactor *
    driftSteerBoost *
    assistStabilize *
    dirSign;

  state.angularVelocity +=
    (targetAngVel - state.angularVelocity) * Math.min(1, dt * (state.handbrake > 0 ? 8.5 : 10.5));
  state.heading += state.angularVelocity * dt;

  const baseLateralGrip =
    (6.8 * car.handling.grip * surfaceProps.grip) / (state.handbrake > 0 ? 3.4 : 1.0);
  const driftGripMod =
    Math.abs(state.visualSteer) > 0.3 && speedAbsKmh > 65 ? 1 / car.handling.driftFactor : 1.0;
  const effectiveGrip =
    baseLateralGrip * driftGripMod * (options.drivingMode === 'assisted' ? 1.18 : 1.0);

  lateralVel *= Math.exp(-effectiveGrip * dt);

  if (state.handbrake > 0 && Math.abs(state.visualSteer) > 0.2 && speedAbsKmh > 35) {
    lateralVel -= state.visualSteer * forwardVel * 0.22 * dt * 4.5;
  }

  const newFwdX = Math.sin(state.heading);
  const newFwdZ = Math.cos(state.heading);
  const newRightX = Math.cos(state.heading);
  const newRightZ = -Math.sin(state.heading);

  state.vx = newFwdX * forwardVel + newRightX * lateralVel;
  state.vz = newFwdZ * forwardVel + newRightZ * lateralVel;

  const prevX = state.x;
  const prevZ = state.z;
  state.x += state.vx * dt;
  state.z += state.vz * dt;
  state.distanceTraveled += Math.hypot(state.x - prevX, state.z - prevZ);

  // Track query & surface update (NO road barriers — full off-road driving allowed!)
  const hit = queryTrackAt(track, state.x, state.z, state.trackIndex);
  state.trackIndex = hit.index;
  state.lateralOffset = hit.lateralOffset;
  state.trackProgress = hit.progress;
  state.surface = hit.surface;
  state.isOffRoad = hit.isOffRoad;

  // Environmental object collision detection (trees, buildings, rocks, streetlights)
  const colliders = options.colliders;
  if (colliders && colliders.length > 0) {
    const carRadius = Math.max(car.width, car.length) * 0.36;
    for (let i = 0; i < colliders.length; i++) {
      const col = colliders[i];
      const dx = state.x - col.x;
      const dz = state.z - col.z;
      const minDist = col.radius + carRadius;
      const dSq = dx * dx + dz * dz;
      if (dSq < minDist * minDist && dSq > 0.0001) {
        const dist = Math.sqrt(dSq);
        const nx = dx / dist;
        const nz = dz / dist;
        const overlap = minDist - dist;
        state.x += nx * overlap;
        state.z += nz * overlap;

        const vn = state.vx * nx + state.vz * nz;
        if (vn < 0) {
          const bounce = Math.max(3.5, -vn * 0.42);
          state.vx -= nx * (vn - bounce);
          state.vz -= nz * (vn - bounce);
          state.vx *= 0.8;
          state.vz *= 0.8;
          const severity = Math.min(1, Math.max(0.18, Math.abs(vn) / 28 + speedAbsKmh / 480));
          registerCollision(state, car, severity, result);
        }
      }
    }
  }

  // Far NATURAL outer world boundary only (deep ocean water or distant mountain ridges ~125m away)
  const maxRight = track.spec.hasOcean ? 74 : 124;
  const maxLeft = 124;
  if (hit.lateralOffset > maxRight || hit.lateralOffset < -maxLeft) {
    const sign = hit.lateralOffset > maxRight ? 1 : -1;
    const limit = sign > 0 ? maxRight : maxLeft;
    const excess = Math.abs(hit.lateralOffset) - limit;
    state.x -= hit.sample.nx * sign * excess;
    state.z -= hit.sample.nz * sign * excess;
    const vn = state.vx * hit.sample.nx + state.vz * hit.sample.nz;
    state.vx -= hit.sample.nx * sign * Math.abs(vn) * 1.15;
    state.vz -= hit.sample.nz * sign * Math.abs(vn) * 1.15;
    state.vx *= 0.85;
    state.vz *= 0.85;
  }

  // Smooth ground height synced with exact signed terrain elevation (beach slope, river bed, meadows, dunes)
  const targetY = sampleTerrainHeight(
    track,
    hit.roadY,
    hit.lateralOffset,
    state.x,
    state.z
  );
  const unevenAmp = state.isOffRoad
    ? 0.12
    : track.spec.id === 'green-monsoon' || track.spec.id === 'open-nature'
      ? 0.08
      : track.spec.id === 'desert-drift'
        ? 0.06
        : 0.022;
  const roadMicroBump =
    Math.sin(state.distanceTraveled * 0.65) * unevenAmp * Math.min(1, speedAbsKmh / 110);
  state.y = targetY;

  const targetBounce = roadMicroBump + (result.collided ? -result.collisionSeverity * 0.16 : 0);
  const kSpring = 65 * car.handling.suspensionStiffness;
  const cDamp = 9.2;
  const springForce = (targetBounce - state.suspensionBounce) * kSpring;
  state.suspensionVelocity += (springForce - state.suspensionVelocity * cDamp) * dt;
  state.suspensionBounce = Math.max(
    -0.24,
    Math.min(0.24, state.suspensionBounce + state.suspensionVelocity * dt)
  );

  const targetPitch = Math.max(-0.065, Math.min(0.065, longitudinalAccel * -0.0028));
  const targetRoll = Math.max(
    -0.085,
    Math.min(0.085, -lateralVel * 0.0065 - state.angularVelocity * 0.032)
  );
  state.bodyPitch += (targetPitch - state.bodyPitch) * Math.min(1, dt * 8.5);
  state.bodyRoll += (targetRoll - state.bodyRoll) * Math.min(1, dt * 9.5);

  state.speedMs = Math.hypot(state.vx, state.vz);
  state.speedKmh = Math.min(MAX_SPEED_KMH, state.speedMs * 3.6);
  state.displaySpeedKmh += (state.speedKmh - state.displaySpeedKmh) * Math.min(1, dt * 14);
  state.wheelSpin += (forwardVel / Math.max(0.25, car.wheelRadius)) * dt;

  const slipAngle =
    state.speedMs > 8 ? Math.atan2(lateralVel, Math.max(1, Math.abs(forwardVel))) : 0;
  state.driftAngle = slipAngle;
  state.isDrifting = Math.abs(slipAngle) > 0.14 && state.speedKmh > 38 && !result.collided;

  if (state.isDrifting) {
    const surfaceBonus =
      state.surface === 'desert-sand' || state.surface === 'sand'
        ? 1.35
        : state.surface === 'mud' || state.surface === 'grass'
          ? 1.25
          : 1.0;
    state.activeDriftPoints += Math.abs(slipAngle) * state.speedKmh * 1.4 * surfaceBonus * dt;
    state.driftBankTimer = 1.65;
    state.driftCombo = Math.min(5, 1 + Math.floor(state.activeDriftPoints / 180));
  } else if (state.driftBankTimer > 0) {
    state.driftBankTimer -= dt;
    if (state.driftBankTimer <= 0 && state.activeDriftPoints > 0) {
      const banked = Math.round(state.activeDriftPoints * state.driftCombo);
      state.driftScore += banked;
      result.driftBanked = banked;
      state.activeDriftPoints = 0;
      state.driftCombo = 1;
    }
  }

  if (!state.engineOn) {
    state.rpm += (0 - state.rpm) * Math.min(1, dt * 7);
  } else if (state.gear === 0) {
    const revTarget = car.idleRpm + state.throttle * (car.redlineRpm - car.idleRpm) * 0.92;
    state.rpm += (revTarget - state.rpm) * Math.min(1, dt * 8);
  } else if (state.gear === -1) {
    const ratio = Math.min(1, state.speedKmh / REVERSE_MAX_SPEED_KMH);
    const revTarget = car.idleRpm + ratio * (car.redlineRpm - car.idleRpm) * 0.85;
    state.rpm += (revTarget - state.rpm) * Math.min(1, dt * 10);
  } else {
    const gMax = GEAR_MAX_SPEED_KMH[state.gear] ?? MAX_SPEED_KMH;
    const gPrev = state.gear > 1 ? GEAR_MAX_SPEED_KMH[state.gear - 1] * 0.68 : 0;
    const span = Math.max(25, gMax - gPrev);
    const rawRatio = Math.max(0, Math.min(1.02, (state.speedKmh - gPrev) / span));
    const idleMix = state.startupTimer > 0.6 ? 0.28 : 0;
    const targetRpm =
      car.idleRpm +
      (car.redlineRpm - car.idleRpm) * Math.max(idleMix, rawRatio * 0.94 + state.throttle * 0.06);
    state.rpm += (targetRpm - state.rpm) * Math.min(1, dt * 12);
  }

  state.isBrakingLights = state.brake > 0.1 || state.handbrake > 0.1;
  state.isReversingLights = state.gear === -1 && state.speedKmh > 1;

  if (state.trackProgress >= 0.996 && hit.distanceMeters >= track.totalLength - 22) {
    result.finished = true;
  }

  return result;
}
