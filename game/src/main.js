// main.js — Dawn Patrol's conductor: canvas sizing, keyboard and mouse input,
// the fixed-step flight loop, the dawn sky and projected terrain renderer,
// rings / runway / scenery drawing, and the title, help, pause and results
// screens. Deterministic screenshot poses (?shot=flight|title|landing|win)
// arrange real game states so the cover frame shows the whole game at once.

import { MISSIONS, WORLD, createSortie, clamp, lerp, showMessage } from './game-state.js';
import { terrainHeight, groundColour, buildScenery, RINGS, DROP_ZONES, RUNWAY } from './terrain-world.js';
import { stepFlight, dropParcel, stepParcels } from './flight-physics.js';
import { checkObjectives, resolveTouchdown, currentObjective } from './missions.js';
import { createChaseCamera, updateChaseCamera, snapChaseCamera, projectPoint, cameraSpaceToWorld, makeView } from './camera-chase.js';
import { drawSeaplane } from './aircraft-model.js';
import { drawHud, headingDegrees } from './hud-instruments.js';
import { createSoundSynth } from './sound-synth.js';

const canvas = document.getElementById('sky');
const ctx = canvas.getContext('2d');
const statusLine = document.getElementById('status');
const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') || 1) || 1;
const shot = params.get('shot');
const scenery = buildScenery(seed);
const sound = createSoundSynth();
const camera = createChaseCamera();

let state = createSortie(0, seed);
let lastTimestamp = 0;
let accumulator = 0;

function resizeCanvas() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(innerWidth * dpr);
  canvas.height = Math.round(innerHeight * dpr);
}
addEventListener('resize', resizeCanvas);
resizeCanvas();

function startMission(index) {
  const keepScreen = 'flying';
  state = createSortie(index, seed);
  state.screen = keepScreen;
  snapChaseCamera(camera, state.plane);
  showMessage(state, MISSIONS[index].goal, 4.2);
  statusLine.textContent = `${MISSIONS[index].name} started. ${MISSIONS[index].goal}`;
}

function backToTitle() {
  const index = state.missionIndex;
  state = createSortie(index, seed);
  state.screen = 'title';
  snapChaseCamera(camera, state.plane);
}

// ---- deterministic screenshot poses: real states, composed -----------------
function poseForShot() {
  if (!shot) { snapChaseCamera(camera, state.plane); return; }
  const p = state.plane;
  if (shot === 'title') {
    state.screen = 'title';
    Object.assign(p, { x: -30, z: -330, alt: 165, heading: 0.32, pitch: 0.03, roll: -0.14, speed: 118, throttle: 0.72 });
  } else if (shot === 'landing') {
    state = createSortie(2, seed);
    state.screen = 'flying';
    state.time = 74; state.score = 420;
    Object.assign(state.plane, { x: 104, z: -365, alt: 40, heading: 0.07, pitch: -0.055, roll: 0.05, speed: 71, throttle: 0.34, fuel: 63, verticalSpeed: -2.1 });
    showMessage(state, 'FINAL · 71 KT · SINK GENTLE — FLARE OVER THE NUMBERS', 99);
  } else if (shot === 'win') {
    state = createSortie(0, seed);
    state.screen = 'results';
    state.finished = true; state.won = true; state.grade = 'S';
    state.time = 118; state.objectivesDone = 8; state.objectiveIndex = 8;
    state.score = 2914;
    state.scoreLines = [['Rings threaded', 2210], ['Time bonus', 128], ['Hull bonus', 196], ['Fuel bonus', 58], ['Centred-ring style', 322]];
    Object.assign(state.plane, { x: 90, z: 60, alt: 128, heading: 0.5, pitch: 0.02, roll: -0.2, speed: 112, throttle: 0.66, hull: 98, fuel: 58, verticalSpeed: 0.6 });
  } else { // flight — the cover: ring ahead, harbour below, instruments lit
    state = createSortie(0, seed);
    state.screen = 'flying';
    state.time = 46; state.score = 940;
    state.objectivesDone = 2; state.objectiveIndex = 2;
    state.scoreLines = [['Rings threaded', 940]];
    // On the line from ring 2 toward ring 3, banked gently into the turn,
    // with the west ridge island and harbour coast spread below.
    Object.assign(state.plane, { x: -305, z: 605, alt: 192, heading: -0.93, pitch: 0.015, roll: -0.24, speed: 124, throttle: 0.74, fuel: 81, verticalSpeed: 1.8 });
    showMessage(state, 'RING 3 AHEAD — BANK LEFT AROUND THE RIDGE', 99);
  }
  snapChaseCamera(camera, state.plane);
}
poseForShot();

