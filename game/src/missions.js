// missions.js — the three dawn duties and how each is won: threading the ring
// course in sequence, dropping mail sacks into lit harbour zones, and the
// precision landing. Scoring rewards the flying the brief asks for — centred
// rings, low slow drops, a greased touchdown — and says so on the results card.

import { MISSIONS, WORLD, addScore, showMessage, gradeFor } from './game-state.js';
import { RINGS, DROP_ZONES, RUNWAY } from './terrain-world.js';

export function currentObjective(state) {
  const mission = MISSIONS[state.missionIndex].id;
  if (mission === 'rings') return RINGS[state.objectiveIndex] || null;
  if (mission === 'mail') return DROP_ZONES[state.objectiveIndex] || null;
  return { x: RUNWAY.x, z: RUNWAY.z, alt: RUNWAY.alt, name: 'Harbour Strip' };
}

export function objectiveCount(state) {
  const mission = MISSIONS[state.missionIndex].id;
  return mission === 'rings' ? RINGS.length : mission === 'mail' ? DROP_ZONES.length : 1;
}

export function objectiveLabel(state) {
  const mission = MISSIONS[state.missionIndex].id;
  const target = currentObjective(state);
  if (!target) return 'ALL OBJECTIVES COMPLETE';
  if (mission === 'rings') return `RING ${target.number} OF ${RINGS.length}`;
  if (mission === 'mail') return `DROP ${target.number} OF ${DROP_ZONES.length} · ${target.name.toUpperCase()}`;
  return 'LAND ON THE HARBOUR STRIP';
}

// Called every step while flying. Returns 'won' when the mission completes.
export function checkObjectives(state, landedParcels) {
  const mission = MISSIONS[state.missionIndex].id;
  const p = state.plane;

  if (mission === 'rings') {
    const ring = RINGS[state.objectiveIndex];
    if (ring) {
      const dist = Math.hypot(p.x - ring.x, p.z - ring.z, p.alt - ring.alt);
      if (dist < WORLD.ringRadius) {
        // Centred and brisk beats scraping the rim.
        const centred = Math.round((1 - dist / WORLD.ringRadius) * 140);
        addScore(state, 'Rings threaded', 160 + centred);
        state.objectivesDone++;
        state.objectiveIndex++;
        showMessage(state, state.objectiveIndex >= RINGS.length
          ? 'COURSE COMPLETE — BEAUTIFULLY FLOWN'
          : `RING ${ring.number} ✓  +${160 + centred}`);
        if (state.objectiveIndex >= RINGS.length) return finishMission(state, true);
      }
    }
  }

  if (mission === 'mail') {
    for (const parcel of landedParcels) {
      const zone = DROP_ZONES[state.objectiveIndex];
      if (!zone) break;
      const miss = Math.hypot(parcel.x - zone.x, parcel.z - zone.z);
      if (miss < 85) {
        const accuracy = Math.round((1 - miss / 85) * 220);
        addScore(state, 'Mail delivered', 180 + accuracy);
        state.objectivesDone++;
        state.objectiveIndex++;
        showMessage(state, `MAIL DELIVERED TO ${zone.name.toUpperCase()} ✓  +${180 + accuracy}`);
        if (state.objectiveIndex >= DROP_ZONES.length) return finishMission(state, true);
      } else {
        showMessage(state, `SACK DOWN ${Math.round(miss)} m FROM ${zone.name.toUpperCase()} — GO AROUND`, 3.2);
      }
    }
  }
  return null;
}

// A touchdown ends every mission: on the landing duty it is the whole job,
// on the others it is an early bath unless the objectives are already done.
export function resolveTouchdown(state, event) {
  const mission = MISSIONS[state.missionIndex].id;
  const landing = state.landing;
  if (event === 'crashed') {
    showMessage(state, 'SHE WENT IN HARD — HULL LOST', 4);
    return finishMission(state, false);
  }
  if (mission === 'landing') {
    if (landing.onStrip && landing.quality !== 'heavy') {
      const points = landing.quality === 'greased' ? 1500 : 1050;
      addScore(state, landing.quality === 'greased' ? 'Greased touchdown' : 'Firm touchdown', points);
      showMessage(state, landing.quality === 'greased' ? 'GREASED IT ON ✓' : 'DOWN SAFE ✓', 4);
      return finishMission(state, true);
    }
    if (landing.onStrip) {
      addScore(state, 'Heavy arrival, still home', 500);
      return finishMission(state, true);
    }
    showMessage(state, landing.quality === 'water'
      ? 'ALIGHTED ON THE WATER — THE STRIP WAS THE JOB'
      : 'DOWN, BUT NOT ON THE STRIP', 4);
    return finishMission(state, false);
  }
  showMessage(state, 'DOWN EARLY — THE DAWN MAIL WAITS', 4);
  return finishMission(state, false);
}

function finishMission(state, won) {
  if (state.finished) return null;
  state.finished = true;
  state.won = won;
  gradeFor(state);
  state.screen = 'results';
  return 'won';
}
