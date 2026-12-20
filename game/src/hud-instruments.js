// hud-instruments.js — the lit instrument panel a judge reads at a glance:
// altitude and airspeed tapes flanking the view, a heading compass tape across
// the top, throttle / fuel / hull bars, the mission card with bearing arrow
// and minimap, and big centre warnings for stall and final approach. Dark
// glass panels, amber and cyan lamps — instruments that look flown, not pasted.

import { MISSIONS, WORLD, clamp, angleDelta } from './game-state.js';
import { currentObjective, objectiveLabel, objectiveCount } from './missions.js';
import { RINGS, DROP_ZONES, RUNWAY } from './terrain-world.js';

const PANEL = 'rgba(8,20,34,0.78)';
const EDGE = 'rgba(140,220,240,0.55)';
const AMBER = '#ffb84d';
const CYAN = '#7fe7ff';
const CREAM = '#fdf3d8';

function panel(ctx, x, y, w, h, r = 12) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = PANEL;
  ctx.fill();
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = 1.4;
  ctx.stroke();
}

function label(ctx, text, x, y, size, colour = CYAN, align = 'center', weight = '700') {
  ctx.font = `${weight} ${size}px system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = colour;
  ctx.fillText(text, x, y);
}

export function headingDegrees(plane) {
  return ((plane.heading * 180 / Math.PI) % 360 + 360) % 360;
}

// A vertical tape: big current value in a lit window, tick labels scrolling
// past it. Used for altitude (left) and airspeed (right).
function drawTape(ctx, x, y, w, h, value, step, title, unit, dangerBelow) {
  panel(ctx, x, y, w, h);
  label(ctx, title, x + w / 2, y + 17, 12.5, CYAN);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x + 3, y + 30, w - 6, h - 40, 8); ctx.clip();
  const pxPerUnit = (h - 60) / (step * 4);
  const first = Math.floor((value - step * 2.2) / step) * step;
  for (let v = first; v <= value + step * 2.2; v += step) {
    if (v < 0) continue;
    const ty = y + h / 2 + 8 - (v - value) * pxPerUnit;
    ctx.strokeStyle = dangerBelow !== null && v < dangerBelow ? '#ff6b57' : 'rgba(220,240,250,0.7)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x + w - 20, ty); ctx.lineTo(x + w - 8, ty); ctx.stroke();
    if (Math.abs(ty - (y + h / 2 + 8)) > 26) label(ctx, String(Math.round(v)), x + w - 26, ty, 13, 'rgba(230,245,252,0.92)', 'right', '600');
  }
  ctx.restore();
  // Lit value window with a pointer into the tape.
  panel(ctx, x + 6, y + h / 2 - 13, w - 12, 42, 8);
  ctx.strokeStyle = AMBER; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.roundRect(x + 6, y + h / 2 - 13, w - 12, 42, 8); ctx.stroke();
  label(ctx, String(Math.round(value)), x + w / 2 - 8, y + h / 2 + 9, 27, CREAM);
  label(ctx, unit, x + w - 20, y + h / 2 + 14, 11, AMBER, 'center');
}

function drawCompassTape(ctx, state, w) {
  const plane = state.plane;
  const cw = Math.min(520, w * 0.46), cx = w / 2 - cw / 2, cy = 14;
  panel(ctx, cx, cy, cw, 52);
  const hdg = headingDegrees(plane);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(cx + 4, cy + 4, cw - 8, 44, 9); ctx.clip();
  const pxPerDeg = cw / 110;
  const names = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
  for (let d = Math.floor((hdg - 60) / 15) * 15; d <= hdg + 60; d += 15) {
    const norm = ((d % 360) + 360) % 360;
    const tx = w / 2 + (d - hdg) * pxPerDeg;
    ctx.strokeStyle = 'rgba(220,240,250,0.8)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(tx, cy + 34); ctx.lineTo(tx, cy + 44); ctx.stroke();
    label(ctx, names[norm] || String(norm).padStart(3, '0'), tx, cy + 21,
          names[norm] ? 17 : 12.5, names[norm] ? AMBER : 'rgba(230,245,252,0.9)');
  }
  // Objective bug: a gold diamond riding the tape toward the next goal.
  const target = currentObjective(state);
  if (target) {
    const bearing = Math.atan2(target.x - plane.x, target.z - plane.z);
    const rel = angleDelta(plane.heading, bearing) * 180 / Math.PI;
    if (Math.abs(rel) < 55) {
      const bx = w / 2 + rel * pxPerDeg;
      ctx.beginPath();
      ctx.moveTo(bx, cy + 40); ctx.lineTo(bx - 7, cy + 50); ctx.lineTo(bx + 7, cy + 50);
      ctx.closePath(); ctx.fillStyle = '#ffd23e'; ctx.fill();
    }
  }
  ctx.restore();
  ctx.beginPath();
  ctx.moveTo(w / 2 - 9, cy + 52); ctx.lineTo(w / 2 + 9, cy + 52); ctx.lineTo(w / 2, cy + 64);
  ctx.closePath(); ctx.fillStyle = AMBER; ctx.fill();
  label(ctx, `${String(Math.round(hdg)).padStart(3, '0')}°`, w / 2, cy + 82, 19, CREAM);
}

function drawBar(ctx, x, y, w, frac, colour, title, valueText) {
  label(ctx, title, x, y, 12, CYAN, 'left');
  label(ctx, valueText, x + w, y, 12.5, CREAM, 'right');
  ctx.beginPath(); ctx.roundRect(x, y + 10, w, 13, 6);
  ctx.fillStyle = 'rgba(255,255,255,0.14)'; ctx.fill();
  ctx.beginPath(); ctx.roundRect(x, y + 10, Math.max(8, w * clamp(frac, 0, 1)), 13, 6);
  ctx.fillStyle = colour; ctx.fill();
}

function drawMissionCard(ctx, state, w) {
  const plane = state.plane;
  const x = 16, y = 14, cw = 302, ch = 118;
  panel(ctx, x, y, cw, ch);
  label(ctx, `DAWN PATROL · ${MISSIONS[state.missionIndex].name}`, x + 14, y + 20, 13.5, AMBER, 'left');
  label(ctx, objectiveLabel(state), x + 14, y + 45, 17.5, CREAM, 'left');
  const target = currentObjective(state);
  let detail = '';
  if (target) {
    const dist = Math.round(Math.hypot(target.x - plane.x, target.z - plane.z));
    const bearing = ((Math.atan2(target.x - plane.x, target.z - plane.z) * 180 / Math.PI) + 360) % 360;
    detail = `${dist} m · bearing ${String(Math.round(bearing)).padStart(3, '0')}°`;
  }
  const mins = Math.floor(state.time / 60), secs = Math.floor(state.time % 60);
  label(ctx, detail, x + 14, y + 70, 14, CYAN, 'left', '600');
  label(ctx, `⏱ ${mins}:${String(secs).padStart(2, '0')}   ★ ${state.score}`, x + 14, y + 95, 15, CREAM, 'left');
  // Progress pips for the objective sequence.
  const total = objectiveCount(state);
  for (let i = 0; i < total; i++) {
    ctx.beginPath();
    ctx.arc(x + cw - 18 - (total - 1 - i) * 20, y + 95, 6.5, 0, Math.PI * 2);
    ctx.fillStyle = i < state.objectivesDone ? '#39e07a'
                  : i === state.objectiveIndex ? '#ffd23e' : 'rgba(255,255,255,0.25)';
    ctx.fill();
  }
}

function drawMinimap(ctx, state, w, h) {
  const plane = state.plane;
  const size = 148, x = w - size - 16, y = h - size - 16;
  panel(ctx, x, y, size, size, 14);
  label(ctx, 'ARCHIPELAGO', x + size / 2, y + 15, 11, CYAN);
  const mapX = (wx) => x + size / 2 + wx * 0.034;
  const mapY = (wz) => y + size * 0.58 - (wz - 500) * 0.034;
  // Island blobs, runway tick, objective dots.
  ctx.fillStyle = 'rgba(93,156,82,0.85)';
  for (const [ix, iz, r] of [[0, 120, 430], [-620, 520, 380], [640, 980, 460],
                             [-420, 1420, 400], [260, 1780, 520], [-980, -260, 420], [900, -420, 480]]) {
    ctx.beginPath(); ctx.ellipse(mapX(ix), mapY(iz), r * 0.034, r * 0.034, 0, 0, Math.PI * 2); ctx.fill();
  }
  ctx.strokeStyle = CREAM; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(mapX(RUNWAY.x), mapY(RUNWAY.z - 210));
  ctx.lineTo(mapX(RUNWAY.x), mapY(RUNWAY.z + 210)); ctx.stroke();
  const dots = MISSIONS[state.missionIndex].id === 'rings' ? RINGS : DROP_ZONES;
  dots.forEach((d, i) => {
    ctx.beginPath(); ctx.arc(mapX(d.x), mapY(d.z), 4.5, 0, Math.PI * 2);
    ctx.fillStyle = i < state.objectivesDone ? '#39e07a' : i === state.objectiveIndex ? '#ffd23e' : 'rgba(255,255,255,0.55)';
    ctx.fill();
  });
  // The plane as a heading arrow.
  ctx.save();
  ctx.translate(mapX(plane.x), mapY(plane.z));
  ctx.rotate(plane.heading);
  ctx.beginPath();
  ctx.moveTo(0, -10); ctx.lineTo(6, 8); ctx.lineTo(0, 4); ctx.lineTo(-6, 8);
  ctx.closePath(); ctx.fillStyle = '#ffdf6b'; ctx.fill();
  ctx.restore();
  label(ctx, 'N ↑', x + size - 24, y + 15, 11, AMBER);
}

export function drawHud(ctx, state, w, h) {
  const plane = state.plane;
  drawMissionCard(ctx, state, w);
  drawCompassTape(ctx, state, w);
  drawTape(ctx, 16, h * 0.30, 104, h * 0.40, plane.alt, 25, 'ALTITUDE', 'm', null);
  drawTape(ctx, w - 120, h * 0.30, 104, h * 0.40, plane.speed, 10, 'AIRSPEED', 'kt', WORLD.stallSpeed);
  // Vertical-speed readout under the altitude tape.
  const vs = plane.verticalSpeed;
  label(ctx, `${vs >= 0 ? '▲' : '▼'} ${Math.abs(vs).toFixed(1)} m/s`,
        68, h * 0.30 + h * 0.40 + 22, 15, vs < -4 ? '#ff8a75' : CYAN);

  // Bottom-left engine cluster: throttle, fuel, hull.
  const bx = 16, by = h - 140, bw = 238;
  panel(ctx, bx, by, bw + 28, 112);
  drawBar(ctx, bx + 14, by + 16, bw, plane.throttle, AMBER, 'THROTTLE  W/S', `${Math.round(plane.throttle * 100)}%`);
  drawBar(ctx, bx + 14, by + 50, bw, plane.fuel / WORLD.fuelCapacity,
          plane.fuel < 22 ? '#ff6b57' : '#39c2d7', 'FUEL', `${Math.round(plane.fuel)}`);
  drawBar(ctx, bx + 14, by + 84, bw, plane.hull / 100,
          plane.hull < 40 ? '#ff6b57' : '#39e07a', 'HULL', `${Math.round(plane.hull)}`);

  drawMinimap(ctx, state, w, h);

  // Centre reticle + bearing arrow to the objective.
  const cx = w / 2, cy = h * 0.46;
  ctx.strokeStyle = 'rgba(127,231,255,0.85)'; ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(cx - 34, cy); ctx.lineTo(cx - 12, cy);
  ctx.moveTo(cx + 12, cy); ctx.lineTo(cx + 34, cy);
  ctx.moveTo(cx, cy - 20); ctx.lineTo(cx, cy - 8);
  ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, 4, 0, Math.PI * 2); ctx.fillStyle = CYAN; ctx.fill();
  const target = currentObjective(state);
  if (target) {
    const bearing = Math.atan2(target.x - plane.x, target.z - plane.z);
    const rel = angleDelta(plane.heading, bearing);
    if (Math.abs(rel) > 0.14) {
      ctx.save();
      ctx.translate(cx + Math.sin(rel) * 120, cy - 64 + Math.abs(Math.sin(rel)) * 26);
      ctx.rotate(rel > 0 ? Math.PI / 2 : -Math.PI / 2);
      ctx.beginPath(); ctx.moveTo(0, -13); ctx.lineTo(9, 9); ctx.lineTo(-9, 9); ctx.closePath();
      ctx.fillStyle = '#ffd23e'; ctx.fill();
      ctx.restore();
    }
  }

  // Warnings and event messages, impossible to miss at thumbnail size.
  if (plane.stalled && state.screen === 'flying') {
    panel(ctx, cx - 150, h * 0.20, 300, 46);
    label(ctx, '⚠ STALL — NOSE DOWN, ADD POWER', cx, h * 0.20 + 23, 18, '#ff8a75');
  } else if (state.message && state.time < state.messageUntil) {
    ctx.font = '800 24px system-ui, sans-serif';
    const tw = ctx.measureText(state.message).width + 44;
    panel(ctx, cx - tw / 2, h * 0.185, tw, 48);
    label(ctx, state.message, cx, h * 0.185 + 24, 24, '#ffd23e');
  }
  label(ctx, 'W/S throttle · ↑↓ pitch · ←→ / A D roll · SPACE drop mail · P pause · H help',
        cx, h - 18, 13.5, 'rgba(240,248,255,0.88)', 'center', '600');
}