// ---- input -----------------------------------------------------------------
const KEYMAP = {
  KeyW: 'throttleUp', KeyS: 'throttleDown',
  ArrowUp: 'pitchDown', ArrowDown: 'pitchUp', // stick convention: pull = climb
  ArrowLeft: 'rollLeft', ArrowRight: 'rollRight',
  KeyA: 'rollLeft', KeyD: 'rollRight',
};
addEventListener('keydown', (event) => {
  sound.ensureStarted();
  if (KEYMAP[event.code]) { state.keys.add(KEYMAP[event.code]); event.preventDefault(); }
  if (event.code === 'Space') { event.preventDefault(); tryDropMail(); }
  if (event.code === 'Digit1') state.missionIndex = 0;
  if (event.code === 'Digit2') state.missionIndex = 1;
  if (event.code === 'Digit3') state.missionIndex = 2;
  if (event.code === 'Enter') {
    if (state.screen === 'title' || state.screen === 'results') startMission(state.missionIndex);
  }
  if (event.code === 'KeyP' || event.code === 'Escape') {
    if (state.screen === 'flying') state.screen = 'paused';
    else if (state.screen === 'paused' || state.screen === 'help') state.screen = 'flying';
  }
  if (event.code === 'KeyH') {
    if (state.screen === 'flying') state.screen = 'help';
    else if (state.screen === 'help') state.screen = 'flying';
  }
  if (event.code === 'KeyR' && state.screen !== 'title') startMission(state.missionIndex);
  if (event.code === 'KeyT') backToTitle();
});
addEventListener('keyup', (event) => {
  if (KEYMAP[event.code]) state.keys.delete(KEYMAP[event.code]);
});
canvas.addEventListener('pointerdown', (event) => {
  sound.ensureStarted();
  if (state.screen === 'title') {
    // Clicking a mission card starts it; clicking elsewhere starts the
    // highlighted mission. Card geometry mirrors drawTitleScreen.
    const w = canvas.width, h = canvas.height;
    const cardW = Math.min(330, w * 0.27), gap = 18;
    const totalW = cardW * 3 + gap * 2;
    const x0 = w / 2 - totalW / 2, y0 = h * 0.60;
    for (let i = 0; i < 3; i++) {
      const cx = x0 + i * (cardW + gap);
      const px = event.clientX * (canvas.width / innerWidth);
      const py = event.clientY * (canvas.height / innerHeight);
      if (px >= cx && px <= cx + cardW && py >= y0 && py <= y0 + 128) { startMission(i); return; }
    }
    startMission(state.missionIndex);
    return;
  }
  state.mouseSteer = { x: 0, y: 0 };
});
canvas.addEventListener('pointermove', (event) => {
  if (!state.mouseSteer) return;
  state.mouseSteer.x = clamp((event.clientX / innerWidth - 0.5) * 2.4, -1, 1);
  state.mouseSteer.y = clamp((0.5 - event.clientY / innerHeight) * 2.4, -1, 1);
});
addEventListener('pointerup', () => { state.mouseSteer = null; });

function tryDropMail() {
  if (state.screen !== 'flying') return;
  if (MISSIONS[state.missionIndex].id !== 'mail') {
    showMessage(state, 'NO MAIL ABOARD THIS DUTY — SPACE DROPS ON MISSION 2', 2.2);
    return;
  }
  dropParcel(state);
  sound.dropWhistle();
  showMessage(state, 'SACK AWAY…', 1.4);
}

function readInput() {
  const k = state.keys;
  const input = {
    throttleDelta: (k.has('throttleUp') ? 1 : 0) - (k.has('throttleDown') ? 1 : 0),
    pitchInput: (k.has('pitchUp') ? 1 : 0) - (k.has('pitchDown') ? 1 : 0),
    rollInput: (k.has('rollRight') ? 1 : 0) - (k.has('rollLeft') ? 1 : 0),
  };
  if (state.mouseSteer) {
    input.rollInput = clamp(input.rollInput + state.mouseSteer.x, -1, 1);
    input.pitchInput = clamp(input.pitchInput + state.mouseSteer.y, -1, 1);
  }
  return input;
}

// ---- simulation ------------------------------------------------------------
function stepSimulation(dt) {
  state.frame++;
  if (state.screen === 'title') {
    // The title backdrop is a living patrol: she circles the harbour slowly.
    const p = state.plane;
    p.heading += dt * 0.055;
    p.roll = lerp(p.roll, -0.18, dt);
    p.propAngle += dt * 34;
    p.x += Math.sin(p.heading) * 58 * dt;
    p.z += Math.cos(p.heading) * 58 * dt;
    p.alt = 158 + Math.sin(state.frame * 0.008) * 14;
    updateChaseCamera(camera, p, dt);
    return;
  }
  if (state.screen !== 'flying') return;
  state.time += dt;
  const beforeObjectives = state.objectivesDone;
  const event = stepFlight(state, readInput(), dt);
  const landed = stepParcels(state, dt);
  for (const splash of state.splashes) splash.age += dt;
  state.splashes = state.splashes.filter((s) => s.age < 1.6);
  const missionEvent = checkObjectives(state, landed);
  if (state.objectivesDone > beforeObjectives) sound.ringChime();
  if (missionEvent === 'won' && state.won) sound.fanfare();
  if (event === 'landed') { sound.touchdown(); resolveTouchdown(state, event); }
  if (event === 'crashed') { sound.crashBuzz(); resolveTouchdown(state, event); }
  updateChaseCamera(camera, state.plane, dt);
  sound.update(state.plane, true);
}

