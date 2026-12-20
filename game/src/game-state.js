// game-state.js — the whole mutable state of one Dawn Patrol sortie, plus the
// deterministic seeded random generator every other module shares. Nothing in
// the game reads the wall clock or Math.random for world content, so a given
// ?seed= always builds the same archipelago, rings and harbour town.

export const WORLD = {
  seaLevel: 0,
  ceiling: 620,          // metres; the little seaplane wheezes above this
  stallSpeed: 52,        // knots; below this the nose drops on its own
  cruiseSpeed: 118,
  maxSpeed: 168,
  ringRadius: 26,
  fuelCapacity: 100,
};

export function makeSeededRandom(seed) {
  let s = (seed >>> 0) || 1;
  return function nextRandom() {
    s ^= s << 13; s >>>= 0;
    s ^= s >> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

export function clamp(value, lo, hi) {
  return value < lo ? lo : value > hi ? hi : value;
}

export function lerp(a, b, t) { return a + (b - a) * t; }

// Smallest signed turn from angle a to angle b, both in radians.
export function angleDelta(a, b) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export const MISSIONS = [
  {
    id: 'rings',
    name: '1 · RING COURSE',
    blurb: 'Thread 8 dawn rings over the islands, in order, against the clock.',
    goal: 'Fly through every glowing ring in sequence.',
    parSeconds: 150,
  },
  {
    id: 'mail',
    name: '2 · AIR MAIL DROP',
    blurb: 'Drop mail sacks into 5 harbour drop-zones. Low and slow scores best.',
    goal: 'Press SPACE over each lit drop-zone to release a sack.',
    parSeconds: 180,
  },
  {
    id: 'landing',
    name: '3 · PRECISION LANDING',
    blurb: 'Bring her home: one gentle touchdown on the harbour runway strip.',
    goal: 'Land on the marked strip under 78 kt with a soft sink rate.',
    parSeconds: 120,
  },
];

// A fresh sortie. The plane starts airborne south of the harbour island,
// already trimmed for cruise, so the first thing a pilot does is fly —
// not hunt for a take-off button.
export function createSortie(missionIndex, seed) {
  return {
    screen: 'title',           // title | flying | paused | help | results | crashed
    missionIndex,
    seed,
    time: 0,                   // seconds since take-off (mission clock)
    frame: 0,
    plane: {
      x: -60, z: -520, alt: 148,
      heading: 0.18,           // radians, 0 = north, clockwise
      pitch: 0.02,             // radians, + climbs
      roll: 0,                 // radians, + banks right
      speed: 116,              // knots
      throttle: 0.68,          // 0..1
      verticalSpeed: 0,        // m/s, derived each step for the HUD
      fuel: WORLD.fuelCapacity,
      hull: 100,
      propAngle: 0,
      onGround: false,
      stalled: false,
    },
    objectiveIndex: 0,         // next ring / drop-zone to serve
    objectivesDone: 0,
    score: 0,
    scoreLines: [],            // [label, points] rows for the results card
    message: '',
    messageUntil: 0,
    parcels: [],               // falling mail sacks {x,z,alt,vx,vz,vy}
    splashes: [],              // water/ground puffs {x,z,alt,age}
    landing: null,             // {quality, sink, speed} once touched down
    finished: false,
    won: false,
    grade: '',
    mouseSteer: null,          // {x,y} in -1..1 while the pointer is held
    keys: new Set(),
  };
}

export function addScore(state, label, points) {
  state.score += points;
  const row = state.scoreLines.find((r) => r[0] === label);
  if (row) row[1] += points; else state.scoreLines.push([label, points]);
}

export function showMessage(state, text, seconds = 2.6) {
  state.message = text;
  state.messageUntil = state.time + seconds;
}

export function gradeFor(state) {
  const par = MISSIONS[state.missionIndex].parSeconds;
  const timeBonus = Math.max(0, Math.round((par - state.time) * 4));
  if (state.won) addScore(state, 'Time bonus', timeBonus);
  addScore(state, 'Hull bonus', Math.round(state.plane.hull * 2));
  addScore(state, 'Fuel bonus', Math.round(state.plane.fuel));
  const s = state.score;
  state.grade = !state.won ? '—' : s >= 2600 ? 'S' : s >= 2100 ? 'A' : s >= 1600 ? 'B' : s >= 1100 ? 'C' : 'D';
}
