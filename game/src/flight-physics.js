// flight-physics.js — how the little seaplane actually flies: throttle sets
// the energy, pitch trades speed for height, roll banks into a turn, and the
// wing stalls honestly when a pilot gets greedy and slow. Fuel burns with
// throttle, hard arrivals bend the hull, and a gentle touchdown on the strip
// (or on calm water, she is a seaplane) ends the sortie in one piece.

import { WORLD, clamp, showMessage } from './game-state.js';
import { terrainHeight, onRunway, RUNWAY } from './terrain-world.js';

const KNOTS_TO_MS = 0.514;

// One physics step. `input` is {throttleDelta, pitchInput, rollInput} each in
// -1..1 (pitchInput + = pull up). Returns events: 'landed' | 'crashed' | null.
export function stepFlight(state, input, dt) {
  const p = state.plane;
  if (p.onGround) return null;

  // Throttle lever moves at a human speed; an empty tank means a glider.
  p.throttle = clamp(p.throttle + input.throttleDelta * dt * 0.55, 0, 1);
  const power = p.fuel > 0 ? p.throttle : 0;
  p.fuel = Math.max(0, p.fuel - dt * (0.25 + power * 1.15));
  if (p.fuel === 0 && !state.fuelWarned) {
    state.fuelWarned = true;
    showMessage(state, 'FUEL EMPTY — GLIDE HER HOME', 4);
  }

  // Roll answers first, then the bank does the turning — like a real wing.
  const targetRoll = input.rollInput * 0.95;
  p.roll += clamp(targetRoll - p.roll, -dt * 2.6, dt * 2.6);
  const turnRate = Math.tan(p.roll) * 9.81 / Math.max(18, p.speed * KNOTS_TO_MS);
  p.heading += turnRate * dt;

  // Pitch: elevator authority fades as speed decays toward the stall.
  const authority = clamp((p.speed - 34) / 70, 0.38, 1);
  p.pitch = clamp(p.pitch + input.pitchInput * dt * 0.9 * authority, -0.52, 0.46);
  p.pitch += clamp(-p.pitch, -dt * 0.12, dt * 0.12); // gentle self-trim

  // Stall: below stall speed the wing lets go, nose drops, height pays.
  p.stalled = p.speed < WORLD.stallSpeed;
  if (p.stalled) p.pitch = clamp(p.pitch - dt * 0.9, -0.55, 0.46);

  // Energy: engine pushes toward a throttle-set speed, climbing bleeds it,
  // diving buys it back. Drag caps the dive.
  const thrustSpeed = 34 + power * (WORLD.maxSpeed - 34);
  p.speed += (thrustSpeed - p.speed) * dt * 0.32;
  p.speed -= Math.sin(p.pitch) * dt * 46;
  p.speed = clamp(p.speed, 24, 196);

  const forwardMs = p.speed * KNOTS_TO_MS;
  const climbMs = Math.sin(p.pitch) * forwardMs * (p.stalled ? 0.25 : 1)
                - (p.stalled ? 7.5 : 0.6);
  p.verticalSpeed = climbMs;
  p.x += Math.sin(p.heading) * forwardMs * dt;
  p.z += Math.cos(p.heading) * forwardMs * dt;
  p.alt += climbMs * dt;
  if (p.alt > WORLD.ceiling) { p.alt = WORLD.ceiling; p.pitch = Math.min(p.pitch, 0); }
  p.propAngle += dt * (6 + power * 46);

  // Soft world edge: a kind headwind turns the patrol back to the islands.
  const range = Math.hypot(p.x, p.z - 600);
  if (range > 2400) {
    showMessage(state, 'EDGE OF THE PATROL AREA — TURN BACK', 2);
    p.heading += Math.sign(Math.sin(Math.atan2(-p.x, 600 - p.z) - p.heading)) * dt * 0.5;
  }

  return checkGroundContact(state);
}

// Touchdown judgement, shared by strip, meadow and water. A seaplane may
// alight on the sea; anywhere else, slope and sink rate decide the bill.
function checkGroundContact(state) {
  const p = state.plane;
  const ground = terrainHeight(p.x, p.z);
  const surface = Math.max(ground, 0);
  if (p.alt > surface + 1.2) return null;

  const sink = -p.verticalSpeed;
  const onStrip = onRunway(p.x, p.z);
  const onWater = ground < 0;
  const aligned = Math.abs(Math.sin(p.heading - RUNWAY.heading)) < 0.34;
  p.alt = surface + 1.2;

  const gentle = sink < 3.2 && p.speed < 86 && Math.abs(p.roll) < 0.42;
  if (gentle && (onWater || onStrip)) {
    p.onGround = true;
    state.landing = {
      quality: onStrip && aligned && sink < 1.6 && p.speed < 72 ? 'greased'
             : onStrip ? 'firm' : 'water',
      sink, speed: p.speed, onStrip,
    };
    return 'landed';
  }
  if (sink < 6.5 && p.speed < 104 && (onWater || onStrip || ground < 30)) {
    // A heavy arrival: she survives, the hull pays, the sortie ends.
    p.hull = Math.max(8, p.hull - Math.round(sink * 9 + Math.max(0, p.speed - 80)));
    p.onGround = true;
    state.landing = { quality: 'heavy', sink, speed: p.speed, onStrip };
    return 'landed';
  }
  p.hull = 0;
  p.onGround = true;
  state.landing = { quality: 'crashed', sink, speed: p.speed, onStrip };
  return 'crashed';
}

// Drop a mail sack: it keeps the plane's velocity, then gravity and a light
// dawn breeze argue over where it lands. Scoring lives in missions.js.
export function dropParcel(state) {
  const p = state.plane;
  const v = p.speed * KNOTS_TO_MS;
  state.parcels.push({
    x: p.x, z: p.z, alt: p.alt - 2,
    vx: Math.sin(p.heading) * v * 0.82,
    vz: Math.cos(p.heading) * v * 0.82,
    vy: p.verticalSpeed,
  });
}

export function stepParcels(state, dt) {
  const landed = [];
  for (const parcel of state.parcels) {
    parcel.vy -= 22 * dt;                    // a sack with a small drag chute
    parcel.vx *= 1 - dt * 0.55;
    parcel.vz *= 1 - dt * 0.55;
    parcel.x += parcel.vx * dt;
    parcel.z += parcel.vz * dt;
    parcel.alt += parcel.vy * dt;
    const ground = Math.max(terrainHeight(parcel.x, parcel.z), 0);
    if (parcel.alt <= ground + 0.5) landed.push(parcel);
  }
  state.parcels = state.parcels.filter((parcel) => !landed.includes(parcel));
  for (const parcel of landed) {
    state.splashes.push({ x: parcel.x, z: parcel.z, alt: parcel.alt, age: 0 });
  }
  return landed;
}