// ---- sky and terrain -------------------------------------------------------
function drawSky(view) {
  const { width: w, height: h } = view;
  const sky = ctx.createLinearGradient(0, 0, 0, view.horizon + h * 0.1);
  sky.addColorStop(0, '#27406e');
  sky.addColorStop(0.42, '#5d7fb4');
  sky.addColorStop(0.72, '#e8a56b');
  sky.addColorStop(1, '#ffd9a0');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);
  // The dawn sun sits in the east; it slides across the frame as she turns.
  const eastRel = Math.sin(Math.PI / 2 - camera.heading);
  const sunX = w / 2 + eastRel * w * 0.62;
  const sunY = view.horizon - h * 0.16;
  if (sunX > -160 && sunX < w + 160) {
    const glow = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, h * 0.42);
    glow.addColorStop(0, 'rgba(255,236,190,0.95)');
    glow.addColorStop(0.16, 'rgba(255,196,110,0.55)');
    glow.addColorStop(1, 'rgba(255,170,90,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(sunX - h * 0.42, sunY - h * 0.42, h * 0.84, h * 0.84);
    ctx.beginPath(); ctx.arc(sunX, sunY, h * 0.045, 0, Math.PI * 2);
    ctx.fillStyle = '#fff3cf'; ctx.fill();
  }
  // High dawn birds, tiny chevrons drifting over the harbour.
  ctx.strokeStyle = 'rgba(30,44,70,0.65)';
  ctx.lineWidth = Math.max(1.4, h * 0.0022);
  for (let i = 0; i < 7; i++) {
    const bx = ((i * 173 + state.frame * 0.35) % (w + 120)) - 60;
    const by = h * (0.14 + (i % 3) * 0.045) + Math.sin(state.frame * 0.05 + i) * 5;
    const flap = Math.sin(state.frame * 0.22 + i * 1.7) * 5;
    ctx.beginPath();
    ctx.moveTo(bx - 11, by + flap); ctx.lineTo(bx, by); ctx.lineTo(bx + 11, by + flap);
    ctx.stroke();
  }
}

function drawTerrainMesh(view) {
  const rows = [];
  const ROW_COUNT = 44, COL_COUNT = 46;
  for (let r = 0; r <= ROW_COUNT; r++) {
    const depth = 26 * Math.pow(1.115, r);          // dense near, sparse far
    const halfWidth = depth * 1.35 + 60;
    const row = [];
    for (let c = 0; c <= COL_COUNT; c++) {
      const right = -halfWidth + (2 * halfWidth * c) / COL_COUNT;
      const world = cameraSpaceToWorld(camera, right, depth);
      const hgt = terrainHeight(world.x, world.z);
      const pt = projectPoint(camera, view, world.x, Math.max(hgt, -1.5), world.z);
      row.push({ pt, hgt, wx: world.x, wz: world.z });
    }
    rows.push(row);
  }
  // Painter's algorithm, far shore first.
  for (let r = ROW_COUNT - 1; r >= 0; r--) {
    for (let c = 0; c < COL_COUNT; c++) {
      const a = rows[r][c], b = rows[r][c + 1], d = rows[r + 1][c + 1], e = rows[r + 1][c];
      if (!a.pt || !b.pt || !d.pt || !e.pt) continue;
      const hgt = (a.hgt + b.hgt + d.hgt + e.hgt) / 4;
      const slope = Math.abs(e.hgt - a.hgt) / 26;
      const checker = ((Math.floor(a.wx / 90) + Math.floor(a.wz / 90)) & 1) === 0;
      ctx.beginPath();
      ctx.moveTo(a.pt.x, a.pt.y); ctx.lineTo(b.pt.x, b.pt.y);
      ctx.lineTo(d.pt.x, d.pt.y); ctx.lineTo(e.pt.x, e.pt.y);
      ctx.closePath();
      ctx.fillStyle = groundColour(hgt, slope, checker);
      ctx.fill();
      ctx.strokeStyle = ctx.fillStyle; // seal antialias seams between facets
      ctx.lineWidth = 1.2;
      ctx.stroke();
      // Slope shading: dawn light catches east faces, west faces cool down.
      const shade = clamp((b.hgt - a.hgt) * 0.012, -0.16, 0.16);
      if (Math.abs(shade) > 0.015 && hgt > 2) {
        ctx.fillStyle = shade > 0 ? `rgba(255,196,120,${shade})` : `rgba(24,44,80,${-shade})`;
        ctx.fill();
      }
      // Dawn haze swallows the far islands into the sunrise.
      const fog = clamp((a.pt.depth - 850) / 2300, 0, 0.55);
      if (fog > 0.02) {
        ctx.fillStyle = `rgba(248,196,140,${fog})`;
        ctx.fill();
      }
    }
  }
  // Sun glitter path on the water: short gold dashes near the shore.
  ctx.strokeStyle = 'rgba(255,214,140,0.5)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 46; i++) {
    const depth = 120 + ((i * 137) % 900);
    const right = Math.sin(i * 12.9898) * depth * 0.8;
    const world = cameraSpaceToWorld(camera, right, depth);
    if (terrainHeight(world.x, world.z) > -2) continue;
    const pt = projectPoint(camera, view, world.x, 0, world.z);
    if (!pt) continue;
    const len = clamp(pt.scale * 14, 4, 46);
    ctx.beginPath(); ctx.moveTo(pt.x - len / 2, pt.y); ctx.lineTo(pt.x + len / 2, pt.y); ctx.stroke();
  }
}

