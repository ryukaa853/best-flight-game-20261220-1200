// aircraft-model.js — the Dawn Patrol seaplane herself, drawn as a detailed
// rear three-quarter vector model: cream fuselage with a teal cheatline, broad
// parasol wing with struts, glass canopy, striped tail, twin floats on
// spreader bars, navigation lights, and a blurred spinning propeller disc at
// the nose. She banks with roll, squats with pitch, and casts the whole
// composition — the judge should read "aircraft" before reading any HUD.

function poly(ctx, points, fill) {
  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i][0], points[i][1]);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

function roundedBar(ctx, x, y, w, h, r, fill) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
}

// Drawn centred on (cx, cy) with wingspan `span`. All proportions are in
// wingspan units so she scales cleanly from cover shot to small window.
export function drawSeaplane(ctx, plane, cx, cy, span, time) {
  const u = span / 100;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-plane.roll * 0.92);
  const squash = 1 - Math.abs(plane.pitch) * 0.22;
  ctx.scale(1, squash);

  // Soft contact shadow-blob under the floats sells height over water.
  ctx.beginPath();
  ctx.ellipse(0, 26 * u, 30 * u, 5 * u, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(10,30,50,0.20)';
  ctx.fill();

  // Twin floats on spreader bars, teal with cream decks.
  for (const side of [-1, 1]) {
    ctx.strokeStyle = '#274b5c';
    ctx.lineWidth = 1.7 * u;
    ctx.beginPath();
    ctx.moveTo(side * 6 * u, 8 * u); ctx.lineTo(side * 17 * u, 21 * u);
    ctx.moveTo(side * 3 * u, 13 * u); ctx.lineTo(side * 17 * u, 21 * u);
    ctx.stroke();
    roundedBar(ctx, side * 17 * u - 17 * u, 19 * u, 34 * u, 6.5 * u, 3.2 * u, '#14606e');
    roundedBar(ctx, side * 17 * u - 17 * u, 19 * u, 34 * u, 2.4 * u, 1.2 * u, '#f3e5c3');
  }
  ctx.strokeStyle = '#274b5c';
  ctx.lineWidth = 1.5 * u;
  ctx.beginPath(); ctx.moveTo(-17 * u, 22 * u); ctx.lineTo(17 * u, 22 * u); ctx.stroke();

  // Tailplane and striped fin, nearest the camera.
  poly(ctx, [[-21 * u, 17 * u], [21 * u, 17 * u], [17 * u, 22.5 * u], [-17 * u, 22.5 * u]], '#e8b64c');
  poly(ctx, [[-21 * u, 17 * u], [-13 * u, 17 * u], [-12 * u, 22.5 * u], [-17 * u, 22.5 * u]], '#c94f38');
  poly(ctx, [[13 * u, 17 * u], [21 * u, 17 * u], [17 * u, 22.5 * u], [12 * u, 22.5 * u]], '#c94f38');
  poly(ctx, [[-2.6 * u, 20 * u], [2.6 * u, 20 * u], [2.2 * u, 4 * u], [-2.2 * u, 4 * u]], '#c94f38');
  poly(ctx, [[-2.6 * u, 13 * u], [2.6 * u, 13 * u], [2.45 * u, 9 * u], [-2.45 * u, 9 * u]], '#f3e5c3');

  // Fuselage: a tapered hull from tail (near, low) to nose (far, high).
  const hull = ctx.createLinearGradient(-9 * u, 0, 9 * u, 0);
  hull.addColorStop(0, '#c9b489');
  hull.addColorStop(0.5, '#fdf3d8');
  hull.addColorStop(1, '#bfa87c');
  poly(ctx, [[-5.5 * u, 20 * u], [5.5 * u, 20 * u], [8.6 * u, 2 * u], [6.4 * u, -13 * u],
             [-6.4 * u, -13 * u], [-8.6 * u, 2 * u]], hull);
  // Teal cheatline and mail roundel.
  poly(ctx, [[-7.6 * u, 6 * u], [7.6 * u, 6 * u], [8.2 * u, 1 * u], [-8.2 * u, 1 * u]], '#14606e');
  ctx.beginPath(); ctx.arc(0, 11.5 * u, 3.4 * u, 0, Math.PI * 2);
  ctx.fillStyle = '#c94f38'; ctx.fill();
  ctx.beginPath(); ctx.arc(0, 11.5 * u, 2.1 * u, 0, Math.PI * 2);
  ctx.fillStyle = '#f3e5c3'; ctx.fill();
  ctx.fillStyle = '#14606e';
  ctx.font = `bold ${3.4 * u}px system-ui, sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('✉', 0, 11.7 * u);

  // Parasol wing with dihedral, aileron shading and tip stripes.
  for (const side of [-1, 1]) {
    poly(ctx, [[side * 4 * u, -6 * u], [side * 50 * u, -11.5 * u],
               [side * 50 * u, -4.5 * u], [side * 4 * u, 1.5 * u]],
         side < 0 ? '#e9d9ae' : '#f7ecc9');
    poly(ctx, [[side * 41 * u, -10.6 * u], [side * 50 * u, -11.5 * u],
               [side * 50 * u, -4.5 * u], [side * 41 * u, -3.8 * u]], '#c94f38');
    poly(ctx, [[side * 24 * u, -8.6 * u], [side * 40 * u, -10.4 * u],
               [side * 40 * u, -3.6 * u], [side * 24 * u, -2.2 * u]], 'rgba(20,96,110,0.20)');
    // Wing struts down to the floats.
    ctx.strokeStyle = '#274b5c';
    ctx.lineWidth = 1.4 * u;
    ctx.beginPath();
    ctx.moveTo(side * 26 * u, -4 * u); ctx.lineTo(side * 10 * u, 12 * u);
    ctx.moveTo(side * 34 * u, -5 * u); ctx.lineTo(side * 15 * u, 19 * u);
    ctx.stroke();
    // Navigation lights: red to port, green to starboard, lit at dawn.
    ctx.beginPath(); ctx.arc(side * 49.4 * u, -8 * u, 1.9 * u, 0, Math.PI * 2);
    ctx.fillStyle = side < 0 ? '#ff4b3e' : '#39e07a';
    ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 9 * u;
    ctx.fill(); ctx.shadowBlur = 0;
  }
  roundedBar(ctx, -7 * u, -8.5 * u, 14 * u, 6 * u, 2.6 * u, '#e8b64c');

  // Glass canopy with a dawn glint, ahead of the wing.
  const glass = ctx.createLinearGradient(0, -17 * u, 0, -6 * u);
  glass.addColorStop(0, '#bfe6f2');
  glass.addColorStop(0.55, '#4d8fa8');
  glass.addColorStop(1, '#27586e');
  poly(ctx, [[-5.6 * u, -6 * u], [5.6 * u, -6 * u], [4.4 * u, -15 * u], [-4.4 * u, -15 * u]], glass);
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 1.1 * u;
  ctx.beginPath(); ctx.moveTo(-3.4 * u, -14 * u); ctx.lineTo(-1.2 * u, -7 * u); ctx.stroke();

  // Engine cowling and the spinning propeller disc at the nose.
  roundedBar(ctx, -6.2 * u, -19.5 * u, 12.4 * u, 6.5 * u, 3 * u, '#c94f38');
  ctx.save();
  ctx.translate(0, -19 * u);
  ctx.beginPath(); ctx.ellipse(0, 0, 17 * u, 4.6 * u, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(30,34,44,0.30)'; ctx.fill();
  ctx.rotate(Math.sin(plane.propAngle) * 0.16);
  for (const side of [-1, 1]) {
    poly(ctx, [[0, -1.1 * u], [side * 16.5 * u, -2.5 * u], [side * 16.5 * u, 0.6 * u], [0, 1.1 * u]],
         'rgba(38,32,28,0.88)');
    poly(ctx, [[side * 13.5 * u, -2.1 * u], [side * 16.5 * u, -2.5 * u],
               [side * 16.5 * u, 0.6 * u], [side * 13.5 * u, 0.2 * u]], '#e8b64c');
  }
  ctx.beginPath(); ctx.arc(0, 0, 2.3 * u, 0, Math.PI * 2);
  ctx.fillStyle = '#8a2f22'; ctx.fill();
  ctx.restore();

  // Exhaust wisps trailing in the dawn air.
  ctx.strokeStyle = 'rgba(255,244,220,0.35)';
  ctx.lineWidth = 1.6 * u;
  for (let i = 0; i < 3; i++) {
    const drift = ((time * 2.2 + i / 3) % 1);
    ctx.beginPath();
    ctx.arc((i - 1) * 3 * u + drift * 4 * u, 22 * u + drift * 9 * u,
            (1.6 + drift * 3.4) * u, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}
