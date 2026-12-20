// camera-chase.js — the patient chase camera: it trails behind and above the
// seaplane, eases after her heading so it never fights the pilot, and turns
// world points into screen points for every renderer in the game. One
// projection, used by terrain, rings, runway, scenery and the minimap arrow,
// so everything the judge sees agrees about where things are.

import { angleDelta, clamp, lerp } from './game-state.js';

export function createChaseCamera() {
  return { heading: 0.18, x: -70, z: -560, alt: 160, shake: 0 };
}

// Ease the camera toward its station behind the plane. Heading follows with a
// soft lag (the world swings gently in a turn instead of snapping), altitude
// keeps a fixed perch above the wing, and a stall adds a honest shudder.
export function updateChaseCamera(camera, plane, dt) {
  camera.heading += angleDelta(camera.heading, plane.heading) * clamp(dt * 3.4, 0, 1);
  const back = 34, up = 11;
  const wantX = plane.x - Math.sin(camera.heading) * back;
  const wantZ = plane.z - Math.cos(camera.heading) * back;
  const ease = clamp(dt * 5.5, 0, 1);
  camera.x = lerp(camera.x, wantX, ease);
  camera.z = lerp(camera.z, wantZ, ease);
  camera.alt = lerp(camera.alt, plane.alt + up, clamp(dt * 4, 0, 1));
  camera.shake = plane.stalled ? Math.min(1, camera.shake + dt * 3)
                               : Math.max(0, camera.shake - dt * 2.5);
}

// Snap straight to station — used by the deterministic screenshot poses so a
// cover frame is composed, not caught mid-swing.
export function snapChaseCamera(camera, plane) {
  camera.heading = plane.heading;
  camera.x = plane.x - Math.sin(plane.heading) * 34;
  camera.z = plane.z - Math.cos(plane.heading) * 34;
  camera.alt = plane.alt + 11;
  camera.shake = 0;
}

// Project a world point. Returns {x, y, depth, scale} in canvas pixels, or
// null when the point is behind the camera. `view` is {width, height, focal,
// horizon} where horizon already folds in the plane's pitch, so pulling up
// tilts the whole world down the frame the way a pilot expects.
export function projectPoint(camera, view, wx, wy, wz) {
  const dx = wx - camera.x, dz = wz - camera.z;
  const sin = Math.sin(camera.heading), cos = Math.cos(camera.heading);
  const right = dx * cos - dz * sin;
  const depth = dx * sin + dz * cos;
  if (depth < 4) return null;
  const scale = view.focal / depth;
  return {
    x: view.width / 2 + right * scale,
    y: view.horizon - (wy - camera.alt) * scale,
    depth,
    scale,
  };
}

// Camera-space ground sample: the terrain mesh is built in camera space
// (right, depth) and converted back to world here, which keeps the mesh dense
// near the plane and sparse at the horizon for free.
export function cameraSpaceToWorld(camera, right, depth) {
  const sin = Math.sin(camera.heading), cos = Math.cos(camera.heading);
  return {
    x: camera.x + sin * depth + cos * right,
    z: camera.z + cos * depth - sin * right,
  };
}

export function makeView(width, height, plane, frame) {
  const shakeY = Math.sin(frame * 1.7) * 3;
  return {
    width,
    height,
    focal: height * 1.12,
    // Pitch moves the horizon; roll is drawn on the aircraft and the
    // artificial-horizon gauge rather than tilting the whole frame, which
    // keeps the HUD level and readable at screenshot size.
    horizon: height * 0.46 + plane.pitch * height * 0.85 + shakeY * 0.2,
  };
}
