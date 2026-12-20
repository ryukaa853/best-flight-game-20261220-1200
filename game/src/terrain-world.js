// terrain-world.js — the archipelago itself: analytic island heights (so the
// physics and the renderer always agree), the harbour runway, the ring course,
// the mail drop-zones, and the seeded scatter of trees, houses, boats, clouds
// and the lighthouse that make the coast recognisable from the chase view.

import { makeSeededRandom, clamp } from './game-state.js';

// Island bumps: [centreX, centreZ, radius, peakHeight]. The harbour island at
// the origin carries the town and the runway; the tall cone north-east is the
// old volcano the ring course bends around.
const ISLANDS = [
  [0, 120, 430, 46],        // harbour island (town + runway)
  [-620, 520, 380, 88],     // west ridge island
  [640, 980, 460, 210],     // volcano island
  [-420, 1420, 400, 96],    // north-west island
  [260, 1780, 520, 74],     // far north island
  [-980, -260, 420, 70],    // south-west island
  [900, -420, 480, 82],     // south-east island
  [-140, 860, 300, 40],     // low islet mid-course
  [1180, 420, 340, 58],
  [-1250, 1050, 460, 104],
];

export function terrainHeight(x, z) {
  let h = -14; // sea floor
  for (const [cx, cz, r, peak] of ISLANDS) {
    const dx = x - cx, dz = z - cz;
    const d2 = (dx * dx + dz * dz) / (r * r);
    if (d2 < 4) h += peak * Math.exp(-d2 * 1.65);
  }
  // Ridged detail so slopes read as land, not billiard balls. Only lifts
  // ground that is already near or above the waterline.
  if (h > -6) {
    const ridge = Math.sin(x * 0.011 + Math.sin(z * 0.007) * 2.1) *
                  Math.cos(z * 0.009 + Math.sin(x * 0.005) * 1.7);
    h += ridge * 7 * clamp((h + 6) / 40, 0, 1);
    h += Math.sin(x * 0.045) * Math.cos(z * 0.04) * 1.6;
  }
  // Flatten the harbour apron so the runway strip sits on honest ground.
  const rx = Math.abs(x - RUNWAY.x), rz = Math.abs(z - RUNWAY.z);
  if (rx < 90 && rz < 300) {
    const t = clamp(Math.max(rx / 90, rz / 300), 0, 1);
    h = h * t + RUNWAY.alt * (1 - t);
  }
  return h;
}

// The harbour strip runs north-south on the flat east shore of the home
// island. Heading 0 (north) is the landing direction; the numbers read "36".
export const RUNWAY = { x: 150, z: 60, alt: 9, length: 420, width: 34, heading: 0 };

export function onRunway(x, z, pad = 0) {
  return Math.abs(x - RUNWAY.x) <= RUNWAY.width / 2 + pad &&
         Math.abs(z - RUNWAY.z) <= RUNWAY.length / 2 + pad;
}

// Eight rings: out over the harbour, bending west around the ridge island,
// east across the volcano's shoulder, then home down the coast. Each ring
// faces along the course so threading it also teaches the next turn.
export const RINGS = [
  { x: 40,   z: 180,  alt: 150 },
  { x: -160, z: 560,  alt: 175 },
  { x: -520, z: 760,  alt: 210 },
  { x: -300, z: 1180, alt: 240 },
  { x: 180,  z: 1380, alt: 265 },
  { x: 620,  z: 1120, alt: 300 },
  { x: 560,  z: 620,  alt: 215 },
  { x: 210,  z: 300,  alt: 130 },
].map((r, i, all) => {
  const next = all[Math.min(i + 1, all.length - 1)];
  const prev = all[Math.max(i - 1, 0)];
  return { ...r, heading: Math.atan2(next.x - prev.x, next.z - prev.z), number: i + 1 };
});

// Five mail drop-zones: harbour piers and village greens, lit with a beacon
// column so a pilot can spot the next one from cruise altitude.
export const DROP_ZONES = [
  { x: -120, z: 60,   name: 'Harbour Pier' },
  { x: -560, z: 470,  name: 'West Village' },
  { x: -150, z: 850,  name: 'Islet Post' },
  { x: 430,  z: 830,  name: 'Volcano Foot' },
  { x: 760,  z: -330, name: 'South-East Dock' },
].map((d, i) => ({ ...d, alt: Math.max(2, terrainHeight(d.x, d.z)), number: i + 1 }));

// Seeded scatter: pines on green slopes, harbour houses with lit windows near
// the water, boats riding at anchor, dawn clouds, and one striped lighthouse
// guarding the harbour mouth. Built once per seed.
export function buildScenery(seed) {
  const rand = makeSeededRandom(seed * 7919 + 13);
  const trees = [], houses = [], boats = [], clouds = [];
  for (let i = 0; i < 2600 && trees.length < 900; i++) {
    const x = (rand() - 0.5) * 3400, z = rand() * 2600 - 700;
    const h = terrainHeight(x, z);
    if (h > 6 && h < 130 && !onRunway(x, z, 26)) {
      trees.push({ x, z, alt: h, size: 7 + rand() * 8, tone: rand() });
    }
  }
  // Harbour town: two streets of houses west of the strip, plus village
  // clusters at each drop-zone so the mail run has somewhere to aim at.
  const townAt = (cx, cz, count, spread) => {
    for (let i = 0; i < count; i++) {
      const x = cx + (rand() - 0.5) * spread, z = cz + (rand() - 0.5) * spread;
      const h = terrainHeight(x, z);
      if (h > 2 && !onRunway(x, z, 30)) {
        houses.push({ x, z, alt: h, w: 12 + rand() * 10, hgt: 8 + rand() * 9,
                      roof: rand(), lit: rand() > 0.35 });
      }
    }
  };
  townAt(-90, 40, 46, 300);
  for (const d of DROP_ZONES.slice(1)) townAt(d.x, d.z, 14, 170);
  for (let i = 0; i < 26; i++) {
    const x = (rand() - 0.5) * 2600, z = rand() * 2200 - 600;
    if (terrainHeight(x, z) < -4) boats.push({ x, z, heading: rand() * Math.PI * 2, tone: rand() });
  }
  for (let i = 0; i < 70; i++) {
    clouds.push({ x: (rand() - 0.5) * 4200, z: rand() * 3200 - 900,
                  alt: 330 + rand() * 260, size: 90 + rand() * 170, tone: rand() });
  }
  return {
    trees, houses, boats, clouds,
    lighthouse: { x: -235, z: -120, alt: Math.max(3, terrainHeight(-235, -120)) },
  };
}

// Ground colour by height and slope, in dawn light: deep teal sea, pale
// shallows, wet sand, meadow, pine-dark slopes, bare rock, volcano ash cap.
export function groundColour(h, slope, checker) {
  if (h < -3) return '#185c7d';
  if (h < 0.5) return '#2e7f96';
  if (h < 3.5) return '#d9bd8a';
  if (h < 26) return checker ? '#5d9c52' : '#589650';
  if (h < 70) return checker ? '#41804a' : '#3d7844';
  if (h < 130) return slope > 0.55 ? '#7a7268' : '#2f6338';
  if (h < 185) return '#8a7f72';
  return '#a89a8c';
}