// ---- course furniture: runway, rings, drop-zones, scenery ------------------
function projectOrNull(view, x, y, z) { return projectPoint(camera, view, x, y, z); }

function drawRunway(view) {
  const hw = RUNWAY.width / 2, hl = RUNWAY.length / 2;
  const corners = [[-hw, -hl], [hw, -hl], [hw, hl], [-hw, hl]]
    .map(([dx, dz]) => projectOrNull(view, RUNWAY.x + dx, RUNWAY.alt + 0.4, RUNWAY.z + dz));
  if (corners.some((c) => !c)) return;
  ctx.beginPath();
  corners.forEach((c, i) => i === 0 ? ctx.moveTo(c.x, c.y) : ctx.lineTo(c.x, c.y));
  ctx.closePath();
  ctx.fillStyle = '#33383f'; ctx.fill();
  ctx.strokeStyle = '#f3e5c3'; ctx.lineWidth = Math.max(1.6, corners[0].scale * 1.1); ctx.stroke();
  // Centreline dashes and threshold piano keys.
  ctx.strokeStyle = '#fdf3d8';
  for (let i = 0; i < 9; i++) {
    const z0 = RUNWAY.z - hl + 34 + i * 42;
    const a = projectOrNull(view, RUNWAY.x, RUNWAY.alt + 0.6, z0);
    const b = projectOrNull(view, RUNWAY.x, RUNWAY.alt + 0.6, z0 + 20);
    if (a && b) {
      ctx.lineWidth = Math.max(1.6, a.scale * 1.5);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
  }
  for (const end of [-1, 1]) {
    for (let i = -2; i <= 2; i++) {
      const a = projectOrNull(view, RUNWAY.x + i * 6, RUNWAY.alt + 0.6, RUNWAY.z + end * (hl - 26));
      const b = projectOrNull(view, RUNWAY.x + i * 6, RUNWAY.alt + 0.6, RUNWAY.z + end * (hl - 6));
      if (a && b) {
        ctx.lineWidth = Math.max(2, a.scale * 2.4);
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      }
    }
  }
  // Edge lights, amber lamps down both sides.
  for (let i = 0; i <= 10; i++) {
    for (const side of [-1, 1]) {
      const pt = projectOrNull(view, RUNWAY.x + side * (hw + 3), RUNWAY.alt + 1.6,
                               RUNWAY.z - hl + i * (RUNWAY.length / 10));
      if (!pt) continue;
      ctx.beginPath(); ctx.arc(pt.x, pt.y, clamp(pt.scale * 1.5, 1.6, 6), 0, Math.PI * 2);
      ctx.fillStyle = '#ffb84d';
      ctx.shadowColor = '#ffb84d'; ctx.shadowBlur = 10;
      ctx.fill(); ctx.shadowBlur = 0;
    }
  }
  const labelPt = projectOrNull(view, RUNWAY.x, RUNWAY.alt + 2, RUNWAY.z - hl + 58);
  if (labelPt && labelPt.depth < 900) {
    ctx.font = `800 ${clamp(labelPt.scale * 17, 12, 54)}px system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(253,243,216,0.92)';
    ctx.fillText('36', labelPt.x, labelPt.y);
  }
}

function drawRing(view, ring, status) {
  const SEGMENTS = 42;
  const rightX = Math.cos(ring.heading), rightZ = -Math.sin(ring.heading);
  const points = [];
  for (let i = 0; i <= SEGMENTS; i++) {
    const a = (i / SEGMENTS) * Math.PI * 2;
    const wx = ring.x + rightX * Math.cos(a) * WORLD.ringRadius;
    const wz = ring.z + rightZ * Math.cos(a) * WORLD.ringRadius;
    const wy = ring.alt + Math.sin(a) * WORLD.ringRadius;
    points.push(projectOrNull(view, wx, wy, wz));
  }
  if (points.some((pt) => !pt)) return;
  const centre = projectOrNull(view, ring.x, ring.alt, ring.z);
  const pulse = status === 'next' ? 1 + Math.sin(state.frame * 0.09) * 0.16 : 1;
  const colours = { next: '#ffd23e', done: 'rgba(57,224,122,0.75)', todo: 'rgba(127,231,255,0.55)' };
  ctx.beginPath();
  points.forEach((pt, i) => i === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y));
  ctx.strokeStyle = colours[status];
  ctx.lineWidth = clamp(centre.scale * 3.4 * pulse, 2.4, 17);
  ctx.shadowColor = colours[status];
  ctx.shadowBlur = status === 'next' ? 22 : 7;
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.lineWidth = Math.max(1.2, clamp(centre.scale * 1.1, 1, 5));
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.stroke();
  // Number pennant at the top of the ring.
  const top = projectOrNull(view, ring.x, ring.alt + WORLD.ringRadius + 7, ring.z);
  if (top && centre.depth < 1500) {
    const r = clamp(centre.scale * 9, 11, 30);
    ctx.beginPath(); ctx.arc(top.x, top.y, r, 0, Math.PI * 2);
    ctx.fillStyle = status === 'next' ? '#ffd23e' : 'rgba(8,20,34,0.82)';
    ctx.fill();
    ctx.strokeStyle = '#fdf3d8'; ctx.lineWidth = 2; ctx.stroke();
    ctx.font = `800 ${r * 1.15}px system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = status === 'next' ? '#4a2f00' : '#fdf3d8';
    ctx.fillText(String(ring.number), top.x, top.y + 1);
  }
}

function drawDropZone(view, zone, status) {
  const centre = projectOrNull(view, zone.x, zone.alt + 1, zone.z);
  if (!centre) return;
  // Beacon column so the next village can be found from cruise height.
  if (status === 'next') {
    const top = projectOrNull(view, zone.x, zone.alt + 150, zone.z);
    if (top) {
      const grad = ctx.createLinearGradient(0, top.y, 0, centre.y);
      grad.addColorStop(0, 'rgba(255,210,62,0)');
      grad.addColorStop(1, 'rgba(255,210,62,0.5)');
      ctx.fillStyle = grad;
      const bw = clamp(centre.scale * 26, 8, 90);
      ctx.fillRect(centre.x - bw / 2, top.y, bw, centre.y - top.y);
    }
  }
  ctx.beginPath();
  ctx.ellipse(centre.x, centre.y, clamp(centre.scale * 52, 6, 190),
              clamp(centre.scale * 15, 2.5, 54), 0, 0, Math.PI * 2);
  ctx.strokeStyle = status === 'next' ? '#ffd23e' : status === 'done' ? '#39e07a' : 'rgba(127,231,255,0.6)';
  ctx.lineWidth = clamp(centre.scale * 3, 2, 10);
  ctx.shadowColor = ctx.strokeStyle; ctx.shadowBlur = status === 'next' ? 16 : 4;
  ctx.stroke(); ctx.shadowBlur = 0;
  if (centre.depth < 1300) {
    ctx.font = `800 ${clamp(centre.scale * 13, 12, 34)}px system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fdf3d8';
    ctx.fillText(`✉ ${zone.number}`, centre.x, centre.y - clamp(centre.scale * 18, 14, 44));
  }
}

function drawScenery(view) {
  const items = [];
  const collect = (list, kind) => {
    for (const item of list) {
      const pt = projectOrNull(view, item.x, item.alt ?? 0, item.z);
      if (pt && pt.depth < 2100 && pt.x > -180 && pt.x < view.width + 180) {
        items.push({ ...item, kind, pt });
      }
    }
  };
  collect(scenery.trees, 'tree');
  collect(scenery.houses, 'house');
  collect(scenery.boats, 'boat');
  items.sort((a, b) => b.pt.depth - a.pt.depth);
  for (const item of items) {
    const { pt } = item;
    if (item.kind === 'tree') {
      const s = clamp(pt.scale * item.size, 2, 64);
      ctx.fillStyle = '#5a4030';
      ctx.fillRect(pt.x - s * 0.07, pt.y - s * 0.32, s * 0.14, s * 0.32);
      ctx.fillStyle = item.tone > 0.5 ? '#26532e' : '#2f6338';
      ctx.beginPath();
      ctx.moveTo(pt.x, pt.y - s * 1.5);
      ctx.lineTo(pt.x + s * 0.52, pt.y - s * 0.2);
      ctx.lineTo(pt.x - s * 0.52, pt.y - s * 0.2);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,190,110,0.35)';
      ctx.beginPath();
      ctx.moveTo(pt.x, pt.y - s * 1.5);
      ctx.lineTo(pt.x + s * 0.52, pt.y - s * 0.2);
      ctx.lineTo(pt.x, pt.y - s * 0.2);
      ctx.closePath(); ctx.fill();
    } else if (item.kind === 'house') {
      const wpx = clamp(pt.scale * item.w, 3, 120);
      const hpx = clamp(pt.scale * item.hgt, 3, 92);
      ctx.fillStyle = item.roof > 0.5 ? '#e8dcc0' : '#d9c8a8';
      ctx.fillRect(pt.x - wpx / 2, pt.y - hpx, wpx, hpx);
      ctx.fillStyle = item.roof > 0.66 ? '#b0503a' : item.roof > 0.33 ? '#8a4a3a' : '#14606e';
      ctx.beginPath();
      ctx.moveTo(pt.x - wpx * 0.62, pt.y - hpx);
      ctx.lineTo(pt.x, pt.y - hpx - wpx * 0.42);
      ctx.lineTo(pt.x + wpx * 0.62, pt.y - hpx);
      ctx.closePath(); ctx.fill();
      if (item.lit && wpx > 12) {
        ctx.fillStyle = '#ffd98a';
        ctx.fillRect(pt.x - wpx * 0.28, pt.y - hpx * 0.62, wpx * 0.18, hpx * 0.3);
        ctx.fillRect(pt.x + wpx * 0.12, pt.y - hpx * 0.62, wpx * 0.18, hpx * 0.3);
      }
    } else {
      const s = clamp(pt.scale * 15, 3, 76);
      ctx.fillStyle = item.tone > 0.5 ? '#7a4a34' : '#31586e';
      ctx.beginPath();
      ctx.moveTo(pt.x - s, pt.y); ctx.lineTo(pt.x + s, pt.y);
      ctx.lineTo(pt.x + s * 0.7, pt.y + s * 0.34); ctx.lineTo(pt.x - s * 0.7, pt.y + s * 0.34);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#e8dcc0'; ctx.lineWidth = Math.max(1, s * 0.06);
      ctx.beginPath(); ctx.moveTo(pt.x, pt.y); ctx.lineTo(pt.x, pt.y - s * 1.25); ctx.stroke();
      ctx.fillStyle = 'rgba(253,243,216,0.92)';
      ctx.beginPath();
      ctx.moveTo(pt.x, pt.y - s * 1.25); ctx.lineTo(pt.x + s * 0.72, pt.y - s * 0.12);
      ctx.lineTo(pt.x, pt.y - s * 0.12); ctx.closePath(); ctx.fill();
    }
  }
  // The lighthouse, striped, lamp sweeping the harbour mouth.
  const lh = scenery.lighthouse;
  const base = projectOrNull(view, lh.x, lh.alt, lh.z);
  const top = projectOrNull(view, lh.x, lh.alt + 46, lh.z);
  if (base && top) {
    const wpx = clamp(base.scale * 9, 4, 54);
    for (let i = 0; i < 5; i++) {
      const y0 = lerp(base.y, top.y, i / 5), y1 = lerp(base.y, top.y, (i + 1) / 5);
      const shrink = 1 - i * 0.07;
      ctx.fillStyle = i % 2 ? '#c94f38' : '#fdf3d8';
      ctx.fillRect(base.x - wpx * shrink / 2, y1, wpx * shrink, y0 - y1);
    }
    ctx.beginPath(); ctx.arc(top.x, top.y - wpx * 0.3, wpx * 0.34, 0, Math.PI * 2);
    ctx.fillStyle = '#ffe9a8';
    ctx.shadowColor = '#ffd23e'; ctx.shadowBlur = 26;
    ctx.fill(); ctx.shadowBlur = 0;
    const sweep = Math.sin(state.frame * 0.012) * view.width * 0.2;
    ctx.beginPath();
    ctx.moveTo(top.x, top.y - wpx * 0.3);
    ctx.lineTo(top.x + sweep + 130, top.y + 60);
    ctx.lineTo(top.x + sweep - 130, top.y + 60);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255,233,168,0.13)';
    ctx.fill();
  }
  // Clouds as soft dawn billboards above the islands.
  const clouds = scenery.clouds
    .map((c) => ({ ...c, pt: projectOrNull(view, c.x, c.alt, c.z) }))
    .filter((c) => c.pt && c.pt.depth < 3400)
    .sort((a, b) => b.pt.depth - a.pt.depth);
  for (const cloud of clouds) {
    const s = clamp(cloud.pt.scale * cloud.size * 0.68, 12, 300);
    ctx.fillStyle = cloud.tone > 0.5 ? 'rgba(255,226,196,0.58)' : 'rgba(244,214,205,0.52)';
    for (const [ox, oy, r] of [[0, 0, 0.5], [-0.42, 0.1, 0.36], [0.44, 0.08, 0.4], [0.1, -0.2, 0.34]]) {
      ctx.beginPath();
      ctx.ellipse(cloud.pt.x + ox * s, cloud.pt.y + oy * s * 0.4, r * s, r * s * 0.42, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawParcelsAndSplashes(view) {
  for (const parcel of state.parcels) {
    const pt = projectOrNull(view, parcel.x, parcel.alt, parcel.z);
    if (!pt) continue;
    const s = clamp(pt.scale * 4, 4, 30);
    ctx.fillStyle = '#a8763e';
    ctx.fillRect(pt.x - s / 2, pt.y, s, s * 0.8);
    ctx.strokeStyle = '#fdf3d8'; ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(pt.x - s, pt.y - s * 0.7);
    ctx.quadraticCurveTo(pt.x, pt.y - s * 1.7, pt.x + s, pt.y - s * 0.7);
    ctx.stroke();
  }
  for (const splash of state.splashes) {
    const pt = projectOrNull(view, splash.x, splash.alt + 1, splash.z);
    if (!pt) continue;
    const r = clamp(pt.scale * (8 + splash.age * 30), 4, 130);
    ctx.beginPath();
    ctx.ellipse(pt.x, pt.y, r, r * 0.32, 0, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(255,255,255,${0.75 - splash.age * 0.45})`;
    ctx.lineWidth = 2.6;
    ctx.stroke();
  }
}

// ---- screens ---------------------------------------------------------------
function centredText(text, x, y, size, colour, weight = '700') {
  ctx.font = `${weight} ${size}px system-ui, sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = colour;
  ctx.fillText(text, x, y);
}

function drawTitleScreen(w, h) {
  ctx.fillStyle = 'rgba(10,22,44,0.34)';
  ctx.fillRect(0, 0, w, h);
  centredText('✈  DAWN PATROL', w / 2, h * 0.13, Math.min(84, w * 0.066), '#fdf3d8', '900');
  centredText('A R C H I P E L A G O   A I R   M A I L', w / 2, h * 0.13 + 58, 24, '#ffd23e', '800');
  centredText('One little seaplane. Three dawn duties over the islands.',
              w / 2, h * 0.13 + 96, 21, 'rgba(240,248,255,0.95)', '600');
  const cardW = Math.min(330, w * 0.27), gap = 18, cardH = 128;
  const x0 = w / 2 - (cardW * 3 + gap * 2) / 2, y0 = h * 0.60;
  MISSIONS.forEach((mission, i) => {
    const x = x0 + i * (cardW + gap);
    const selected = state.missionIndex === i;
    ctx.beginPath(); ctx.roundRect(x, y0, cardW, cardH, 16);
    ctx.fillStyle = selected ? 'rgba(20,70,96,0.92)' : 'rgba(8,20,34,0.82)';
    ctx.fill();
    ctx.strokeStyle = selected ? '#ffd23e' : 'rgba(140,220,240,0.5)';
    ctx.lineWidth = selected ? 3.4 : 1.6;
    ctx.stroke();
    centredText(mission.name, x + cardW / 2, y0 + 30, 21, selected ? '#ffd23e' : '#7fe7ff', '900');
    // Wrap the blurb by hand into two centred lines.
    const words = mission.blurb.split(' ');
    let line = '', lines = [];
    for (const word of words) {
      if ((line + ' ' + word).trim().length > 34) { lines.push(line.trim()); line = word; }
      else line += ' ' + word;
    }
    lines.push(line.trim());
    lines.slice(0, 3).forEach((text, li) =>
      centredText(text, x + cardW / 2, y0 + 60 + li * 24, 16.5, '#fdf3d8', '600'));
  });
  centredText('Press 1 · 2 · 3 to choose a duty, ENTER to take off — or click a card',
              w / 2, y0 + cardH + 40, 20, '#ffffff', '800');
  centredText('W/S throttle · ↑ pull up / ↓ push down · ← → or A/D roll · hold mouse to steer · SPACE drop mail · P pause · H help',
              w / 2, y0 + cardH + 72, 16.5, 'rgba(240,248,255,0.92)', '600');
}

function drawResultsScreen(w, h) {
  ctx.fillStyle = 'rgba(10,22,44,0.42)';
  ctx.fillRect(0, 0, w, h);
  const pw = Math.min(560, w * 0.52), ph = 470;
  const x = w / 2 - pw / 2, y = h / 2 - ph / 2;
  ctx.beginPath(); ctx.roundRect(x, y, pw, ph, 22);
  ctx.fillStyle = 'rgba(8,20,34,0.94)'; ctx.fill();
  ctx.strokeStyle = '#ffd23e'; ctx.lineWidth = 3; ctx.stroke();
  centredText(state.won ? '✓ DUTY DONE, PILOT' : 'THE DAWN MAIL WAITS',
              w / 2, y + 52, 38, state.won ? '#39e07a' : '#ff8a75', '900');
  centredText(MISSIONS[state.missionIndex].name, w / 2, y + 92, 19, '#7fe7ff', '800');
  // Grade medallion.
  ctx.beginPath(); ctx.arc(x + pw - 72, y + 118, 42, 0, Math.PI * 2);
  ctx.fillStyle = state.won ? '#ffd23e' : 'rgba(255,255,255,0.16)'; ctx.fill();
  centredText(state.grade, x + pw - 72, y + 120, 48, state.won ? '#4a2f00' : '#fdf3d8', '900');
  let rowY = y + 142;
  for (const [labelText, points] of state.scoreLines) {
    ctx.font = '600 20px system-ui, sans-serif';
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fdf3d8';
    ctx.fillText(labelText, x + 44, rowY);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffd23e';
    ctx.fillText(String(points), x + pw - 150, rowY);
    rowY += 34;
  }
  const mins = Math.floor(state.time / 60), secs = Math.floor(state.time % 60);
  centredText(`TIME ${mins}:${String(secs).padStart(2, '0')} · HULL ${Math.round(state.plane.hull)} · FUEL ${Math.round(state.plane.fuel)}`,
              w / 2, y + ph - 104, 18, '#7fe7ff', '700');
  centredText(`★ SCORE ${state.score}`, w / 2, y + ph - 66, 34, '#ffffff', '900');
  centredText('ENTER fly it again · 1/2/3 choose a duty · T title', w / 2, y + ph - 28, 17, 'rgba(240,248,255,0.9)', '600');
}

function drawPauseOrHelp(w, h) {
  ctx.fillStyle = 'rgba(10,22,44,0.55)';
  ctx.fillRect(0, 0, w, h);
  const pw = Math.min(640, w * 0.6), ph = state.screen === 'help' ? 430 : 240;
  const x = w / 2 - pw / 2, y = h / 2 - ph / 2;
  ctx.beginPath(); ctx.roundRect(x, y, pw, ph, 20);
  ctx.fillStyle = 'rgba(8,20,34,0.95)'; ctx.fill();
  ctx.strokeStyle = '#7fe7ff'; ctx.lineWidth = 2.4; ctx.stroke();
  if (state.screen === 'paused') {
    centredText('⏸ PAUSED — ENGINE IDLING', w / 2, y + 70, 34, '#fdf3d8', '900');
    centredText('P or ESC resume · R restart duty · T title', w / 2, y + 140, 20, '#7fe7ff', '700');
    return;
  }
  centredText('PILOT’S HANDBOOK', w / 2, y + 48, 32, '#ffd23e', '900');
  const lines = [
    'W / S — throttle up and down. Fuel burns with power.',
    '↑ pull up · ↓ push down (stick convention). Climbing bleeds speed.',
    '← → or A / D — roll into the bank; the bank does the turning.',
    'Hold the mouse and move it to steer by pointer.',
    'Below 52 kt the wing stalls: nose drops, height pays. Dive to recover.',
    'SPACE — drop a mail sack (mission 2). Low and slow lands it closer.',
    'Land under 78 kt with a soft sink, on the strip — or alight on water.',
    'P pause · H handbook · R restart · T title · 1/2/3 duties on title.',
  ];
  lines.forEach((line, i) => {
    ctx.font = '600 18.5px system-ui, sans-serif';
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fdf3d8';
    ctx.fillText(line, x + 42, y + 104 + i * 38);
  });
}

// ---- frame -----------------------------------------------------------------
function render() {
  const w = canvas.width, h = canvas.height;
  const view = makeView(w, h, state.plane, state.frame);
  drawSky(view);
  drawTerrainMesh(view);
  drawRunway(view);
  const missionId = MISSIONS[state.missionIndex].id;
  if (missionId === 'rings' || state.screen === 'title') {
    RINGS.forEach((ring, i) => drawRing(view, ring,
      i < state.objectivesDone ? 'done' : i === state.objectiveIndex ? 'next' : 'todo'));
  }
  if (missionId === 'mail') {
    DROP_ZONES.forEach((zone, i) => drawDropZone(view, zone,
      i < state.objectivesDone ? 'done' : i === state.objectiveIndex ? 'next' : 'todo'));
  }
  drawScenery(view);
  drawParcelsAndSplashes(view);
  // She sits low-centre so the course ahead owns the top of the frame.
  drawSeaplane(ctx, state.plane, w / 2, state.screen === 'title' ? h * 0.455 : h * 0.665,
               Math.min(w * (state.screen === 'title' ? 0.30 : 0.365), 500), state.frame / 60);
  if (state.screen === 'title') drawTitleScreen(w, h);
  else {
    drawHud(ctx, state, w, h);
    if (state.screen === 'results') drawResultsScreen(w, h);
    if (state.screen === 'paused' || state.screen === 'help') drawPauseOrHelp(w, h);
  }
}

function frameLoop(timestamp) {
  requestAnimationFrame(frameLoop);
  if (!lastTimestamp) lastTimestamp = timestamp;
  const elapsed = Math.min(0.1, (timestamp - lastTimestamp) / 1000);
  lastTimestamp = timestamp;
  if (!shot) {
    accumulator += elapsed;
    const STEP = 1 / 60;
    while (accumulator >= STEP) { stepSimulation(STEP); accumulator -= STEP; }
  } else {
    state.frame++; // gentle prop/pulse motion only; the pose itself is fixed
    state.plane.propAngle += 0.55;
  }
  render();
}
requestAnimationFrame(frameLoop);

// Read-only snapshot for automated play-testing; harmless in normal play.
window.__dawnPatrol = () => ({
  screen: state.screen,
  mission: MISSIONS[state.missionIndex].id,
  time: Math.round(state.time * 10) / 10,
  score: state.score,
  objectivesDone: state.objectivesDone,
  objectiveIndex: state.objectiveIndex,
  headingDeg: Math.round(headingDegrees(state.plane)),
  plane: {
    x: Math.round(state.plane.x), z: Math.round(state.plane.z),
    alt: Math.round(state.plane.alt), speed: Math.round(state.plane.speed),
    throttle: Math.round(state.plane.throttle * 100),
    fuel: Math.round(state.plane.fuel), hull: Math.round(state.plane.hull),
    stalled: state.plane.stalled, onGround: state.plane.onGround,
  },
  objective: currentObjective(state),
  won: state.won, grade: state.grade,
});
